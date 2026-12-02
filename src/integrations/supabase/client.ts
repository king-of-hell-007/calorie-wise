import { createClient } from '@supabase/supabase-js';
import { format, subDays } from 'date-fns';
import type { Database } from './types';
import {
  computeSevenDayTargetMetrics,
  shouldUnlockBadge,
  generateUuidV4,
} from '@/lib/nutritionRules';

export const RETIRED_SUPABASE_PROJECT_ID = 'txgkydpwdsdaxfzztwyz';
export const EXPECTED_SUPABASE_PROJECT_ID = 'rsjdfnracserzrxrlyzw';
export const EXPECTED_SUPABASE_URL = `https://${EXPECTED_SUPABASE_PROJECT_ID}.supabase.co`;

export function isRetiredSupabaseUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    return new URL(url.trim()).host === `${RETIRED_SUPABASE_PROJECT_ID}.supabase.co`;
  } catch {
    return false;
  }
}

const SUPABASE_URL: string = String(
  (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_SUPABASE_URL : '') || ''
).trim();
const SUPABASE_ANON_KEY: string = String(
  (typeof import.meta.env !== 'undefined'
    ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
    : '') || ''
).trim();

const RETIRED_DETECTED = isRetiredSupabaseUrl(SUPABASE_URL);

export const isSupabaseConfigured: boolean = Boolean(
  SUPABASE_URL.startsWith('https://') && SUPABASE_ANON_KEY.length > 20 && !RETIRED_DETECTED
);

export const supabaseConfigSummary = {
  mode: isSupabaseConfigured ? ('supabase' as const) : ('local' as const),
  retiredProjectDetected: RETIRED_DETECTED,
  expectedHost: `${EXPECTED_SUPABASE_PROJECT_ID}.supabase.co`,
  urlHost: SUPABASE_URL.startsWith('https://')
    ? (() => {
        try {
          return new URL(SUPABASE_URL).host;
        } catch {
          return null;
        }
      })()
    : null,
};

export const DEFAULT_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'alex@caloriewise.app',
};

const DEFAULT_BADGES = [
  {
    id: 'badge-1',
    name: 'First Meal',
    description: 'Log your first meal with AI macro analysis',
    icon: 'First Meal',
    points: 10,
    rule_json: { type: 'meal_count', count: 1 },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-2',
    name: '5-Day Streak',
    description: 'Log meals for 5 consecutive days',
    icon: '5-Day Streak',
    points: 50,
    rule_json: { type: 'streak', days: 5 },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-3',
    name: '10-Day Streak',
    description: 'Log meals for 10 consecutive days',
    icon: '10-Day Streak',
    points: 100,
    rule_json: { type: 'streak', days: 10 },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-4',
    name: '30-Day Streak',
    description: 'Log meals for 30 consecutive days',
    icon: '30-Day Streak',
    points: 300,
    rule_json: { type: 'streak', days: 30 },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-5',
    name: 'Low Sugar Day',
    description: 'Complete a day with low sugar intake',
    icon: 'Low Sugar',
    points: 20,
    rule_json: { type: 'daily_flag', flag: 'low_sugar' },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-6',
    name: 'High Protein Day',
    description: 'Meet 100% of your daily protein target',
    icon: 'High Protein',
    points: 20,
    rule_json: { type: 'daily_macro', macro: 'protein' },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-7',
    name: 'Consistent Logger',
    description: 'Log meals 30 days in a 60-day window',
    icon: 'Consistent',
    points: 150,
    rule_json: { type: 'consistency', days: 30, window: 60 },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-8',
    name: 'Perfect Week',
    description: 'Log all 3 main meals for 7 consecutive days',
    icon: 'Perfect Week',
    points: 200,
    rule_json: { type: 'perfect_week', days: 7 },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-9',
    name: 'Hydration Goal',
    description: 'Reach your daily hydration target of 2,500 ml in a single day',
    icon: 'Hydration',
    points: 25,
    rule_json: { type: 'daily_water', target_ml: 2500 },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-10',
    name: '7-Day Calorie Target',
    description: 'Hit your daily calorie target window (±7%) for 7 consecutive days',
    icon: '7-Day Calorie Target',
    points: 150,
    rule_json: { type: 'calorie_target_streak', days: 7 },
    created_at: new Date().toISOString(),
  },
  {
    id: 'badge-11',
    name: '7-Day Hydration Streak',
    description: 'Meet your daily water intake target for 7 consecutive days',
    icon: '7-Day Hydration Streak',
    points: 150,
    rule_json: { type: 'water_target_streak', days: 7 },
    created_at: new Date().toISOString(),
  },
];

function createDefaultProfileForUser(userId: string, email: string) {
  return {
    id: userId,
    email: email || DEFAULT_USER.email,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    onboarding_completed: true,
    age: 29,
    sex: 'male',
    height_cm: 178,
    weight_kg: 74.5,
    baseline_activity: 'moderate',
    exercise_frequency: 'regularly',
    exercise_duration: '30_60_min',
    goal: 'recomposition',
    goal_custom_text: null,
    dietary_preferences: 'Whole foods, high protein, Mediterranean-inspired',
    bmi: 23.5,
    bmr: 1728,
    tdee: 2445,
    target_calories: 2250,
    protein_g: 150,
    carbs_g: 235,
    fat_g: 72,
    water_goal_ml: 2500,
    total_points: 105,
    current_streak_days: 6,
    longest_streak_days: 14,
    last_log_date: format(new Date(), 'yyyy-MM-dd'),
  };
}

function createDefaultMealPlanForUser(userId: string) {
  return {
    id: generateUuidV4(),
    user_id: userId,
    created_at: new Date().toISOString(),
    is_active: true,
    daily_target_calories: 2250,
    protein_g: 150,
    carbs_g: 235,
    fat_g: 72,
    tolerance_percent: 7,
    plan_json: {
      meals_per_day: 3,
      snacks_allowed: true,
      water_goal_ml: 2500,
      slot_targets: {
        breakfast: { calories: 560, protein_g: 38, label: '25% daily energy' },
        lunch: { calories: 790, protein_g: 52, label: '35% daily energy' },
        dinner: { calories: 675, protein_g: 45, label: '30% daily energy' },
        snack: { calories: 225, protein_g: 15, label: '10% daily energy' },
      },
    },
  };
}

function buildInitialMealsForUser(userId: string) {
  const now = new Date();
  const daysAgo = (n: number, hour = 12, minute = 15) => {
    const d = subDays(now, n);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };

  return [
    {
      id: `${userId}-meal-seed-1`,
      user_id: userId,
      created_at: daysAgo(6, 8, 10),
      meal_slot: 'breakfast',
      image_url: '',
      notes: 'Post-morning walk oatmeal bowl',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Steel-Cut Oats with Whey & Almonds',
            quantity: '310g',
            calories: 480,
            protein: 34,
            carbs: 54,
            fat: 14,
            confidence: 0.95,
          },
        ],
        total: { calories: 480, protein: 34, carbs: 54, fat: 14 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 480,
      total_protein: 34,
      total_carbs: 54,
      total_fat: 14,
      confidence: 0.95,
    },
    {
      id: `${userId}-meal-seed-2`,
      user_id: userId,
      created_at: daysAgo(6, 13, 20),
      meal_slot: 'lunch',
      image_url: '',
      notes: 'Balanced complex carb lunch',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Herb Roasted Chicken & Brown Rice Bowl',
            quantity: '420g',
            calories: 710,
            protein: 52,
            carbs: 78,
            fat: 19,
            confidence: 0.93,
          },
        ],
        total: { calories: 710, protein: 52, carbs: 78, fat: 19 },
        flags: ['high_protein'],
      },
      total_calories: 710,
      total_protein: 52,
      total_carbs: 78,
      total_fat: 19,
      confidence: 0.93,
    },
    {
      id: `${userId}-meal-seed-3`,
      user_id: userId,
      created_at: daysAgo(6, 19, 15),
      meal_slot: 'dinner',
      image_url: '',
      notes: 'Light omega-3 rich dinner',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Seared Cod with Roasted Sweet Potato & Asparagus',
            quantity: '390g',
            calories: 920,
            protein: 62,
            carbs: 94,
            fat: 32,
            confidence: 0.92,
          },
        ],
        total: { calories: 920, protein: 62, carbs: 94, fat: 32 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 920,
      total_protein: 62,
      total_carbs: 94,
      total_fat: 32,
      confidence: 0.92,
    },
    {
      id: `${userId}-meal-seed-4`,
      user_id: userId,
      created_at: daysAgo(5, 12, 30),
      meal_slot: 'lunch',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Turkey Avocado Whole-Grain Wrap & Edamame',
            quantity: '360g',
            calories: 980,
            protein: 64,
            carbs: 96,
            fat: 34,
            confidence: 0.91,
          },
        ],
        total: { calories: 980, protein: 64, carbs: 96, fat: 34 },
        flags: ['high_protein'],
      },
      total_calories: 980,
      total_protein: 64,
      total_carbs: 96,
      total_fat: 34,
      confidence: 0.91,
    },
    {
      id: `${userId}-meal-seed-5`,
      user_id: userId,
      created_at: daysAgo(5, 19, 0),
      meal_slot: 'dinner',
      image_url: '',
      notes: 'Post-strength training dinner',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Lean Sirloin Steak, Jasmine Rice & Broccoli',
            quantity: '450g',
            calories: 1190,
            protein: 82,
            carbs: 118,
            fat: 38,
            confidence: 0.94,
          },
        ],
        total: { calories: 1190, protein: 82, carbs: 118, fat: 38 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 1190,
      total_protein: 82,
      total_carbs: 118,
      total_fat: 38,
      confidence: 0.94,
    },
    {
      id: `${userId}-meal-seed-6`,
      user_id: userId,
      created_at: daysAgo(4, 13, 10),
      meal_slot: 'lunch',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Mediterranean Chickpea & Grilled Chicken Plate',
            quantity: '410g',
            calories: 990,
            protein: 68,
            carbs: 102,
            fat: 33,
            confidence: 0.94,
          },
        ],
        total: { calories: 990, protein: 68, carbs: 102, fat: 33 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 990,
      total_protein: 68,
      total_carbs: 102,
      total_fat: 33,
      confidence: 0.94,
    },
    {
      id: `${userId}-meal-seed-7`,
      user_id: userId,
      created_at: daysAgo(4, 20, 0),
      meal_slot: 'dinner',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Wild Salmon Fillet with Farro & Greens',
            quantity: '400g',
            calories: 1210,
            protein: 80,
            carbs: 116,
            fat: 42,
            confidence: 0.95,
          },
        ],
        total: { calories: 1210, protein: 80, carbs: 116, fat: 42 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 1210,
      total_protein: 80,
      total_carbs: 116,
      total_fat: 42,
      confidence: 0.95,
    },
    {
      id: `${userId}-meal-seed-8`,
      user_id: userId,
      created_at: daysAgo(3, 12, 45),
      meal_slot: 'lunch',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Tuna Poke Bowl with Sushi Rice & Seaweed',
            quantity: '430g',
            calories: 1020,
            protein: 72,
            carbs: 114,
            fat: 28,
            confidence: 0.93,
          },
        ],
        total: { calories: 1020, protein: 72, carbs: 114, fat: 28 },
        flags: ['high_protein'],
      },
      total_calories: 1020,
      total_protein: 72,
      total_carbs: 114,
      total_fat: 28,
      confidence: 0.93,
    },
    {
      id: `${userId}-meal-seed-9`,
      user_id: userId,
      created_at: daysAgo(3, 19, 30),
      meal_slot: 'dinner',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Grilled Chicken Thighs & Roasted Potatoes',
            quantity: '440g',
            calories: 1190,
            protein: 81,
            carbs: 118,
            fat: 39,
            confidence: 0.92,
          },
        ],
        total: { calories: 1190, protein: 81, carbs: 118, fat: 39 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 1190,
      total_protein: 81,
      total_carbs: 118,
      total_fat: 39,
      confidence: 0.92,
    },
    {
      id: `${userId}-meal-seed-10`,
      user_id: userId,
      created_at: daysAgo(2, 13, 0),
      meal_slot: 'lunch',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Egg White Frittata, Sourdough & Cottage Cheese',
            quantity: '380g',
            calories: 940,
            protein: 68,
            carbs: 96,
            fat: 29,
            confidence: 0.96,
          },
        ],
        total: { calories: 940, protein: 68, carbs: 96, fat: 29 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 940,
      total_protein: 68,
      total_carbs: 96,
      total_fat: 29,
      confidence: 0.96,
    },
    {
      id: `${userId}-meal-seed-11`,
      user_id: userId,
      created_at: daysAgo(2, 19, 15),
      meal_slot: 'dinner',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Bison Burger Bowl with Sweet Potato Wedge',
            quantity: '460g',
            calories: 1290,
            protein: 84,
            carbs: 124,
            fat: 46,
            confidence: 0.91,
          },
        ],
        total: { calories: 1290, protein: 84, carbs: 124, fat: 46 },
        flags: ['high_protein'],
      },
      total_calories: 1290,
      total_protein: 84,
      total_carbs: 124,
      total_fat: 46,
      confidence: 0.91,
    },
    {
      id: `${userId}-meal-seed-12`,
      user_id: userId,
      created_at: daysAgo(1, 12, 20),
      meal_slot: 'lunch',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Grilled Shrimp Tacos & Black Beans',
            quantity: '390g',
            calories: 1010,
            protein: 66,
            carbs: 112,
            fat: 29,
            confidence: 0.94,
          },
        ],
        total: { calories: 1010, protein: 66, carbs: 112, fat: 29 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 1010,
      total_protein: 66,
      total_carbs: 112,
      total_fat: 29,
      confidence: 0.94,
    },
    {
      id: `${userId}-meal-seed-13`,
      user_id: userId,
      created_at: daysAgo(1, 19, 10),
      meal_slot: 'dinner',
      image_url: '',
      notes: '',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Lemon Herb Chicken Breast, Quinoa & Kale',
            quantity: '430g',
            calories: 1180,
            protein: 88,
            carbs: 118,
            fat: 35,
            confidence: 0.95,
          },
        ],
        total: { calories: 1180, protein: 88, carbs: 118, fat: 35 },
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 1180,
      total_protein: 88,
      total_carbs: 118,
      total_fat: 35,
      confidence: 0.95,
    },
    {
      id: `${userId}-meal-today-1`,
      user_id: userId,
      created_at: daysAgo(0, 8, 15),
      meal_slot: 'breakfast',
      image_url: '',
      notes: 'High-protein probiotic breakfast',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: '2% Greek Yogurt Bowl',
            quantity: '220g',
            calories: 210,
            protein: 23,
            carbs: 14,
            fat: 6,
            confidence: 0.96,
          },
          {
            name: 'Fresh Blueberries & Chia Seeds',
            quantity: '85g',
            calories: 110,
            protein: 3,
            carbs: 19,
            fat: 4,
            confidence: 0.94,
          },
          {
            name: 'Toasted Sourdough Slice with Almond Butter',
            quantity: '65g',
            calories: 220,
            protein: 7,
            carbs: 26,
            fat: 10,
            confidence: 0.92,
          },
        ],
        total: { calories: 540, protein: 33, carbs: 59, fat: 20 },
        suggestions: [
          {
            reason: 'Boost morning protein to 40g+',
            replacement: 'Stir 15g unflavored whey isolate into yogurt (+60 kcal, +13g P)',
          },
        ],
        flags: ['low_sugar'],
      },
      total_calories: 540,
      total_protein: 33,
      total_carbs: 59,
      total_fat: 20,
      confidence: 0.95,
    },
    {
      id: `${userId}-meal-today-2`,
      user_id: userId,
      created_at: daysAgo(0, 13, 15),
      meal_slot: 'lunch',
      image_url: '',
      notes: 'Omega-3 rich lunch plate',
      analyzer_json: {
        status: 'success',
        food: [
          {
            name: 'Pan-Seared Atlantic Salmon',
            quantity: '180g',
            calories: 375,
            protein: 40,
            carbs: 0,
            fat: 22,
            confidence: 0.95,
          },
          {
            name: 'Steamed Tri-Color Quinoa',
            quantity: '160g',
            calories: 195,
            protein: 7,
            carbs: 34,
            fat: 3,
            confidence: 0.93,
          },
          {
            name: 'Charred Broccolini with Olive Oil',
            quantity: '110g',
            calories: 95,
            protein: 4,
            carbs: 8,
            fat: 6,
            confidence: 0.91,
          },
        ],
        total: { calories: 665, protein: 51, carbs: 42, fat: 31 },
        suggestions: [
          {
            reason: 'Reduce added cooking oil calories',
            replacement: 'Steam broccolini with lemon zest (-45 kcal, -5g fat)',
          },
        ],
        flags: ['high_protein', 'low_sugar'],
      },
      total_calories: 665,
      total_protein: 51,
      total_carbs: 42,
      total_fat: 31,
      confidence: 0.94,
    },
  ];
}

function buildInitialWaterLogsForUser(userId: string) {
  const now = new Date();
  const makeWaterLog = (daysBack: number, hour: number, minute: number, amountMl: number, label: string, idx: number) => {
    const d = subDays(now, daysBack);
    d.setHours(hour, minute, 0, 0);
    return {
      id: `${userId}-water-seed-${daysBack}-${idx}`,
      user_id: userId,
      amount_ml: amountMl,
      label,
      created_at: d.toISOString(),
    };
  };

  return [
    // 6 days ago: 2500 ml
    makeWaterLog(6, 8, 0, 500, 'Morning Hydration Bottle', 1),
    makeWaterLog(6, 11, 30, 500, 'Mid-Morning Water', 2),
    makeWaterLog(6, 14, 15, 750, 'Workout Insulated Flask', 3),
    makeWaterLog(6, 17, 45, 500, 'Afternoon Glass × 2', 4),
    makeWaterLog(6, 20, 15, 250, 'Evening Glass', 5),
    // 5 days ago: 2500 ml
    makeWaterLog(5, 8, 30, 500, 'Morning Hydration Bottle', 1),
    makeWaterLog(5, 12, 45, 500, 'Lunch Water', 2),
    makeWaterLog(5, 16, 0, 750, 'Training Flask', 3),
    makeWaterLog(5, 19, 30, 500, 'Dinner Hydration', 4),
    makeWaterLog(5, 21, 0, 250, 'Evening Glass', 5),
    // 4 days ago: 2750 ml
    makeWaterLog(4, 7, 45, 500, 'Morning Hydration Bottle', 1),
    makeWaterLog(4, 11, 0, 500, 'Desk Carafe', 2),
    makeWaterLog(4, 14, 30, 750, 'Gym Electrolyte Water', 3),
    makeWaterLog(4, 17, 30, 500, 'Afternoon Refill', 4),
    makeWaterLog(4, 20, 0, 500, 'Evening Herbal Water', 5),
    // 3 days ago: 2500 ml
    makeWaterLog(3, 8, 15, 500, 'Morning Hydration Bottle', 1),
    makeWaterLog(3, 12, 30, 500, 'Lunch Glass × 2', 2),
    makeWaterLog(3, 15, 45, 750, 'Training Flask', 3),
    makeWaterLog(3, 19, 0, 750, 'Evening Hydration', 4),
    // 2 days ago: 2500 ml
    makeWaterLog(2, 9, 0, 500, 'Morning Water', 1),
    makeWaterLog(2, 13, 15, 500, 'Lunch Hydration', 2),
    makeWaterLog(2, 16, 30, 750, 'Afternoon Flask', 3),
    makeWaterLog(2, 20, 0, 750, 'Dinner & Evening Hydration', 4),
    // 1 day ago: 2500 ml
    makeWaterLog(1, 8, 10, 500, 'Morning Hydration Bottle', 1),
    makeWaterLog(1, 11, 45, 500, 'Mid-Day Glass × 2', 2),
    makeWaterLog(1, 15, 20, 750, 'Training Flask', 3),
    makeWaterLog(1, 18, 40, 500, 'Dinner Hydration', 4),
    makeWaterLog(1, 21, 0, 250, 'Evening Glass', 5),
    // Today: 2000 ml logged so far (4 entries — 500 ml away from 7-day streak!)
    makeWaterLog(0, 7, 50, 500, 'Morning Hydration Bottle', 1),
    makeWaterLog(0, 10, 45, 500, 'Mid-Morning Bottle', 2),
    makeWaterLog(0, 13, 30, 750, 'Lunch & Post-Walk Flask', 3),
    makeWaterLog(0, 16, 0, 250, 'Afternoon Glass', 4),
  ];
}

const STORAGE_PREFIX = 'cw_v5_';
const memoryStore = new Map<string, any>();

function getStore<T>(key: string, fallback: T): T {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  if (memoryStore.has(fullKey)) {
    return memoryStore.get(fullKey) as T;
  }
  try {
    const raw = localStorage.getItem(fullKey);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      memoryStore.set(fullKey, parsed);
      return parsed;
    }
  } catch {
    // localStorage unavailable or blocked in iframe
  }
  memoryStore.set(fullKey, fallback);
  try {
    localStorage.setItem(fullKey, JSON.stringify(fallback));
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function setStore<T>(key: string, value: T): void {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  memoryStore.set(fullKey, value);
  try {
    localStorage.setItem(fullKey, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

export function ensureUserProvisioned(user: { id: string; email: string }) {
  const badges = getStore<any[]>('badges', DEFAULT_BADGES);
  if (!badges || badges.length < DEFAULT_BADGES.length) {
    setStore('badges', DEFAULT_BADGES);
  }

  const profiles = getStore<any[]>('profiles', []);
  const existingProfileIdx = profiles.findIndex((p) => p.id === user.id);

  if (existingProfileIdx === -1) {
    const newProfile = createDefaultProfileForUser(user.id, user.email);
    profiles.push(newProfile);
    setStore('profiles', profiles);
  } else if (!profiles[existingProfileIdx].onboarding_completed) {
    profiles[existingProfileIdx] = {
      ...createDefaultProfileForUser(user.id, user.email),
      ...profiles[existingProfileIdx],
      onboarding_completed: true,
      target_calories: profiles[existingProfileIdx].target_calories || 2250,
      protein_g: profiles[existingProfileIdx].protein_g || 150,
      carbs_g: profiles[existingProfileIdx].carbs_g || 235,
      fat_g: profiles[existingProfileIdx].fat_g || 72,
      water_goal_ml: profiles[existingProfileIdx].water_goal_ml || 2500,
    };
    setStore('profiles', profiles);
  }

  const mealPlans = getStore<any[]>('meal_plans', []);
  const hasPlan = mealPlans.some((mp) => mp.user_id === user.id);
  if (!hasPlan) {
    setStore('meal_plans', [...mealPlans, createDefaultMealPlanForUser(user.id)]);
  }

  const meals = getStore<any[]>('meal_entries', []);
  const userMeals = meals.filter((m) => m.user_id === user.id);
  if (userMeals.length === 0) {
    const seededMeals = buildInitialMealsForUser(user.id);
    setStore('meal_entries', [...meals, ...seededMeals]);
  }

  const waterLogs = getStore<any[]>('water_logs', []);
  const userWater = waterLogs.filter((w) => w.user_id === user.id);
  if (userWater.length === 0) {
    const seededWater = buildInitialWaterLogsForUser(user.id);
    setStore('water_logs', [...waterLogs, ...seededWater]);
  }

  const todayIso = new Date().toISOString();
  const userBadges = getStore<any[]>('user_badges', []);
  const hasBadges = userBadges.some((ub) => ub.user_id === user.id);
  if (!hasBadges) {
    setStore('user_badges', [
      ...userBadges,
      { id: `${user.id}-ub-1`, user_id: user.id, badge_id: 'badge-1', unlocked_at: todayIso },
      { id: `${user.id}-ub-2`, user_id: user.id, badge_id: 'badge-2', unlocked_at: todayIso },
      { id: `${user.id}-ub-3`, user_id: user.id, badge_id: 'badge-5', unlocked_at: todayIso },
      { id: `${user.id}-ub-4`, user_id: user.id, badge_id: 'badge-9', unlocked_at: todayIso },
    ]);
  }

  const pointsHistory = getStore<any[]>('points_history', []);
  const hasPoints = pointsHistory.some((ph) => ph.user_id === user.id);
  if (!hasPoints) {
    setStore('points_history', [
      ...pointsHistory,
      { id: `${user.id}-ph-1`, user_id: user.id, points: 10, reason: 'Unlocked badge: First Meal', created_at: todayIso },
      { id: `${user.id}-ph-2`, user_id: user.id, points: 50, reason: 'Unlocked badge: 5-Day Streak', created_at: todayIso },
      { id: `${user.id}-ph-3`, user_id: user.id, points: 20, reason: 'Unlocked badge: Low Sugar Day', created_at: todayIso },
      { id: `${user.id}-ph-4`, user_id: user.id, points: 25, reason: 'Unlocked badge: Hydration Goal', created_at: todayIso },
    ]);
  }
}

function initMockData() {
  const activeUser = getStore<{ id: string; email: string } | null>('active_user', DEFAULT_USER);
  ensureUserProvisioned(DEFAULT_USER);
  if (activeUser && activeUser.id) {
    ensureUserProvisioned(activeUser);
  }
}

type PendingMutation =
  | { type: 'insert'; payload: any }
  | { type: 'upsert'; payload: any; options?: { onConflict?: string } }
  | { type: 'update'; values: any }
  | { type: 'delete' };

class MockQueryBuilder {
  private table: string;
  private filters: Array<(row: any) => boolean> = [];
  private orderField: string | null = null;
  private orderAsc = true;
  private limitCount: number | null = null;
  private isSingle = false;
  private isMaybeSingle = false;
  private countExact = false;
  private headOnly = false;
  private mutation: PendingMutation | null = null;

  constructor(table: string) {
    this.table = table;
    initMockData();
  }

  select(_columns = '*', options?: { count?: string; head?: boolean }) {
    if (options?.count === 'exact') {
      this.countExact = true;
    }
    if (options?.head) {
      this.headOnly = true;
    }
    return this;
  }

  eq(field: string, value: any) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  neq(field: string, value: any) {
    this.filters.push((row) => row[field] !== value);
    return this;
  }

  in(field: string, values: any[]) {
    const set = new Set(values);
    this.filters.push((row) => set.has(row[field]));
    return this;
  }

  gte(field: string, value: any) {
    this.filters.push((row) => String(row[field] ?? '') >= String(value));
    return this;
  }

  lte(field: string, value: any) {
    this.filters.push((row) => String(row[field] ?? '') <= String(value));
    return this;
  }

  order(field: string, options?: { ascending?: boolean }) {
    this.orderField = field;
    this.orderAsc = options?.ascending ?? true;
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  single() {
    this.isSingle = true;
    return this;
  }

  maybeSingle() {
    this.isMaybeSingle = true;
    return this;
  }

  insert(payload: any) {
    this.mutation = { type: 'insert', payload };
    return this;
  }

  upsert(payload: any, options?: { onConflict?: string }) {
    this.mutation = { type: 'upsert', payload, options };
    return this;
  }

  update(values: any) {
    this.mutation = { type: 'update', values };
    return this;
  }

  delete() {
    this.mutation = { type: 'delete' };
    return this;
  }

  private applySortAndLimit(rows: any[]) {
    let result = [...rows];
    if (this.orderField) {
      const field = this.orderField;
      const asc = this.orderAsc;
      result.sort((a, b) => {
        if (a[field] < b[field]) return asc ? -1 : 1;
        if (a[field] > b[field]) return asc ? 1 : -1;
        return 0;
      });
    }
    if (this.limitCount !== null) {
      result = result.slice(0, this.limitCount);
    }
    return result;
  }

  private execute() {
    const rows = getStore<any[]>(this.table, []);

    if (this.mutation) {
      if (this.mutation.type === 'insert') {
        const items = Array.isArray(this.mutation.payload)
          ? this.mutation.payload
          : [this.mutation.payload];
        const inserted = items.map((item) => ({
          id: item.id || generateUuidV4(),
          created_at: item.created_at || new Date().toISOString(),
          ...item,
        }));
        setStore(this.table, [...rows, ...inserted]);
        const data = this.isSingle || this.isMaybeSingle
          ? inserted[0] ?? null
          : Array.isArray(this.mutation.payload)
          ? inserted
          : inserted[0];
        return { data, error: null };
      }

      if (this.mutation.type === 'upsert') {
        const conflictKey = this.mutation.options?.onConflict || 'id';
        const items = Array.isArray(this.mutation.payload)
          ? this.mutation.payload
          : [this.mutation.payload];
        const updatedRows = [...rows];
        const affected: any[] = [];

        for (const item of items) {
          const idx =
            item[conflictKey] !== undefined
              ? updatedRows.findIndex((r) => r[conflictKey] === item[conflictKey])
              : -1;
          if (idx >= 0) {
            const nextRow = {
              ...updatedRows[idx],
              ...item,
              updated_at: new Date().toISOString(),
            };
            updatedRows[idx] = nextRow;
            affected.push(nextRow);
          } else {
            const newRow = {
              ...(this.table === 'profiles'
                ? createDefaultProfileForUser(
                    item.id || generateUuidV4(),
                    item.email || DEFAULT_USER.email
                  )
                : {}),
              id: item.id || generateUuidV4(),
              created_at: new Date().toISOString(),
              ...item,
            };
            updatedRows.push(newRow);
            affected.push(newRow);
          }
        }

        setStore(this.table, updatedRows);
        return {
          data: this.isSingle || this.isMaybeSingle ? affected[0] ?? null : affected,
          error: null,
        };
      }

      if (this.mutation.type === 'update') {
        const updateValues = this.mutation.values;
        const affected: any[] = [];
        const updated = rows.map((row) => {
          if (this.filters.every((fn) => fn(row))) {
            const nextRow = {
              ...row,
              ...updateValues,
              updated_at: new Date().toISOString(),
            };
            affected.push(nextRow);
            return nextRow;
          }
          return row;
        });
        setStore(this.table, updated);
        return {
          data: this.isSingle || this.isMaybeSingle ? affected[0] ?? null : affected,
          error: null,
        };
      }

      if (this.mutation.type === 'delete') {
        const removed: any[] = [];
        const remaining = rows.filter((row) => {
          const matched = this.filters.every((fn) => fn(row));
          if (matched) removed.push(row);
          return !matched;
        });
        setStore(this.table, remaining);
        return {
          data: this.isSingle || this.isMaybeSingle ? removed[0] ?? null : removed,
          error: null,
        };
      }
    }

    const matched = rows.filter((row) => this.filters.every((fn) => fn(row)));
    const count = matched.length;

    if (this.headOnly) {
      return { data: null, error: null, ...(this.countExact ? { count } : {}) };
    }

    const result = this.applySortAndLimit(matched);

    if (this.isSingle || this.isMaybeSingle) {
      if (!result[0] && this.isSingle && this.table === 'profiles') {
        const fallbackProfile =
          rows[0] || createDefaultProfileForUser(DEFAULT_USER.id, DEFAULT_USER.email);
        return { data: fallbackProfile, error: null };
      }
      return { data: result[0] ?? null, error: null };
    }

    return { data: result, error: null, ...(this.countExact ? { count } : {}) };
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

export function createMockSupabaseClient() {
  initMockData();
  const listeners = new Set<(event: string, session: any) => void>();

  const getActiveUser = () => {
    const stored = getStore<{ id: string; email: string } | null>('active_user', DEFAULT_USER);
    const user = stored && stored.id ? stored : DEFAULT_USER;
    ensureUserProvisioned(user);
    return user;
  };

  const getActiveSession = () => {
    const user = getActiveUser();
    return {
      access_token: 'local-session-token',
      user,
    };
  };

  return {
    auth: {
      getUser: async () => {
        const user = getActiveUser();
        return { data: { user }, error: null };
      },
      getSession: async () => {
        const session = getActiveSession();
        return { data: { session }, error: null };
      },
      onAuthStateChange: (callback: (event: string, session: any) => void) => {
        listeners.add(callback);
        return {
          data: {
            subscription: {
              unsubscribe: () => listeners.delete(callback),
            },
          },
        };
      },
      signUp: async ({ email }: { email: string; password?: string }) => {
        const cleanEmail = (email || DEFAULT_USER.email).trim().toLowerCase();
        const profiles = getStore<any[]>('profiles', []);
        const existing = profiles.find((p) => p.email?.toLowerCase() === cleanEmail);
        const user = existing
          ? { id: existing.id, email: existing.email }
          : { id: generateUuidV4(), email: cleanEmail };

        ensureUserProvisioned(user);
        setStore('active_user', user);
        const session = { access_token: 'local-session-token', user };
        listeners.forEach((cb) => cb('SIGNED_IN', session));
        return { data: { user, session }, error: null };
      },
      signInWithPassword: async ({ email }: { email: string; password?: string }) => {
        const cleanEmail = (email || DEFAULT_USER.email).trim().toLowerCase();
        const profiles = getStore<any[]>('profiles', []);
        const existing = profiles.find((p) => p.email?.toLowerCase() === cleanEmail);
        const user = existing
          ? { id: existing.id, email: existing.email }
          : { id: generateUuidV4(), email: cleanEmail };

        ensureUserProvisioned(user);
        setStore('active_user', user);
        const session = { access_token: 'local-session-token', user };
        listeners.forEach((cb) => cb('SIGNED_IN', session));
        return { data: { user, session }, error: null };
      },
      signOut: async () => {
        setStore('active_user', DEFAULT_USER);
        listeners.forEach((cb) => cb('SIGNED_OUT', null));
        return { error: null };
      },
    },
    from: (table: string) => new MockQueryBuilder(table),
    functions: {
      invoke: async (fnName: string, options?: { body?: any; headers?: Record<string, string> }) => {
        if (fnName === 'analyze-nutrition' || fnName === 'analyze-nutrition-gemini') {
          try {
            const response = await fetch('/api/analyze-nutrition', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(options?.body || {}),
            });
            const data = await response.json();
            if (!response.ok) {
              return { data: null, error: new Error(data.error || 'Failed to analyze nutrition') };
            }
            return { data, error: null };
          } catch (err: any) {
            return { data: null, error: err };
          }
        }

        if (fnName === 'check-badges') {
          const user = getActiveUser();
          if (!user) return { data: { success: true, newlyUnlocked: [], count: 0 }, error: null };

          const badges = getStore<any[]>('badges', DEFAULT_BADGES);
          const userBadges = getStore<any[]>('user_badges', []);
          const pointsHistory = getStore<any[]>('points_history', []);
          const meals = getStore<any[]>('meal_entries', []).filter((m) => m.user_id === user.id);
          const waterLogs = getStore<any[]>('water_logs', []).filter((w) => w.user_id === user.id);
          const mealPlans = getStore<any[]>('meal_plans', []).filter(
            (mp) => mp.user_id === user.id && mp.is_active
          );
          const profiles = getStore<any[]>('profiles', []);
          const profileIdx = profiles.findIndex((p) => p.id === user.id);
          const profile = profileIdx >= 0 ? profiles[profileIdx] : null;
          const tolerancePercent = mealPlans[0]?.tolerance_percent ?? 7;

          const evalCtx = { meals, waterLogs, profile, tolerancePercent };
          const metrics = computeSevenDayTargetMetrics(evalCtx);

          const unlockedIds = new Set(
            userBadges.filter((ub) => ub.user_id === user.id).map((ub) => ub.badge_id)
          );
          const newlyUnlocked: any[] = [];
          let addedPoints = 0;

          for (const badge of badges) {
            if (unlockedIds.has(badge.id)) continue;
            if (shouldUnlockBadge(badge, evalCtx, metrics)) {
              const nowIso = new Date().toISOString();
              userBadges.push({
                id: generateUuidV4(),
                user_id: user.id,
                badge_id: badge.id,
                unlocked_at: nowIso,
              });
              pointsHistory.push({
                id: generateUuidV4(),
                user_id: user.id,
                points: badge.points || 10,
                reason: `Unlocked badge: ${badge.name}`,
                created_at: nowIso,
              });
              newlyUnlocked.push({
                id: badge.id,
                name: badge.name,
                points: badge.points,
                icon: badge.icon,
              });
              addedPoints += badge.points || 0;
            }
          }

          if (newlyUnlocked.length > 0) {
            setStore('user_badges', userBadges);
            setStore('points_history', pointsHistory);
            if (profileIdx >= 0 && addedPoints > 0) {
              profiles[profileIdx] = {
                ...profiles[profileIdx],
                total_points: (profiles[profileIdx].total_points || 0) + addedPoints,
              };
              setStore('profiles', profiles);
            }
          }

          return {
            data: {
              success: true,
              newlyUnlocked,
              count: newlyUnlocked.length,
              calorieTargetDays: metrics.calorieTargetDays,
              waterTargetDays: metrics.waterTargetDays,
            },
            error: null,
          };
        }

        return { data: {}, error: null };
      },
    },
  };
}

/**
 * Fallback badge evaluation directly against real Supabase tables if Edge Functions are not yet deployed.
 */
async function evaluateBadgesViaSupabaseTables(
  client: ReturnType<typeof createClient<Database>>
) {
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) {
    return {
      data: { success: true, newlyUnlocked: [], count: 0, calorieTargetDays: 0, waterTargetDays: 0 },
      error: null,
    };
  }

  const sixtyDaysAgoIso = subDays(new Date(), 60).toISOString();
  const sevenDaysAgoIso = subDays(new Date(), 7).toISOString();

  const [badgesRes, userBadgesRes, profileRes, planRes, mealsRes, waterRes] = await Promise.all([
    client.from('badges').select('*'),
    client.from('user_badges').select('badge_id').eq('user_id', user.id),
    client.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    client
      .from('meal_plans')
      .select('tolerance_percent')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle(),
    client
      .from('meal_entries')
      .select('created_at, total_calories, total_protein, total_carbs, total_fat, analyzer_json')
      .eq('user_id', user.id)
      .gte('created_at', sixtyDaysAgoIso),
    client
      .from('water_logs')
      .select('created_at, amount_ml')
      .eq('user_id', user.id)
      .gte('created_at', sevenDaysAgoIso),
  ]);

  const badges = (badgesRes.data || []) as any[];
  const unlockedIds = new Set((userBadgesRes.data || []).map((ub: any) => ub.badge_id));
  const profile = profileRes.data as any;
  const tolerancePercent = (planRes.data as any)?.tolerance_percent ?? 7;
  const meals = (mealsRes.data || []) as any[];
  const waterLogs = (waterRes.data || []) as any[];

  const evalCtx = { meals, waterLogs, profile, tolerancePercent };
  const metrics = computeSevenDayTargetMetrics(evalCtx);

  const newlyUnlocked: any[] = [];
  let addedPoints = 0;

  for (const badge of badges) {
    if (unlockedIds.has(badge.id)) continue;
    if (shouldUnlockBadge(badge, evalCtx, metrics)) {
      const { error: ubErr } = await client.from('user_badges').insert({
        user_id: user.id,
        badge_id: badge.id,
      });
      if (!ubErr) {
        await client.from('points_history').insert({
          user_id: user.id,
          points: badge.points || 10,
          reason: `Unlocked badge: ${badge.name}`,
        });
        addedPoints += badge.points || 0;
        newlyUnlocked.push({
          id: badge.id,
          name: badge.name,
          points: badge.points,
          icon: badge.icon,
        });
      }
    }
  }

  if (profile && addedPoints > 0) {
    await client
      .from('profiles')
      .update({ total_points: (profile.total_points || 0) + addedPoints })
      .eq('id', user.id);
  }

  return {
    data: {
      success: true,
      newlyUnlocked,
      count: newlyUnlocked.length,
      calorieTargetDays: metrics.calorieTargetDays,
      waterTargetDays: metrics.waterTargetDays,
    },
    error: null,
  };
}

function createConnectedSupabaseClient(): ReturnType<typeof createClient<Database>> {
  const realClient = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  const originalInvoke = realClient.functions.invoke.bind(realClient.functions);

  // Enhance functions.invoke so Express /api/analyze-nutrition and Supabase Edge Functions work seamlessly together
  const enhancedFunctions = Object.assign(
    Object.create(Object.getPrototypeOf(realClient.functions)),
    realClient.functions,
    {
      invoke: async (fnName: string, options?: any) => {
        if (fnName === 'analyze-nutrition' || fnName === 'analyze-nutrition-gemini') {
          try {
            const resp = await fetch('/api/analyze-nutrition', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(options?.body || {}),
            });
            if (resp.ok) {
              const data = await resp.json();
              return { data, error: null };
            }
          } catch {
            // Fall through to Supabase Edge Function
          }
          return originalInvoke(fnName, options);
        }

        if (fnName === 'check-badges') {
          try {
            const res = await originalInvoke(fnName, options);
            if (!res.error && res.data && typeof res.data.calorieTargetDays === 'number') {
              return res;
            }
          } catch {
            // Fall through to direct Supabase table evaluation
          }
          return evaluateBadgesViaSupabaseTables(realClient);
        }

        return originalInvoke(fnName, options);
      },
    }
  );

  return new Proxy(realClient, {
    get(target, prop, receiver) {
      if (prop === 'functions') return enhancedFunctions;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export const supabase: ReturnType<typeof createClient<Database>> = isSupabaseConfigured
  ? createConnectedSupabaseClient()
  : (createMockSupabaseClient() as any);

/**
 * Safely saves or updates a user's active meal_plans row using valid Postgres UUIDs
 * (avoids non-UUID composite string IDs that fail PostgreSQL UUID column validation).
 */
export async function saveActiveMealPlan(
  userId: string,
  payload: {
    daily_target_calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    tolerance_percent?: number;
    plan_json: Record<string, any>;
  }
) {
  const { data: existing } = await supabase
    .from('meal_plans')
    .select('id')
    .eq('user_id', userId)
    .eq('is_active', true)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    return supabase
      .from('meal_plans')
      .update({
        daily_target_calories: payload.daily_target_calories,
        protein_g: payload.protein_g,
        carbs_g: payload.carbs_g,
        fat_g: payload.fat_g,
        tolerance_percent: payload.tolerance_percent ?? 7,
        plan_json: payload.plan_json,
      })
      .eq('id', existing.id)
      .select()
      .maybeSingle();
  }

  return supabase
    .from('meal_plans')
    .insert({
      user_id: userId,
      is_active: true,
      daily_target_calories: payload.daily_target_calories,
      protein_g: payload.protein_g,
      carbs_g: payload.carbs_g,
      fat_g: payload.fat_g,
      tolerance_percent: payload.tolerance_percent ?? 7,
      plan_json: payload.plan_json,
    })
    .select()
    .maybeSingle();
}

/**
 * Returns the authenticated user ID, or DEFAULT_USER.id only in local mode.
 * Returns null if Supabase is connected and the visitor has not signed in yet.
 */
export async function resolveCurrentUserId(): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user?.id) return user.id;
  return isSupabaseConfigured ? null : DEFAULT_USER.id;
}