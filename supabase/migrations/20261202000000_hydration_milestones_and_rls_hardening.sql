-- Additive migration: Hydration tracking, 7-day target milestones, auto-profile trigger, and RLS hardening
-- Preserves all existing tables and data from 20250930204236_5d5b028d-c53d-4965-8897-fbcf1750512e.sql

-- 1. Add water_goal_ml and theme_preference to profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS water_goal_ml INTEGER NOT NULL DEFAULT 2500
  CHECK (water_goal_ml >= 500 AND water_goal_ml <= 8000);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS theme_preference TEXT NOT NULL DEFAULT 'system'
  CHECK (theme_preference IN ('light', 'dark', 'system'));

-- 2. Create water_logs table
CREATE TABLE IF NOT EXISTS public.water_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_ml INTEGER NOT NULL CHECK (amount_ml > 0 AND amount_ml <= 5000),
  label TEXT NOT NULL DEFAULT 'Glass of Water',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_water_logs_user_created
  ON public.water_logs (user_id, created_at DESC);

ALTER TABLE public.water_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'water_logs' AND policyname = 'Users can view own water logs'
  ) THEN
    CREATE POLICY "Users can view own water logs"
      ON public.water_logs FOR SELECT
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'water_logs' AND policyname = 'Users can insert own water logs'
  ) THEN
    CREATE POLICY "Users can insert own water logs"
      ON public.water_logs FOR INSERT
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'water_logs' AND policyname = 'Users can update own water logs'
  ) THEN
    CREATE POLICY "Users can update own water logs"
      ON public.water_logs FOR UPDATE
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'water_logs' AND policyname = 'Users can delete own water logs'
  ) THEN
    CREATE POLICY "Users can delete own water logs"
      ON public.water_logs FOR DELETE
      USING (auth.uid() = user_id);
  END IF;
END $$;

-- 3. Create hydration_reminder_settings table (per-user persistent reminder preferences)
CREATE TABLE IF NOT EXISTS public.hydration_reminder_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  interval_minutes INTEGER NOT NULL DEFAULT 60 CHECK (interval_minutes IN (30, 60, 90, 120)),
  start_hour INTEGER NOT NULL DEFAULT 8 CHECK (start_hour >= 0 AND start_hour <= 23),
  end_hour INTEGER NOT NULL DEFAULT 22 CHECK (end_hour >= 0 AND end_hour <= 23),
  browser_push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  default_amount_ml INTEGER NOT NULL DEFAULT 250,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.hydration_reminder_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'hydration_reminder_settings' AND policyname = 'Users can manage own reminder settings'
  ) THEN
    CREATE POLICY "Users can manage own reminder settings"
      ON public.hydration_reminder_settings FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- 4. Tighten overly permissive INSERT RLS policies on user_badges & points_history
-- (Service role in Edge Functions automatically bypasses RLS; authenticated clients may only insert for themselves)
DROP POLICY IF EXISTS "System can insert user badges" ON public.user_badges;
CREATE POLICY "Users can insert own badges"
  ON public.user_badges FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "System can insert points" ON public.points_history;
CREATE POLICY "Users can insert own points"
  ON public.points_history FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Ensure meal_plans has RLS enabled (fixes UNRESTRICTED table warning) and complete owner policies
ALTER TABLE public.meal_plans ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meal_plans' AND policyname = 'Users can view own meal plans'
  ) THEN
    CREATE POLICY "Users can view own meal plans"
      ON public.meal_plans FOR SELECT
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meal_plans' AND policyname = 'Users can insert own meal plans'
  ) THEN
    CREATE POLICY "Users can insert own meal plans"
      ON public.meal_plans FOR INSERT
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meal_plans' AND policyname = 'Users can update own meal plans'
  ) THEN
    CREATE POLICY "Users can update own meal plans"
      ON public.meal_plans FOR UPDATE
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meal_plans' AND policyname = 'Users can delete own meal plans'
  ) THEN
    CREATE POLICY "Users can delete own meal plans"
      ON public.meal_plans FOR DELETE
      USING (auth.uid() = user_id);
  END IF;
END $$;

-- 5. Auto-provision a profile row when a new auth.users account signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    email,
    target_calories,
    protein_g,
    carbs_g,
    fat_g,
    water_goal_ml,
    goal,
    baseline_activity,
    dietary_preferences
  )
  VALUES (
    NEW.id,
    NEW.email,
    2250,
    150,
    235,
    72,
    2500,
    'maintain',
    'moderate',
    'Balanced'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 6. Seed new hydration and 7-day consecutive target milestone badges (idempotent)
INSERT INTO public.badges (name, description, icon, points, rule_json)
VALUES
  ('Hydration Goal', 'Reach your daily hydration target of 2,500 ml in a single day', '💧', 25, '{"type": "daily_water", "target_ml": 2500}'::jsonb),
  ('7-Day Calorie Target', 'Hit your daily calorie target window (±7%) for 7 consecutive days', '🎯', 150, '{"type": "calorie_target_streak", "days": 7}'::jsonb),
  ('7-Day Hydration Streak', 'Meet your daily water intake target for 7 consecutive days', '🌊', 150, '{"type": "water_target_streak", "days": 7}'::jsonb)
ON CONFLICT (name) DO UPDATE
SET
  description = EXCLUDED.description,
  points = EXCLUDED.points,
  rule_json = EXCLUDED.rule_json;
