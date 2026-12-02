import { useEffect, useState } from 'react';
import { DesktopHeader, MobileNav, MobileTopBar } from '@/components/MobileNav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase, resolveCurrentUserId } from '@/integrations/supabase/client';
import { getCalorieTargetWindow } from '@/lib/nutritionRules';
import { notifyWaterLogUpdated } from '@/lib/hydrationReminders';
import { format, subDays, startOfDay } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Droplets, Flame, Utensils, ShieldCheck, Plus } from 'lucide-react';

type DailyData = {
  date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  mealCount: number;
  waterMl: number;
  waterCount: number;
};

type SlotTotals = {
  breakfast: { calories: number; count: number };
  lunch: { calories: number; count: number };
  dinner: { calories: number; count: number };
  snack: { calories: number; count: number };
};

type LogViewMode = 'energy' | 'hydration';

export default function Progress() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [logMode, setLogMode] = useState<LogViewMode>('energy');
  const [weeklyData, setWeeklyData] = useState<DailyData[]>([]);
  const [targetCalories, setTargetCalories] = useState<number>(2250);
  const [targetMacros, setTargetMacros] = useState({ protein: 150, carbs: 235, fat: 72 });
  const [waterGoalMl, setWaterGoalMl] = useState<number>(2500);
  const [tolerancePercent, setTolerancePercent] = useState<number>(7);
  const [slotTotals, setSlotTotals] = useState<SlotTotals>({
    breakfast: { calories: 0, count: 0 },
    lunch: { calories: 0, count: 0 },
    dinner: { calories: 0, count: 0 },
    snack: { calories: 0, count: 0 },
  });
  const [qualityStats, setQualityStats] = useState({
    avgConfidence: 94,
    highProteinCount: 0,
    lowSugarCount: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadWeeklyData();
  }, []);

  const loadWeeklyData = async () => {
    try {
      const userId = await resolveCurrentUserId();
      if (!userId) {
        navigate('/auth');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (profile) {
        setTargetCalories(profile.target_calories || 2250);
        setTargetMacros({
          protein: profile.protein_g || 150,
          carbs: profile.carbs_g || 235,
          fat: profile.fat_g || 72,
        });
        if (profile.water_goal_ml) {
          setWaterGoalMl(profile.water_goal_ml);
        }
      }

      const { data: planData } = await supabase
        .from('meal_plans')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();

      if (planData?.tolerance_percent) {
        setTolerancePercent(planData.tolerance_percent);
      }

      const startDate = startOfDay(subDays(new Date(), 6));
      const startIso = startDate.toISOString();

      const { data, error } = await supabase
        .from('meal_entries')
        .select('created_at, meal_slot, total_calories, total_protein, total_carbs, total_fat, confidence, analyzer_json')
        .eq('user_id', userId)
        .gte('created_at', startIso);

      if (error) throw error;

      const { data: waterData, error: waterError } = await supabase
        .from('water_logs')
        .select('*')
        .eq('user_id', userId)
        .gte('created_at', startIso);

      if (waterError) {
        console.warn('Error loading water_logs:', waterError.message);
      }

      const grouped: { [key: string]: DailyData } = {};

      for (let i = 0; i < 7; i++) {
        const date = format(subDays(new Date(), 6 - i), 'yyyy-MM-dd');
        grouped[date] = {
          date,
          calories: 0,
          protein: 0,
          carbs: 0,
          fat: 0,
          mealCount: 0,
          waterMl: 0,
          waterCount: 0,
        };
      }

      const nextSlots: SlotTotals = {
        breakfast: { calories: 0, count: 0 },
        lunch: { calories: 0, count: 0 },
        dinner: { calories: 0, count: 0 },
        snack: { calories: 0, count: 0 },
      };

      let confSum = 0;
      let confCount = 0;
      let highProt = 0;
      let lowSug = 0;

      data?.forEach((entry: any) => {
        const date = format(new Date(entry.created_at), 'yyyy-MM-dd');
        if (grouped[date]) {
          grouped[date].calories += entry.total_calories || 0;
          grouped[date].protein += entry.total_protein || 0;
          grouped[date].carbs += entry.total_carbs || 0;
          grouped[date].fat += entry.total_fat || 0;
          grouped[date].mealCount += 1;
        }

        const slot = (entry.meal_slot || 'lunch') as keyof SlotTotals;
        if (nextSlots[slot]) {
          nextSlots[slot].calories += entry.total_calories || 0;
          nextSlots[slot].count += 1;
        }

        if (typeof entry.confidence === 'number') {
          confSum += entry.confidence;
          confCount += 1;
        }

        const flags: string[] = Array.isArray(entry.analyzer_json?.flags)
          ? entry.analyzer_json.flags
          : [];
        if (flags.includes('high_protein') || (entry.total_protein || 0) >= 35) {
          highProt += 1;
        }
        if (flags.includes('low_sugar')) {
          lowSug += 1;
        }
      });

      (waterData || []).forEach((w: any) => {
        const date = format(new Date(w.created_at), 'yyyy-MM-dd');
        if (grouped[date]) {
          grouped[date].waterMl += w.amount_ml || 0;
          grouped[date].waterCount += 1;
        }
      });

      setWeeklyData(Object.values(grouped));
      setSlotTotals(nextSlots);
      setQualityStats({
        avgConfidence: confCount > 0 ? Math.round((confSum / confCount) * 100) : 94,
        highProteinCount: highProt,
        lowSugarCount: lowSug,
      });
    } catch (error) {
      console.error('Error loading weekly data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickWater = async (amountMl: number) => {
    try {
      const userId = await resolveCurrentUserId();
      if (!userId) {
        navigate('/auth');
        return;
      }

      const { error } = await supabase.from('water_logs').insert({
        user_id: userId,
        amount_ml: amountMl,
        label: `Hydration Log (+${amountMl}ml)`,
        created_at: new Date().toISOString(),
      });

      if (error) throw error;

      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        await supabase.functions.invoke('check-badges', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
      }

      toast({
        title: `Logged +${amountMl} ml water`,
        description: '7-day hydration log updated.',
      });

      notifyWaterLogUpdated();
      await loadWeeklyData();
    } catch (error: any) {
      toast({
        title: 'Error logging water',
        description: error.message,
        variant: 'destructive',
      });
    }
  };

  const maxCalories = Math.max(...weeklyData.map((d) => d.calories), targetCalories, 1);
  const maxWater = Math.max(...weeklyData.map((d) => d.waterMl), waterGoalMl, 1);

  const activeDays = weeklyData.filter((d) => d.mealCount > 0);
  const activeCount = Math.max(activeDays.length, 1);
  const totalWeekCalories = weeklyData.reduce((sum, d) => sum + d.calories, 0);
  const avgDailyCalories =
    activeDays.length > 0 ? Math.round(totalWeekCalories / activeDays.length) : 0;
  const totalMealsWeek = weeklyData.reduce((sum, d) => sum + d.mealCount, 0);

  const totalWeekWater = weeklyData.reduce((sum, d) => sum + d.waterMl, 0);
  const avgDailyWater = Math.round(totalWeekWater / Math.max(weeklyData.length, 1));
  const hydrationGoalDays = weeklyData.filter((d) => d.waterMl >= waterGoalMl).length;

  const calWin = getCalorieTargetWindow(targetCalories, tolerancePercent);
  const minOptimalCal = calWin.min;
  const maxOptimalCal = calWin.max;
  const onTargetDays = activeDays.filter(
    (d) => d.calories >= minOptimalCal && d.calories <= maxOptimalCal
  ).length;

  const totalProtein = weeklyData.reduce((sum, d) => sum + d.protein, 0);
  const totalCarbs = weeklyData.reduce((sum, d) => sum + d.carbs, 0);
  const totalFat = weeklyData.reduce((sum, d) => sum + d.fat, 0);
  const totalGrams = totalProtein + totalCarbs + totalFat;

  const avgProtein = Math.round(totalProtein / activeCount);
  const avgCarbs = Math.round(totalCarbs / activeCount);
  const avgFat = Math.round(totalFat / activeCount);

  const proteinPercent = totalGrams > 0 ? (totalProtein / totalGrams) * 100 : 0;
  const carbsPercent = totalGrams > 0 ? (totalCarbs / totalGrams) * 100 : 0;
  const fatPercent = totalGrams > 0 ? (totalFat / totalGrams) * 100 : 0;

  if (loading) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background">
        <DesktopHeader />
        <MobileTopBar title="7-Day Analytics" />
        <div className="max-w-6xl w-full mx-auto px-4 md:px-8 py-6 space-y-6">
          <div className="h-8 w-56 bg-muted animate-pulse rounded-md" />
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 h-80 bg-card border border-border rounded-xl animate-pulse" />
            <div className="lg:col-span-5 h-80 bg-card border border-border rounded-xl animate-pulse" />
          </div>
        </div>
        <MobileNav />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background pb-20 md:pb-12">
      <DesktopHeader />
      <MobileTopBar
        title="7-Day Analytics"
        subtitle={`Target: ${targetCalories} kcal · ${waterGoalMl} ml`}
      />

      <main className="max-w-6xl w-full mx-auto px-4 md:px-8 pt-4 md:pt-6 space-y-5 overflow-x-hidden">
        {/* Header & Key 7-Day Metrics Strip */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-border pb-4 min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">
              Rolling 7-Day Nutrition & Hydration Window
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
              Energy, Macro & Water Adherence
            </h1>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-5 text-xs bg-card sm:bg-transparent p-3 sm:p-0 rounded-xl border border-border sm:border-0 min-w-0">
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block truncate">Avg Intake</span>
              <span className="font-mono tabular-nums font-bold text-foreground block truncate">
                {avgDailyCalories} / {targetCalories} kcal
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block truncate">
                Optimal (±{tolerancePercent}%)
              </span>
              <span className="font-mono tabular-nums font-bold text-primary block truncate">
                {onTargetDays} of {activeDays.length} days
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block truncate">Avg Hydration</span>
              <span className="font-mono tabular-nums font-bold text-blue-600 block truncate">
                {avgDailyWater} / {waterGoalMl} ml
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block truncate">Meals Logged</span>
              <span className="font-mono tabular-nums font-bold text-foreground block truncate">
                {totalMealsWeek} entries
              </span>
            </div>
          </div>
        </div>

        {/* Main 2-Column Analytics Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start w-full min-w-0">
          {/* Left Column (7 cols): Interchangeable 7-Day Energy Log / 7-Day Hydration Log */}
          <div className="lg:col-span-7 min-w-0 w-full">
            <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
              <CardHeader className="pb-3.5 space-y-3 border-b border-border">
                {/* Interactive Segmented Switcher Menu */}
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-secondary rounded-xl w-full">
                  <button
                    type="button"
                    onClick={() => setLogMode('energy')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all min-w-0 ${
                      logMode === 'energy'
                        ? 'bg-card text-foreground shadow-soft'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Flame className={`w-3.5 h-3.5 shrink-0 ${logMode === 'energy' ? 'text-primary' : ''}`} />
                    <span className="truncate">7-Day Energy Log</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLogMode('hydration')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all min-w-0 ${
                      logMode === 'hydration'
                        ? 'bg-card text-foreground shadow-soft'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Droplets className={`w-3.5 h-3.5 shrink-0 ${logMode === 'hydration' ? 'text-blue-600' : ''}`} />
                    <span className="truncate">7-Day Water Log</span>
                  </button>
                </div>

                {/* Contextual Header for Selected Mode */}
                {logMode === 'energy' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <CardTitle className="text-sm sm:text-base font-semibold">
                        Daily Caloric Intake vs. Target
                      </CardTitle>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Target: {targetCalories} kcal · Optimal ±{tolerancePercent}% window: {minOptimalCal}–{maxOptimalCal} kcal
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <CardTitle className="text-sm sm:text-base font-semibold">
                        Daily Water Intake vs. Hydration Goal
                      </CardTitle>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Goal: {waterGoalMl} ml ({Math.round(waterGoalMl / 250)} glasses) · {hydrationGoalDays}/7 days achieved
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleQuickWater(250)}
                      className="h-8 px-2.5 text-xs font-mono tabular-nums text-blue-600 border-blue-600/30 hover:bg-blue-600/10 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1 shrink-0" />
                      <span>+250 ml Today</span>
                    </Button>
                  </div>
                )}
              </CardHeader>

              <CardContent className="pt-3 min-w-0">
                {logMode === 'energy' ? (
                  <div className="divide-y divide-border">
                    {weeklyData.map((day) => {
                      const percentage = Math.min((day.calories / maxCalories) * 100, 100);
                      const isToday = format(new Date(), 'yyyy-MM-dd') === day.date;
                      const parsedDate = new Date(`${day.date}T12:00:00`);
                      const inZone =
                        day.calories >= minOptimalCal && day.calories <= maxOptimalCal;

                      return (
                        <div key={day.date} className="py-3 first:pt-1 last:pb-1 space-y-1.5 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                            <span
                              className={`font-medium truncate ${
                                isToday ? 'text-primary font-semibold' : 'text-foreground'
                              }`}
                            >
                              {format(parsedDate, 'EEE, MMM d')}
                              {isToday && ' · Today'}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] font-medium text-muted-foreground">
                                {day.calories === 0
                                  ? 'No log'
                                  : inZone
                                  ? `In ±${tolerancePercent}% zone`
                                  : day.calories < minOptimalCal
                                  ? 'Under'
                                  : 'Over'}
                              </span>
                              <span className="font-mono tabular-nums font-bold text-foreground">
                                {day.calories} kcal
                              </span>
                            </div>
                          </div>

                          <div className="h-2 bg-secondary rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary transition-all duration-200 rounded-full"
                              style={{ width: `${percentage}%` }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-muted-foreground">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span>P {day.protein}g</span>
                              <span aria-hidden="true">·</span>
                              <span>C {day.carbs}g</span>
                              <span aria-hidden="true">·</span>
                              <span>F {day.fat}g</span>
                            </div>
                            <span className="shrink-0">
                              {day.mealCount} {day.mealCount === 1 ? 'meal' : 'meals'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {weeklyData.map((day) => {
                      const waterPct = Math.min((day.waterMl / maxWater) * 100, 100);
                      const goalPct = Math.round((day.waterMl / waterGoalMl) * 100);
                      const isToday = format(new Date(), 'yyyy-MM-dd') === day.date;
                      const parsedDate = new Date(`${day.date}T12:00:00`);
                      const glasses = (day.waterMl / 250).toFixed(1).replace(/\.0$/, '');

                      return (
                        <div key={day.date} className="py-3 first:pt-1 last:pb-1 space-y-1.5 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                            <span
                              className={`font-medium truncate ${
                                isToday ? 'text-blue-600 font-semibold' : 'text-foreground'
                              }`}
                            >
                              {format(parsedDate, 'EEE, MMM d')}
                              {isToday && ' · Today'}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                                {glasses} gl ({goalPct}%)
                              </span>
                              <span className="font-mono tabular-nums font-bold text-foreground">
                                {day.waterMl} ml
                              </span>
                            </div>
                          </div>

                          <div className="h-2 bg-secondary rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600 transition-all duration-200 rounded-full"
                              style={{ width: `${waterPct}%` }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-muted-foreground">
                            <span>
                              {day.waterMl >= waterGoalMl
                                ? 'Daily hydration target reached'
                                : `${Math.max(waterGoalMl - day.waterMl, 0)} ml remaining`}
                            </span>
                            <span className="shrink-0">
                              {day.waterCount} {day.waterCount === 1 ? 'log' : 'logs'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column (5 cols): Macronutrient Adherence + Meal Slot Distribution */}
          <div className="lg:col-span-5 space-y-5 min-w-0 w-full">
            {/* Macro Ratio & Daily Average vs Target */}
            <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm sm:text-base font-semibold">
                  Macronutrient Adherence (7-Day)
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Daily average intake vs. target across {totalMealsWeek} logged meals
                </p>
              </CardHeader>
              <CardContent className="pt-4 space-y-4 min-w-0">
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs mb-1.5">
                    <span className="font-medium text-foreground">Protein</span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      <strong className="text-foreground">{avgProtein}g/d</strong> / {targetMacros.protein}g ({proteinPercent.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2 bg-secondary rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary"
                      style={{ width: `${Math.min((avgProtein / Math.max(targetMacros.protein, 1)) * 100, 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs mb-1.5">
                    <span className="font-medium text-foreground">Carbohydrates</span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      <strong className="text-foreground">{avgCarbs}g/d</strong> / {targetMacros.carbs}g ({carbsPercent.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2 bg-secondary rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-600"
                      style={{ width: `${Math.min((avgCarbs / Math.max(targetMacros.carbs, 1)) * 100, 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs mb-1.5">
                    <span className="font-medium text-foreground">Dietary Fat</span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      <strong className="text-foreground">{avgFat}g/d</strong> / {targetMacros.fat}g ({fatPercent.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2 bg-secondary rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600"
                      style={{ width: `${Math.min((avgFat / Math.max(targetMacros.fat, 1)) * 100, 100)}%` }}
                    />
                  </div>
                </div>

                {totalMealsWeek === 0 && (
                  <div className="pt-2">
                    <Button
                      onClick={() => navigate('/analyze')}
                      size="sm"
                      className="w-full bg-primary text-primary-foreground text-xs"
                    >
                      Log Your First Meal
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Meal Slot Energy Distribution & AI Quality Insights */}
            <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm sm:text-base font-semibold flex items-center gap-2 min-w-0">
                  <Utensils className="w-4 h-4 text-primary shrink-0" />
                  <span className="truncate">Meal Slot & Quality Insights</span>
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Caloric distribution across slots & AI vision accuracy
                </p>
              </CardHeader>
              <CardContent className="pt-4 space-y-4 min-w-0">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((slot) => {
                    const item = slotTotals[slot];
                    const avgSlotCal = item.count > 0 ? Math.round(item.calories / item.count) : 0;
                    const pctOfWeek =
                      totalWeekCalories > 0
                        ? Math.round((item.calories / totalWeekCalories) * 100)
                        : 0;
                    return (
                      <div
                        key={slot}
                        className="p-2.5 rounded-xl bg-secondary/40 border border-border space-y-0.5 min-w-0"
                      >
                        <p className="capitalize font-semibold text-foreground truncate">{slot}</p>
                        <p className="text-sm font-bold font-mono tabular-nums text-primary truncate">
                          {pctOfWeek}% kcal
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-muted-foreground truncate">
                          {item.count} logs · ~{avgSlotCal} kcal
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border text-xs">
                  <div className="p-2 rounded-lg bg-card border border-border min-w-0">
                    <span className="text-muted-foreground block text-[10px] truncate">AI Confidence</span>
                    <strong className="font-mono tabular-nums text-xs sm:text-sm text-foreground flex items-center gap-1 mt-0.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                      {qualityStats.avgConfidence}%
                    </strong>
                  </div>
                  <div className="p-2 rounded-lg bg-card border border-border min-w-0">
                    <span className="text-muted-foreground block text-[10px] truncate">High Protein</span>
                    <strong className="font-mono tabular-nums text-xs sm:text-sm text-foreground block mt-0.5 truncate">
                      {qualityStats.highProteinCount} meals
                    </strong>
                  </div>
                  <div className="p-2 rounded-lg bg-card border border-border min-w-0">
                    <span className="text-muted-foreground block text-[10px] truncate">Low Sugar</span>
                    <strong className="font-mono tabular-nums text-xs sm:text-sm text-foreground block mt-0.5 truncate">
                      {qualityStats.lowSugarCount} meals
                    </strong>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      <MobileNav />
    </div>
  );
}
