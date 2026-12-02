import test from 'node:test';
import assert from 'node:assert/strict';
import { subDays } from 'date-fns';
import {
  getCalorieTargetWindow,
  isCalorieWithinTarget,
  computeSevenDayTargetMetrics,
  shouldUnlockBadge,
  generateUuidV4,
  isValidUuid,
  type MealLogSummary,
  type WaterLogSummary,
} from './nutritionRules';
import { calculateMacrosForDiet } from './dietaryMacros';
import {
  createMockSupabaseClient,
  DEFAULT_USER,
  isRetiredSupabaseUrl,
  EXPECTED_SUPABASE_URL,
} from '../integrations/supabase/client';
import { normalizeThemePreference } from './themePreference';

test('getCalorieTargetWindow computes ±tolerance window with safe bounds', () => {
  const win = getCalorieTargetWindow(2250, 7);
  assert.equal(win.target, 2250);
  assert.equal(win.tolerancePercent, 7);
  assert.equal(win.min, 2093);
  assert.equal(win.max, 2408);

  assert.equal(isCalorieWithinTarget(2250, 2250, 7), true);
  assert.equal(isCalorieWithinTarget(2093, 2250, 7), true);
  assert.equal(isCalorieWithinTarget(2092, 2250, 7), false);
  assert.equal(isCalorieWithinTarget(2409, 2250, 7), false);
  assert.equal(isCalorieWithinTarget(0, 2250, 7), false);
});

test('computeSevenDayTargetMetrics and shouldUnlockBadge evaluate all badge rules accurately', () => {
  const now = new Date('2026-12-02T14:00:00.000Z');
  const meals: MealLogSummary[] = [];
  const waterLogs: WaterLogSummary[] = [];

  for (let i = 0; i < 7; i++) {
    const dayIso = subDays(now, i).toISOString();
    meals.push(
      {
        created_at: dayIso,
        total_calories: 750,
        total_protein: 55,
        total_carbs: 75,
        total_fat: 24,
        analyzer_json: { flags: ['low_sugar', 'high_protein'] },
      },
      {
        created_at: dayIso,
        total_calories: 750,
        total_protein: 50,
        total_carbs: 80,
        total_fat: 24,
        analyzer_json: { flags: ['low_sugar'] },
      },
      {
        created_at: dayIso,
        total_calories: 750,
        total_protein: 50,
        total_carbs: 80,
        total_fat: 24,
        analyzer_json: { flags: ['low_sugar'] },
      }
    );
    waterLogs.push({
      created_at: dayIso,
      amount_ml: i === 0 ? 2000 : 2500,
    });
  }

  const ctx = {
    meals,
    waterLogs,
    profile: {
      target_calories: 2250,
      protein_g: 150,
      carbs_g: 235,
      fat_g: 72,
      water_goal_ml: 2500,
      current_streak_days: 7,
    },
    tolerancePercent: 7,
    now,
  };

  const metrics = computeSevenDayTargetMetrics(ctx);
  assert.equal(metrics.calorieTargetDays, 7);
  assert.equal(metrics.waterTargetDays, 6);
  assert.equal(metrics.consecutive3MealDays, 7);
  assert.equal(metrics.todayWaterMl, 2000);

  assert.equal(
    shouldUnlockBadge({ id: '1', name: '7-Day Calorie', points: 150, rule_json: { type: 'calorie_target_streak', days: 7 } }, ctx, metrics),
    true
  );
  assert.equal(
    shouldUnlockBadge({ id: '2', name: '7-Day Hydration', points: 150, rule_json: { type: 'water_target_streak', days: 7 } }, ctx, metrics),
    false
  );
  assert.equal(
    shouldUnlockBadge({ id: '3', name: 'Hydration Goal', points: 25, rule_json: { type: 'daily_water', target_ml: 2500 } }, ctx, metrics),
    false
  );
  assert.equal(
    shouldUnlockBadge({ id: '4', name: 'High Protein', points: 20, rule_json: { type: 'daily_macro', macro: 'protein' } }, ctx, metrics),
    true
  );
  assert.equal(
    shouldUnlockBadge({ id: '5', name: 'Low Sugar', points: 20, rule_json: { type: 'daily_flag', flag: 'low_sugar' } }, ctx, metrics),
    true
  );

  // Add 500 ml today -> completes both daily_water and water_target_streak
  ctx.waterLogs.push({ created_at: now.toISOString(), amount_ml: 500 });
  const updatedMetrics = computeSevenDayTargetMetrics(ctx);
  assert.equal(updatedMetrics.waterTargetDays, 7);
  assert.equal(
    shouldUnlockBadge({ id: '2', name: '7-Day Hydration', points: 150, rule_json: { type: 'water_target_streak', days: 7 } }, ctx, updatedMetrics),
    true
  );
  assert.equal(
    shouldUnlockBadge({ id: '3', name: 'Hydration Goal', points: 25, rule_json: { type: 'daily_water', target_ml: 2500 } }, ctx, updatedMetrics),
    true
  );
});

test('generateUuidV4 generates valid PostgreSQL UUID v4 values', () => {
  const id = generateUuidV4();
  assert.equal(isValidUuid(id), true);
  assert.equal(isValidUuid(`${DEFAULT_USER.id}-plan-active`), false);
  assert.equal(isValidUuid(DEFAULT_USER.id), true);
});

test('calculateMacrosForDiet computes Keto vs Balanced splits cleanly', () => {
  const keto = calculateMacrosForDiet(2000, 'keto');
  const balanced = calculateMacrosForDiet(2000, 'balanced');

  assert.ok(keto.carbs_g < 40, `Expected low Keto carbs, got ${keto.carbs_g}`);
  assert.ok(keto.fat_g > balanced.fat_g, 'Expected Keto fat to exceed Balanced fat');
  assert.ok(balanced.carbs_g > keto.carbs_g, 'Expected Balanced carbs to exceed Keto carbs');
  assert.equal(keto.preset.id, 'keto');
});

test('MockQueryBuilder isolates single-row update and delete with chained .eq filters', async () => {
  const client = createMockSupabaseClient();

  const before = await client
    .from('water_logs')
    .select('id, amount_ml, label')
    .eq('user_id', DEFAULT_USER.id);

  assert.equal(before.error, null);
  const initialCount = before.data.length;
  assert.ok(initialCount >= 4, `Expected seeded water logs >= 4, got ${initialCount}`);

  // Insert a new water log
  const inserted = await client
    .from('water_logs')
    .insert({
      user_id: DEFAULT_USER.id,
      amount_ml: 333,
      label: 'Unit Test Glass',
      created_at: new Date().toISOString(),
    })
    .select()
    .maybeSingle();

  assert.equal(inserted.error, null);
  assert.ok(inserted.data?.id);
  assert.equal(isValidUuid(inserted.data.id), true);

  // Update ONLY that inserted row
  const updated = await client
    .from('water_logs')
    .update({ amount_ml: 444 })
    .eq('id', inserted.data.id)
    .select()
    .maybeSingle();

  assert.equal(updated.error, null);
  assert.equal(updated.data.amount_ml, 444);

  // Confirm other rows were NOT overwritten
  const afterUpdate = await client
    .from('water_logs')
    .select('id, amount_ml')
    .eq('user_id', DEFAULT_USER.id);

  assert.equal(afterUpdate.data.length, initialCount + 1);
  const unchangedCount = afterUpdate.data.filter((r: any) => r.amount_ml !== 444).length;
  assert.equal(unchangedCount, initialCount);

  // Delete ONLY that inserted row
  const deleted = await client
    .from('water_logs')
    .delete()
    .eq('id', inserted.data.id);

  assert.equal(deleted.error, null);

  // Confirm ONLY 1 row was removed (not the entire table!)
  const afterDelete = await client
    .from('water_logs')
    .select('id')
    .eq('user_id', DEFAULT_USER.id);

  assert.equal(afterDelete.data.length, initialCount);
});

test('isRetiredSupabaseUrl flags dead project and accepts live rsjdfnracserzrxrlyzw project', () => {
  assert.equal(isRetiredSupabaseUrl('https://txgkydpwdsdaxfzztwyz.supabase.co'), true);
  assert.equal(isRetiredSupabaseUrl('https://TXGKYDPWDSDAXFZZTWYZ.supabase.co/rest/v1'), true);
  assert.equal(isRetiredSupabaseUrl(EXPECTED_SUPABASE_URL), false);
  assert.equal(isRetiredSupabaseUrl(''), false);
});

test('normalizeThemePreference validates light, dark, and system values safely', () => {
  assert.equal(normalizeThemePreference('dark'), 'dark');
  assert.equal(normalizeThemePreference('light'), 'light');
  assert.equal(normalizeThemePreference('system'), 'system');
  assert.equal(normalizeThemePreference('invalid-mode'), 'system');
  assert.equal(normalizeThemePreference(null), 'system');
});

