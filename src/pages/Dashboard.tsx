import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  Trash2,
  Plus,
  Utensils,
  Droplets,
  Sparkles,
  CheckCircle2,
  ScanBarcode,
  Award,
  Bell,
  BellOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { supabase, resolveCurrentUserId } from '@/integrations/supabase/client';
import { getCalorieTargetWindow } from '@/lib/nutritionRules';
import { useToast } from '@/hooks/use-toast';
import { DesktopHeader, MobileTopBar, MobileNav } from '@/components/MobileNav';
import { resolveDietaryPreset } from '@/lib/dietaryMacros';
import {
  getHydrationReminderSettings,
  saveHydrationReminderSettings,
  triggerImmediateHydrationReminder,
  requestBrowserNotificationPermission,
  getNextReminderLabel,
  notifyWaterLogUpdated,
  HydrationReminderSettings,
} from '@/lib/hydrationReminders';
import { format, startOfDay, endOfDay } from 'date-fns';

type Profile = {
  id?: string;
  target_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  water_goal_ml?: number;
  current_streak_days: number;
  longest_streak_days?: number;
  total_points: number;
  goal: string;
  dietary_preferences?: string | null;
};

type MealPlan = {
  daily_target_calories: number;
  tolerance_percent: number;
  plan_json?: {
    meals_per_day?: number;
    snacks_allowed?: boolean;
    water_goal_ml?: number;
  };
};

type JournalFilter = 'all' | 'meals' | 'water' | 'breakfast' | 'lunch' | 'dinner' | 'snack';

type MealEntry = {
  id: string;
  created_at: string;
  meal_slot: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fat: number;
  confidence?: number | null;
  notes?: string | null;
  analyzer_json?: {
    food?: Array<{
      name: string;
      quantity: string;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
    }>;
    suggestions?: Array<{
      reason: string;
      replacement: string;
    }>;
    flags?: string[];
  };
};

type WaterLog = {
  id: string;
  user_id: string;
  amount_ml: number;
  label: string;
  created_at: string;
};

type DailyTotals = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  mealCount: number;
  waterMl: number;
  waterCount: number;
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [mealPlan, setMealPlan] = useState<MealPlan | null>(null);
  const [todaysMeals, setTodaysMeals] = useState<MealEntry[]>([]);
  const [todaysWater, setTodaysWater] = useState<WaterLog[]>([]);
  const [journalFilter, setJournalFilter] = useState<JournalFilter>('all');
  const [dailyTotals, setDailyTotals] = useState<DailyTotals>({
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    mealCount: 0,
    waterMl: 0,
    waterCount: 0,
  });
  const [calorieTargetDays, setCalorieTargetDays] = useState<number>(6);
  const [waterTargetDays, setWaterTargetDays] = useState<number>(6);
  const [reminderSettings, setReminderSettings] = useState<HydrationReminderSettings>(() =>
    getHydrationReminderSettings()
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    initializeDashboard();

    const onWaterUpdated = () => {
      loadTodaysJournal();
      checkBadges();
    };

    const onReminderSettingsChanged = (e: Event) => {
      const custom = e as CustomEvent<HydrationReminderSettings>;
      setReminderSettings(custom.detail || getHydrationReminderSettings());
    };

    window.addEventListener('cw:water-updated', onWaterUpdated);
    window.addEventListener('cw:reminder-settings-updated', onReminderSettingsChanged);

    return () => {
      window.removeEventListener('cw:water-updated', onWaterUpdated);
      window.removeEventListener('cw:reminder-settings-updated', onReminderSettingsChanged);
    };
  }, []);

  const initializeDashboard = async () => {
    try {
      const userId = await resolveCurrentUserId();
      if (!userId) {
        navigate('/auth');
        return;
      }

      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      setProfile(
        (profileData as Profile) || {
          id: userId,
          target_calories: 2250,
          protein_g: 150,
          carbs_g: 235,
          fat_g: 72,
          water_goal_ml: 2500,
          current_streak_days: 0,
          longest_streak_days: 0,
          total_points: 0,
          goal: 'recomposition',
        }
      );

      const { data: planData } = await supabase
        .from('meal_plans')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();

      if (planData) {
        setMealPlan(planData as unknown as MealPlan);
      }

      await loadTodaysJournal(userId);
      await checkBadges();
    } catch (error) {
      console.error('Error initializing dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  const checkBadges = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const { data } = await supabase.functions.invoke('check-badges', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (typeof data?.calorieTargetDays === 'number') {
        setCalorieTargetDays(data.calorieTargetDays);
      }
      if (typeof data?.waterTargetDays === 'number') {
        setWaterTargetDays(data.waterTargetDays);
      }

      if (data?.newlyUnlocked?.length > 0) {
        for (const badge of data.newlyUnlocked) {
          toast({
            title: `Milestone Unlocked: ${badge.name}`,
            description: `+${badge.points} pts credited to your ledger.`,
          });
        }
        const userId = session.user?.id || (await resolveCurrentUserId());
        if (userId) {
          const { data: updatedProfile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .maybeSingle();
          if (updatedProfile) {
            setProfile(updatedProfile as Profile);
          }
        }
      }
    } catch (error) {
      console.error('Error checking badges:', error);
    }
  };

  const loadTodaysJournal = async (uid?: string) => {
    try {
      const userId = uid || (await resolveCurrentUserId());
      if (!userId) return;

      const now = new Date();
      const dayStartIso = startOfDay(now).toISOString();
      const dayEndIso = endOfDay(now).toISOString();

      const { data: mealData, error: mealErr } = await supabase
        .from('meal_entries')
        .select('id, created_at, meal_slot, total_calories, total_protein, total_carbs, total_fat, confidence, notes, analyzer_json')
        .eq('user_id', userId)
        .gte('created_at', dayStartIso)
        .lte('created_at', dayEndIso)
        .order('created_at', { ascending: false });

      if (mealErr) throw mealErr;

      const { data: waterData, error: waterErr } = await supabase
        .from('water_logs')
        .select('*')
        .eq('user_id', userId)
        .gte('created_at', dayStartIso)
        .lte('created_at', dayEndIso)
        .order('created_at', { ascending: false });

      if (waterErr) {
        console.warn('Error loading water_logs:', waterErr.message);
      }

      const entries = (mealData || []) as MealEntry[];
      const waterEntries = (waterData || []) as WaterLog[];

      setTodaysMeals(entries);
      setTodaysWater(waterEntries);

      const totals = entries.reduce(
        (acc, meal) => ({
          ...acc,
          calories: acc.calories + (meal.total_calories || 0),
          protein: acc.protein + (meal.total_protein || 0),
          carbs: acc.carbs + (meal.total_carbs || 0),
          fat: acc.fat + (meal.total_fat || 0),
          mealCount: acc.mealCount + 1,
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0, mealCount: 0, waterMl: 0, waterCount: 0 }
      );

      totals.waterMl = waterEntries.reduce((sum, w) => sum + (w.amount_ml || 0), 0);
      totals.waterCount = waterEntries.length;

      setDailyTotals(totals);
    } catch (error: any) {
      console.error('Error loading journal:', error);
    }
  };

  const handleAddWater = async (amountMl: number, label: string) => {
    try {
      const userId = await resolveCurrentUserId();
      if (!userId) {
        navigate('/auth');
        return;
      }

      const { error } = await supabase.from('water_logs').insert({
        user_id: userId,
        amount_ml: amountMl,
        label,
        created_at: new Date().toISOString(),
      });

      if (error) throw error;

      saveHydrationReminderSettings({
        lastReminderAt: new Date().toISOString(),
        snoozedUntil: null,
      });

      toast({
        title: `Logged +${amountMl} ml water`,
        description: `${label} added to today's hydration log.`,
      });

      await loadTodaysJournal(userId);
      await checkBadges();
      notifyWaterLogUpdated();
    } catch (error: any) {
      toast({
        title: 'Could not log water',
        description: error.message,
        variant: 'destructive',
      });
    }
  };

  const handleDeleteWater = async (waterId: string) => {
    try {
      const { error } = await supabase.from('water_logs').delete().eq('id', waterId);
      if (error) throw error;

      toast({
        title: 'Hydration entry removed',
        description: 'Daily water intake updated.',
      });
      await loadTodaysJournal();
      await checkBadges();
      notifyWaterLogUpdated();
    } catch (error: any) {
      toast({
        title: 'Could not remove water log',
        description: error.message,
        variant: 'destructive',
      });
    }
  };

  const handleDeleteMeal = async (mealId: string) => {
    try {
      const { error } = await supabase
        .from('meal_entries')
        .delete()
        .eq('id', mealId);

      if (error) throw error;

      toast({
        title: 'Meal entry removed',
        description: 'Your daily macro totals have been updated.',
      });

      await loadTodaysJournal();
      await checkBadges();
    } catch (error: any) {
      toast({
        title: 'Could not delete meal',
        description: error.message,
        variant: 'destructive',
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background">
        <DesktopHeader />
        <MobileTopBar title="CalorieWise" />
        <div className="max-w-6xl w-full mx-auto px-4 md:px-8 py-6 space-y-4">
          <div className="h-7 w-48 bg-muted animate-pulse rounded-md" />
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 h-80 bg-card border border-border rounded-xl animate-pulse" />
            <div className="lg:col-span-7 h-80 bg-card border border-border rounded-xl animate-pulse" />
          </div>
        </div>
        <MobileNav />
      </div>
    );
  }

  if (!profile) {
    return null;
  }

  const targetCal = Math.max(profile.target_calories || 2250, 1);
  const targetP = Math.max(profile.protein_g || 150, 1);
  const targetC = Math.max(profile.carbs_g || 235, 1);
  const targetF = Math.max(profile.fat_g || 72, 1);
  const waterGoalMl = Math.max(profile.water_goal_ml || mealPlan?.plan_json?.water_goal_ml || 2500, 500);
  const tolerancePct = mealPlan?.tolerance_percent || 7;
  const calWin = getCalorieTargetWindow(targetCal, tolerancePct);
  const minOptimalCal = calWin.min;
  const maxOptimalCal = calWin.max;

  const calorieProgress = Math.min((dailyTotals.calories / targetCal) * 100, 100);
  const proteinProgress = Math.min((dailyTotals.protein / targetP) * 100, 100);
  const carbsProgress = Math.min((dailyTotals.carbs / targetC) * 100, 100);
  const fatProgress = Math.min((dailyTotals.fat / targetF) * 100, 100);
  const waterProgress = Math.min((dailyTotals.waterMl / waterGoalMl) * 100, 100);
  const remainingCalories = Math.max(targetCal - dailyTotals.calories, 0);
  const glassesLogged = (dailyTotals.waterMl / 250).toFixed(1).replace(/\.0$/, '');
  const glassesTarget = Math.round(waterGoalMl / 250);

  const showMeals = journalFilter !== 'water';
  const showWater = journalFilter === 'all' || journalFilter === 'water';

  const filteredMeals =
    journalFilter === 'all' || journalFilter === 'meals'
      ? todaysMeals
      : journalFilter === 'water'
      ? []
      : todaysMeals.filter((m) => m.meal_slot === journalFilter);

  const getGoalLabel = (goal: string) => {
    switch (goal) {
      case 'lose_weight':
        return 'Fat Loss (-300 kcal)';
      case 'gain_weight':
        return 'Lean Mass (+300 kcal)';
      case 'maintain':
        return 'Maintenance';
      case 'recomposition':
        return 'Recomposition';
      default:
        return 'Custom Plan';
    }
  };

  const circleRadius = 34;
  const circleCircumference = 2 * Math.PI * circleRadius;
  const strokeDashoffset =
    circleCircumference - (calorieProgress / 100) * circleCircumference;
  const activeDiet = resolveDietaryPreset(profile.dietary_preferences);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background pb-20 md:pb-12">
      <DesktopHeader />
      <MobileTopBar title="CalorieWise" subtitle={format(new Date(), 'EEE, MMM d')} />

      <main className="max-w-6xl w-full mx-auto px-4 md:px-8 pt-4 md:pt-6 space-y-5 overflow-x-hidden">
        {/* Top Context Header & Key Metrics Strip */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 border-b border-border pb-4 min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground break-words">
              {format(new Date(), 'EEE, MMM d')} · {getGoalLabel(profile.goal)} · Diet: {activeDiet.label} · Optimal: {minOptimalCal}–{maxOptimalCal} kcal
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
              Daily Nutrition & Hydration Overview
            </h1>
          </div>

          <div className="grid grid-cols-4 gap-2 sm:flex sm:items-center sm:gap-5 text-xs bg-card sm:bg-transparent p-2.5 sm:p-0 rounded-xl border border-border sm:border-0 min-w-0">
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block truncate">Streak</span>
              <span className="font-mono tabular-nums font-bold text-foreground block truncate">
                {profile.current_streak_days}d
              </span>
            </div>
            <div className="hidden sm:block h-6 w-px bg-border" />
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block truncate">Points</span>
              <span className="font-mono tabular-nums font-bold text-foreground block truncate">
                {profile.total_points} pts
              </span>
            </div>
            <div className="hidden sm:block h-6 w-px bg-border" />
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block truncate">Meals</span>
              <span className="font-mono tabular-nums font-bold text-foreground block truncate">
                {dailyTotals.mealCount}
              </span>
            </div>
            <div className="hidden sm:block h-6 w-px bg-border" />
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block truncate">Water</span>
              <span className="font-mono tabular-nums font-bold text-blue-600 block truncate">
                {dailyTotals.waterMl} ml
              </span>
            </div>
          </div>
        </div>

        {/* 2-Column Main Workspace (Zero Horizontal Overflow) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start w-full min-w-0">
          {/* Left Column: Energy & Macro Budget + Daily Hydration Card */}
          <div className="lg:col-span-5 space-y-4 min-w-0 w-full">
            {/* Energy & Macro Budget Card */}
            <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
              <CardHeader className="py-3.5 px-4 border-b border-border">
                <CardTitle className="text-sm font-semibold flex items-center justify-between gap-2 min-w-0">
                  <span className="truncate">Energy & Macro Budget</span>
                  <button
                    type="button"
                    onClick={() => navigate('/profile')}
                    className="text-xs font-normal font-mono tabular-nums text-primary hover:underline shrink-0"
                  >
                    {activeDiet.label} · {targetCal} kcal
                  </button>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-4">
                {/* Ring + Consumed / Remaining */}
                <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                  <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                    <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                      <circle
                        cx="40"
                        cy="40"
                        r={circleRadius}
                        fill="transparent"
                        stroke="hsl(var(--secondary))"
                        strokeWidth="7"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r={circleRadius}
                        fill="transparent"
                        stroke="hsl(var(--primary))"
                        strokeWidth="7"
                        strokeDasharray={circleCircumference}
                        strokeDashoffset={strokeDashoffset}
                        strokeLinecap="round"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-xs font-bold font-mono tabular-nums text-foreground">
                        {Math.round(calorieProgress)}%
                      </span>
                      <span className="text-[10px] text-muted-foreground">used</span>
                    </div>
                  </div>

                  <div className="flex-1 grid grid-cols-2 gap-2 min-w-0">
                    <div className="p-2.5 rounded-xl bg-secondary/40 border border-border/60 min-w-0">
                      <p className="text-[11px] text-muted-foreground truncate">Consumed</p>
                      <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-foreground mt-0.5 truncate">
                        {dailyTotals.calories}{' '}
                        <span className="text-[10px] font-sans font-normal text-muted-foreground">kcal</span>
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-secondary/40 border border-border/60 min-w-0">
                      <p className="text-[11px] text-muted-foreground truncate">Remaining</p>
                      <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-primary mt-0.5 truncate">
                        {remainingCalories}{' '}
                        <span className="text-[10px] font-sans font-normal text-muted-foreground">kcal</span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Macronutrient Progress Bars */}
                <div className="space-y-3 pt-2 border-t border-border">
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs mb-1">
                      <span className="font-medium text-foreground">Protein</span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        <strong className="text-foreground">{dailyTotals.protein}g</strong> / {targetP}g ({Math.max(targetP - dailyTotals.protein, 0)}g left)
                      </span>
                    </div>
                    <Progress value={proteinProgress} className="h-1.5" />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs mb-1">
                      <span className="font-medium text-foreground">Carbohydrates</span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        <strong className="text-foreground">{dailyTotals.carbs}g</strong> / {targetC}g ({Math.max(targetC - dailyTotals.carbs, 0)}g left)
                      </span>
                    </div>
                    <Progress value={carbsProgress} className="h-1.5" />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs mb-1">
                      <span className="font-medium text-foreground">Dietary Fat</span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        <strong className="text-foreground">{dailyTotals.fat}g</strong> / {targetF}g ({Math.max(targetF - dailyTotals.fat, 0)}g left)
                      </span>
                    </div>
                    <Progress value={fatProgress} className="h-1.5" />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Daily Hydration & Water Tracker Card */}
            <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
              <CardHeader className="py-3.5 px-4 border-b border-border">
                <CardTitle className="text-sm font-semibold flex items-center justify-between gap-2 min-w-0">
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <Droplets className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="truncate">Daily Water & Hydration</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-muted-foreground shrink-0">
                    {glassesLogged}/{glassesTarget} glasses
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="text-lg sm:text-xl font-bold font-mono tabular-nums text-foreground">
                      {dailyTotals.waterMl} ml
                    </span>
                    <span className="text-xs text-muted-foreground font-mono tabular-nums ml-1.5">
                      / {waterGoalMl} ml ({Math.round(waterProgress)}%)
                    </span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-blue-600 font-medium">
                    {Math.max(waterGoalMl - dailyTotals.waterMl, 0)} ml left
                  </span>
                </div>

                <div className="h-2 bg-secondary rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-200 rounded-full"
                    style={{ width: `${waterProgress}%` }}
                  />
                </div>

                {/* Visual Glass Indicators */}
                <div className="grid grid-cols-10 gap-1 pt-0.5">
                  {Array.from({ length: 10 }).map((_, idx) => {
                    const filled = dailyTotals.waterMl >= (idx + 1) * 250;
                    return (
                      <div
                        key={idx}
                        title={`${(idx + 1) * 250} ml`}
                        className={`h-2 rounded-sm transition-colors ${
                          filled ? 'bg-blue-600' : 'bg-secondary border border-border'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Quick Add Water Buttons */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleAddWater(250, 'Glass of Water (250ml)')}
                    className="h-8 text-xs font-mono tabular-nums px-2 hover:border-blue-600 hover:text-blue-600"
                  >
                    +250 ml
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleAddWater(500, 'Hydration Bottle (500ml)')}
                    className="h-8 text-xs font-mono tabular-nums px-2 hover:border-blue-600 hover:text-blue-600"
                  >
                    +500 ml
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleAddWater(750, 'Sports Flask (750ml)')}
                    className="h-8 text-xs font-mono tabular-nums px-2 hover:border-blue-600 hover:text-blue-600"
                  >
                    +750 ml
                  </Button>
                </div>

                {/* Smart Hydration Reminders Control Bar */}
                <div className="pt-3 border-t border-border space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {reminderSettings.enabled ? (
                        <Bell className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      ) : (
                        <BellOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-foreground truncate">
                        Hydration Reminders
                      </span>
                      <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-secondary text-muted-foreground shrink-0">
                        {getNextReminderLabel(
                          reminderSettings,
                          todaysWater[0]?.created_at || null
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const nextState = !reminderSettings.enabled;
                          const updated = saveHydrationReminderSettings({
                            enabled: nextState,
                          });
                          setReminderSettings(updated);
                          toast({
                            title: nextState
                              ? 'Hydration reminders enabled'
                              : 'Hydration reminders paused',
                            description: nextState
                              ? `You will be reminded every ${updated.intervalMinutes} minutes.`
                              : 'Scheduled hydration alerts are paused.',
                          });
                        }}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                          reminderSettings.enabled
                            ? 'bg-blue-600/10 text-blue-600 border-blue-600/30'
                            : 'bg-secondary text-muted-foreground border-border'
                        }`}
                      >
                        {reminderSettings.enabled ? 'Active' : 'Paused'}
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerImmediateHydrationReminder()}
                        className="px-2 py-0.5 text-[11px] font-medium rounded border border-border bg-card hover:border-blue-600 hover:text-blue-600 transition-colors"
                      >
                        Remind Now
                      </button>
                    </div>
                  </div>

                  {/* Interval Cadence & Push Notification Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                    <div className="flex items-center gap-1">
                      <span className="text-muted-foreground mr-0.5">Every:</span>
                      {([30, 60, 90, 120] as const).map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => {
                            const updated = saveHydrationReminderSettings({
                              enabled: true,
                              intervalMinutes: mins,
                            });
                            setReminderSettings(updated);
                            toast({
                              title: `Reminder cadence set to ${mins} mins`,
                              description: 'Hydration check-ins updated.',
                            });
                          }}
                          className={`px-1.5 py-0.5 rounded font-mono tabular-nums transition-colors ${
                            reminderSettings.intervalMinutes === mins && reminderSettings.enabled
                              ? 'bg-blue-600 text-white font-semibold'
                              : 'bg-secondary text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {mins === 120 ? '2h' : `${mins}m`}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        const perm = await requestBrowserNotificationPermission();
                        if (perm === 'granted') {
                          toast({
                            title: 'Browser push alerts enabled',
                            description: 'You will receive system notifications alongside in-app toast check-ins.',
                          });
                        } else {
                          toast({
                            title: 'In-app toast reminders active',
                            description: 'Interactive local toast reminders are active and linked to your water log.',
                          });
                        }
                      }}
                      className="text-[11px] text-blue-600 hover:underline font-medium"
                    >
                      {reminderSettings.browserPushEnabled ? 'Push + Toast Active' : 'Enable Push'}
                    </button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 7-Day Consecutive Target Milestones Summary */}
            <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
              <CardContent className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 truncate">
                    <Award className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate">7-Day Target Streaks</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/badges')}
                    className="text-[11px] font-medium text-primary hover:underline shrink-0"
                  >
                    View Milestones →
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/badges')}
                    className="text-left p-2.5 rounded-lg border border-border bg-secondary/35 hover:border-primary/40 transition-colors min-w-0"
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-medium text-foreground truncate">Calorie Target</span>
                      <span className="font-mono tabular-nums font-bold text-primary shrink-0">
                        {calorieTargetDays}/7d
                      </span>
                    </div>
                    <Progress value={(calorieTargetDays / 7) * 100} className="h-1.5 mt-1.5" />
                    <p className="text-[10px] text-muted-foreground font-mono tabular-nums mt-1 truncate">
                      {calorieTargetDays >= 7 ? 'Unlocked (+150 pts)' : 'Reward: +150 pts'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/badges')}
                    className="text-left p-2.5 rounded-lg border border-border bg-secondary/35 hover:border-blue-600/40 transition-colors min-w-0"
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-medium text-foreground truncate">Water Target</span>
                      <span className="font-mono tabular-nums font-bold text-blue-600 shrink-0">
                        {waterTargetDays}/7d
                      </span>
                    </div>
                    <div className="h-1.5 bg-secondary rounded-full overflow-hidden mt-1.5">
                      <div
                        className="h-full bg-blue-600 transition-all duration-200 rounded-full"
                        style={{ width: `${Math.min((waterTargetDays / 7) * 100, 100)}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground font-mono tabular-nums mt-1 truncate">
                      {waterTargetDays >= 7 ? 'Unlocked (+150 pts)' : 'Reward: +150 pts'}
                    </p>
                  </button>
                </div>
              </CardContent>
            </Card>

            {/* Quick Scan Actions: AI Plate Scanner + Barcode Scanner */}
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                onClick={() => navigate('/analyze?mode=scanner')}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground h-10 text-xs font-semibold rounded-xl px-3"
              >
                <Camera className="w-4 h-4 mr-1.5 shrink-0" />
                <span className="truncate">Scan Plate</span>
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate('/analyze?mode=barcode')}
                className="w-full h-10 text-xs font-semibold rounded-xl px-3 border-border hover:bg-secondary"
              >
                <ScanBarcode className="w-4 h-4 mr-1.5 text-primary shrink-0" />
                <span className="truncate">Scan Barcode</span>
              </Button>
            </div>
          </div>

          {/* Right Column: Today's Meal & Hydration Journal */}
          <div className="lg:col-span-7 min-w-0 w-full">
            <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
              <CardHeader className="py-3.5 px-4 space-y-3 border-b border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <CardTitle className="text-sm sm:text-base font-semibold">
                      Today's Meal & Hydration Journal
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {todaysMeals.length} meals ({dailyTotals.calories} kcal) · {todaysWater.length} water logs ({dailyTotals.waterMl} ml)
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleAddWater(250, 'Quick Glass (250ml)')}
                      className="h-8 px-2.5 text-xs font-medium text-blue-600 border-blue-600/30 hover:bg-blue-600/10"
                    >
                      <Droplets className="w-3.5 h-3.5 mr-1 shrink-0" />
                      <span>+250ml</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate('/analyze?mode=barcode')}
                      className="h-8 px-2.5 text-xs font-medium"
                    >
                      <ScanBarcode className="w-3.5 h-3.5 mr-1 text-primary shrink-0" />
                      <span>Barcode</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate('/analyze')}
                      className="h-8 px-2.5 text-xs font-medium"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1 shrink-0" />
                      <span>Meal</span>
                    </Button>
                  </div>
                </div>

                {/* Journal Filter Controls — Flex-Wrap so it NEVER scrolls horizontally */}
                <div className="flex flex-wrap items-center gap-1 p-1 bg-secondary rounded-lg w-full">
                  {(
                    [
                      { id: 'all', label: `All (${todaysMeals.length + todaysWater.length})` },
                      { id: 'meals', label: `Meals (${todaysMeals.length})` },
                      { id: 'water', label: `Water (${todaysWater.length})` },
                      { id: 'breakfast', label: 'Breakfast' },
                      { id: 'lunch', label: 'Lunch' },
                      { id: 'dinner', label: 'Dinner' },
                      { id: 'snack', label: 'Snack' },
                    ] as { id: JournalFilter; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setJournalFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        journalFilter === tab.id
                          ? 'bg-card text-foreground shadow-soft font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="p-4 space-y-4 min-w-0">
                {/* Hydration Section inside Today's Journal */}
                {showWater && (
                  <div className="rounded-xl border border-border bg-secondary/25 p-3.5 space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Droplets className="w-4 h-4 text-blue-600 shrink-0" />
                        <span className="text-xs font-semibold text-foreground">
                          Water Intake · {dailyTotals.waterMl} / {waterGoalMl} ml
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAddWater(250, 'Glass of Water (250ml)')}
                          className="px-2 py-1 text-[11px] font-mono tabular-nums font-medium rounded bg-card border border-border hover:border-blue-600 text-foreground transition-colors"
                        >
                          +250ml
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddWater(500, 'Hydration Bottle (500ml)')}
                          className="px-2 py-1 text-[11px] font-mono tabular-nums font-medium rounded bg-card border border-border hover:border-blue-600 text-foreground transition-colors"
                        >
                          +500ml
                        </button>
                      </div>
                    </div>

                    {todaysWater.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No water logged yet today. Tap +250ml or +500ml to track your hydration.
                      </p>
                    ) : (
                      <div className="divide-y divide-border/70">
                        {todaysWater.map((w) => (
                          <div
                            key={w.id}
                            className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs min-w-0"
                          >
                            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="font-medium text-foreground break-words">{w.label}</span>
                              <span className="text-muted-foreground font-mono tabular-nums text-[11px]">
                                · {format(new Date(w.created_at), 'h:mm a')}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-mono tabular-nums font-semibold text-blue-600">
                                +{w.amount_ml} ml
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteWater(w.id)}
                                title={`Remove ${w.label}`}
                                aria-label={`Remove ${w.label}`}
                                className="p-1 text-muted-foreground hover:text-destructive transition-colors rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Meals Section inside Today's Journal */}
                {showMeals && (
                  <>
                    {filteredMeals.length === 0 ? (
                      <div className="py-8 text-center space-y-2.5 border border-dashed border-border rounded-xl">
                        <Utensils className="w-7 h-7 text-muted-foreground mx-auto stroke-[1.5]" />
                        <div className="space-y-1 px-4">
                          <p className="text-sm font-medium text-foreground">
                            {journalFilter === 'all' || journalFilter === 'meals'
                              ? 'No meals logged today'
                              : `No ${journalFilter} entries logged today`}
                          </p>
                          <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                            Scan a meal photo, scan a barcode, or use quick macro entry.
                          </p>
                        </div>
                        <div className="flex items-center justify-center gap-2">
                          <Button
                            size="sm"
                            onClick={() => navigate('/analyze?mode=scanner')}
                            className="bg-primary hover:bg-primary/90 text-primary-foreground"
                          >
                            Scan Plate
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate('/analyze?mode=barcode')}
                          >
                            Scan Barcode
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="divide-y divide-border">
                        {filteredMeals.map((meal) => {
                          const items = meal.analyzer_json?.food || [];
                          const flags = meal.analyzer_json?.flags || [];
                          const suggestions = meal.analyzer_json?.suggestions || [];

                          return (
                            <div key={meal.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5 min-w-0">
                              {/* Row 1: Meal Slot, Timestamp & Confidence on Left, Total Calories & Delete on Right */}
                              <div className="flex items-center justify-between gap-2 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                  <span className="capitalize text-sm font-semibold text-foreground">
                                    {meal.meal_slot}
                                  </span>
                                  <span className="text-muted-foreground" aria-hidden="true">·</span>
                                  <span className="text-xs font-mono tabular-nums text-muted-foreground">
                                    {format(new Date(meal.created_at), 'h:mm a')}
                                  </span>
                                  {typeof meal.confidence === 'number' && (
                                    <>
                                      <span className="text-muted-foreground" aria-hidden="true">·</span>
                                      <span className="text-[11px] font-mono tabular-nums text-primary inline-flex items-center gap-0.5">
                                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                                        {Math.round(meal.confidence * 100)}%
                                      </span>
                                    </>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                                    {meal.total_calories} kcal
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMeal(meal.id)}
                                    title={`Remove ${meal.meal_slot} meal`}
                                    aria-label={`Remove ${meal.meal_slot} meal`}
                                    className="p-1 text-muted-foreground hover:text-destructive transition-colors rounded-lg hover:bg-secondary flex items-center justify-center"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {/* Row 2: Full-width Macro Bar + Flags */}
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-muted-foreground bg-secondary/40 px-3 py-1.5 rounded-lg border border-border/60 min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                  <span>
                                    P <strong className="text-foreground">{meal.total_protein}g</strong>
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    C <strong className="text-foreground">{meal.total_carbs}g</strong>
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    F <strong className="text-foreground">{meal.total_fat}g</strong>
                                  </span>
                                </div>

                                {flags.length > 0 && (
                                  <span className="text-[11px] font-sans font-medium text-primary capitalize break-words">
                                    {flags.map((f) => f.replace(/_/g, ' ')).join(' · ')}
                                  </span>
                                )}
                              </div>

                              {/* Row 3: Clean Structured Item List */}
                              {items.length > 0 && (
                                <div className="space-y-1.5 pt-0.5 min-w-0">
                                  {items.map((item, idx) => (
                                    <div
                                      key={idx}
                                      className="flex items-baseline justify-between gap-3 text-xs min-w-0"
                                    >
                                      <div className="min-w-0 flex-1 break-words">
                                        <span className="font-medium text-foreground">
                                          {item.name}
                                        </span>
                                        {item.quantity && (
                                          <span className="text-muted-foreground font-mono tabular-nums ml-1">
                                            ({item.quantity})
                                          </span>
                                        )}
                                      </div>
                                      <div className="font-mono tabular-nums text-muted-foreground shrink-0 text-right">
                                        <span className="text-foreground font-medium">{item.calories} kcal</span>
                                        <span aria-hidden="true"> · </span>
                                        <span>{item.protein}g P</span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Optional Notes & Optimization Tip */}
                              {(meal.notes || suggestions.length > 0) && (
                                <div className="pt-1 space-y-1 text-[11px] text-muted-foreground min-w-0 break-words">
                                  {meal.notes && (
                                    <p className="italic text-foreground/80">Note: {meal.notes}</p>
                                  )}
                                  {suggestions[0] && (
                                    <p className="flex items-start gap-1.5 text-primary">
                                      <Sparkles className="w-3 h-3 shrink-0 mt-0.5" />
                                      <span>Swap tip: {suggestions[0].replacement}</span>
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      <MobileNav />
    </div>
  );
}
