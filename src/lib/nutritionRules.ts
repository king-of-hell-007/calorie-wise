import { format, subDays } from 'date-fns';

export type CalorieWindow = {
  target: number;
  tolerancePercent: number;
  min: number;
  max: number;
};

export type MealLogSummary = {
  created_at: string;
  total_calories: number;
  total_protein?: number;
  total_carbs?: number;
  total_fat?: number;
  analyzer_json?: {
    flags?: string[];
  } | null;
};

export type WaterLogSummary = {
  created_at: string;
  amount_ml: number;
};

export type BadgeRule = {
  type?: string;
  count?: number;
  days?: number;
  window?: number;
  macro?: 'protein' | 'carbs' | 'fat' | string;
  flag?: string;
  target_ml?: number;
  amount_ml?: number;
};

export type BadgeDefinition = {
  id: string;
  name: string;
  description?: string;
  icon?: string | null;
  points: number;
  rule_json?: BadgeRule | null;
};

export type UserBadgeEvalContext = {
  meals: MealLogSummary[];
  waterLogs: WaterLogSummary[];
  profile: {
    target_calories?: number | null;
    protein_g?: number | null;
    carbs_g?: number | null;
    fat_g?: number | null;
    water_goal_ml?: number | null;
    current_streak_days?: number | null;
  } | null;
  tolerancePercent?: number;
  now?: Date;
};

/**
 * Computes the optimal daily calorie window around targetCalories using tolerancePercent (default ±7%).
 */
export function getCalorieTargetWindow(
  targetCalories: number,
  tolerancePercent = 7
): CalorieWindow {
  const safeTarget = Math.max(Math.round(targetCalories || 2250), 1200);
  const safeTol = Math.min(Math.max(Number(tolerancePercent) || 7, 1), 30);
  return {
    target: safeTarget,
    tolerancePercent: safeTol,
    min: Math.round(safeTarget * (1 - safeTol / 100)),
    max: Math.round(safeTarget * (1 + safeTol / 100)),
  };
}

export function isCalorieWithinTarget(
  calories: number,
  targetCalories: number,
  tolerancePercent = 7
): boolean {
  if (!Number.isFinite(calories) || calories <= 0) return false;
  const win = getCalorieTargetWindow(targetCalories, tolerancePercent);
  return calories >= win.min && calories <= win.max;
}

export function computeSevenDayTargetMetrics(ctx: UserBadgeEvalContext) {
  const now = ctx.now || new Date();
  const targetCal = ctx.profile?.target_calories || 2250;
  const waterGoalMl = ctx.profile?.water_goal_ml || 2500;
  const tolerancePercent = ctx.tolerancePercent ?? 7;
  const win = getCalorieTargetWindow(targetCal, tolerancePercent);

  const todayKey = format(now, 'yyyy-MM-dd');
  const todayMeals = ctx.meals.filter(
    (m) => m.created_at && format(new Date(m.created_at), 'yyyy-MM-dd') === todayKey
  );
  const todayProtein = todayMeals.reduce((s, m) => s + (Number(m.total_protein) || 0), 0);
  const todayCarbs = todayMeals.reduce((s, m) => s + (Number(m.total_carbs) || 0), 0);
  const todayFat = todayMeals.reduce((s, m) => s + (Number(m.total_fat) || 0), 0);
  const todayWaterMl = ctx.waterLogs
    .filter((w) => w.created_at && format(new Date(w.created_at), 'yyyy-MM-dd') === todayKey)
    .reduce((s, w) => s + (Number(w.amount_ml) || 0), 0);

  let calorieTargetDays = 0;
  let waterTargetDays = 0;
  let consecutive3MealDays = 0;

  for (let i = 0; i < 7; i++) {
    const dayKey = format(subDays(now, i), 'yyyy-MM-dd');
    const dayMeals = ctx.meals.filter(
      (m) => m.created_at && format(new Date(m.created_at), 'yyyy-MM-dd') === dayKey
    );
    const dayCal = dayMeals.reduce((sum, m) => sum + (Number(m.total_calories) || 0), 0);
    const dayWater = ctx.waterLogs
      .filter((w) => w.created_at && format(new Date(w.created_at), 'yyyy-MM-dd') === dayKey)
      .reduce((sum, w) => sum + (Number(w.amount_ml) || 0), 0);

    if (dayMeals.length >= 3) consecutive3MealDays += 1;
    if (dayCal >= win.min && dayCal <= win.max) calorieTargetDays += 1;
    if (dayWater >= waterGoalMl) waterTargetDays += 1;
  }

  const cutoff60 = subDays(now, 60).getTime();
  const uniqueLoggedDays60 = new Set(
    ctx.meals
      .filter((m) => m.created_at && new Date(m.created_at).getTime() >= cutoff60)
      .map((m) => format(new Date(m.created_at), 'yyyy-MM-dd'))
  );

  return {
    window: win,
    waterGoalMl,
    todayMeals,
    todayProtein,
    todayCarbs,
    todayFat,
    todayWaterMl,
    calorieTargetDays,
    waterTargetDays,
    consecutive3MealDays,
    uniqueLoggedDaysCount: uniqueLoggedDays60.size,
  };
}

export function shouldUnlockBadge(
  badge: BadgeDefinition,
  ctx: UserBadgeEvalContext,
  metrics = computeSevenDayTargetMetrics(ctx)
): boolean {
  const rule = badge.rule_json || {};
  const profile = ctx.profile;

  switch (rule.type) {
    case 'meal_count':
      return ctx.meals.length >= (rule.count || 1);
    case 'streak':
      return (profile?.current_streak_days || 0) >= (rule.days || 5);
    case 'daily_macro': {
      if (!profile) return false;
      if (rule.macro === 'protein') {
        return Boolean(profile.protein_g) && metrics.todayProtein >= (profile.protein_g || 0);
      }
      if (rule.macro === 'carbs') {
        return Boolean(profile.carbs_g) && metrics.todayCarbs >= (profile.carbs_g || 0);
      }
      if (rule.macro === 'fat') {
        return Boolean(profile.fat_g) && metrics.todayFat >= (profile.fat_g || 0);
      }
      return false;
    }
    case 'daily_flag': {
      if (rule.flag === 'low_sugar' && metrics.todayMeals.length > 0) {
        const hasHighSugar = metrics.todayMeals.some(
          (m) =>
            Array.isArray(m.analyzer_json?.flags) &&
            m.analyzer_json!.flags!.includes('high_sugar')
        );
        return !hasHighSugar;
      }
      return false;
    }
    case 'consistency':
      return metrics.uniqueLoggedDaysCount >= (rule.days || 30);
    case 'perfect_week':
      return metrics.consecutive3MealDays >= (rule.days || 7);
    case 'daily_water': {
      const targetMl = profile?.water_goal_ml || rule.target_ml || rule.amount_ml || 2500;
      return metrics.todayWaterMl >= targetMl;
    }
    case 'calorie_target_streak':
      return metrics.calorieTargetDays >= (rule.days || 7);
    case 'water_target_streak':
      return metrics.waterTargetDays >= (rule.days || 7);
    default:
      return false;
  }
}

export function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function isValidUuid(value?: string | null): boolean {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}
