import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DesktopHeader, MobileTopBar, MobileNav } from '@/components/MobileNav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { supabase, resolveCurrentUserId } from '@/integrations/supabase/client';
import { getCalorieTargetWindow } from '@/lib/nutritionRules';
import { notifyWaterLogUpdated } from '@/lib/hydrationReminders';
import { useToast } from '@/hooks/use-toast';
import {
  Award,
  Lock,
  CheckCircle2,
  Flame,
  Droplets,
  Target,
  Plus,
  Sparkles,
} from 'lucide-react';
import { format, subDays, startOfDay, endOfDay } from 'date-fns';

type BadgeRule = {
  type?: string;
  count?: number;
  days?: number;
  macro?: string;
  flag?: string;
  target_ml?: number;
  amount_ml?: number;
};

type Badge = {
  id: string;
  name: string;
  description: string;
  icon: string | null;
  points: number;
  rule_json?: BadgeRule;
};

type UserBadge = {
  badge_id: string;
  unlocked_at: string;
};

type PointEntry = {
  id: string;
  points: number;
  reason: string;
  created_at: string;
};

type DayStreakItem = {
  dateLabel: string;
  dayShort: string;
  isToday: boolean;
  calories: number;
  calorieHit: boolean;
  waterMl: number;
  waterHit: boolean;
};

type BadgeFilter = 'all' | 'unlocked' | 'locked';

export default function Badges() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [allBadges, setAllBadges] = useState<Badge[]>([]);
  const [userBadges, setUserBadges] = useState<UserBadge[]>([]);
  const [pointsHistory, setPointsHistory] = useState<PointEntry[]>([]);
  const [totalPoints, setTotalPoints] = useState<number>(0);
  const [targetCalories, setTargetCalories] = useState<number>(2250);
  const [minCalTarget, setMinCalTarget] = useState<number>(1800);
  const [maxCalTarget, setMaxCalTarget] = useState<number>(2550);
  const [waterGoalMl, setWaterGoalMl] = useState<number>(2500);
  const [sevenDayBreakdown, setSevenDayBreakdown] = useState<DayStreakItem[]>([]);
  const [mealCountTotal, setMealCountTotal] = useState<number>(0);
  const [currentStreakDays, setCurrentStreakDays] = useState<number>(0);
  const [todayMacros, setTodayMacros] = useState({ protein: 0, carbs: 0, fat: 0 });
  const [targetMacros, setTargetMacros] = useState({ protein: 150, carbs: 235, fat: 72 });
  const [filter, setFilter] = useState<BadgeFilter>('all');
  const [loading, setLoading] = useState(true);
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);

  useEffect(() => {
    loadBadgesAndStreaks();
  }, []);

  const loadBadgesAndStreaks = async () => {
    try {
      const userId = await resolveCurrentUserId();
      if (!userId) {
        navigate('/auth');
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const { data: checkRes } = await supabase.functions.invoke('check-badges', {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });
        if (checkRes?.newlyUnlocked?.length > 0) {
          const unlocked = checkRes.newlyUnlocked[0];
          toast({
            title: `Milestone Unlocked: ${unlocked.name}`,
            description: `+${unlocked.points} pts credited to your ledger!`,
          });
        }
      }

      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      const { data: planData } = await supabase
        .from('meal_plans')
        .select('tolerance_percent')
        .eq('user_id', userId)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();

      const tCal = Math.max(Number(profileData?.target_calories) || 2250, 1200);
      const wGoal = Math.max(Number(profileData?.water_goal_ml) || 2500, 1000);
      const calWindow = getCalorieTargetWindow(tCal, Number(planData?.tolerance_percent) || 7);
      const minCal = calWindow.min;
      const maxCal = calWindow.max;

      setTargetCalories(tCal);
      setMinCalTarget(minCal);
      setMaxCalTarget(maxCal);
      setWaterGoalMl(wGoal);
      setTotalPoints(Number(profileData?.total_points) || 0);
      setCurrentStreakDays(Number(profileData?.current_streak_days) || 0);
      setTargetMacros({
        protein: Math.max(Number(profileData?.protein_g) || 150, 1),
        carbs: Math.max(Number(profileData?.carbs_g) || 235, 1),
        fat: Math.max(Number(profileData?.fat_g) || 72, 1),
      });

      const { data: badges, error: badgesError } = await supabase
        .from('badges')
        .select('*')
        .order('points', { ascending: true });

      if (badgesError) throw badgesError;
      setAllBadges((badges || []) as Badge[]);

      const { data: userBadgesData, error: userBadgesError } = await supabase
        .from('user_badges')
        .select('badge_id, unlocked_at')
        .eq('user_id', userId);

      if (userBadgesError) throw userBadgesError;
      setUserBadges(userBadgesData || []);

      const { data: historyData } = await supabase
        .from('points_history')
        .select('id, points, reason, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(12);

      setPointsHistory((historyData || []) as PointEntry[]);

      // Load 7-day meals & water logs to compute consecutive 7-day target streaks
      const now = new Date();
      const sevenDaysStartIso = startOfDay(subDays(now, 6)).toISOString();

      const { data: allMeals } = await supabase
        .from('meal_entries')
        .select('id, created_at, total_calories, total_protein, total_carbs, total_fat')
        .eq('user_id', userId);

      setMealCountTotal((allMeals || []).length);

      const todayStartMs = startOfDay(now).getTime();
      const todayEndMs = endOfDay(now).getTime();
      const todaysMealsList = (allMeals || []).filter((m: any) => {
        const t = new Date(m.created_at).getTime();
        return t >= todayStartMs && t <= todayEndMs;
      });
      setTodayMacros({
        protein: todaysMealsList.reduce((s: number, m: any) => s + (Number(m.total_protein) || 0), 0),
        carbs: todaysMealsList.reduce((s: number, m: any) => s + (Number(m.total_carbs) || 0), 0),
        fat: todaysMealsList.reduce((s: number, m: any) => s + (Number(m.total_fat) || 0), 0),
      });

      const { data: recentWater } = await supabase
        .from('water_logs')
        .select('id, created_at, amount_ml')
        .eq('user_id', userId)
        .gte('created_at', sevenDaysStartIso);

      const mealsList = allMeals || [];
      const waterList = recentWater || [];

      const days: DayStreakItem[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = subDays(now, i);
        const startMs = startOfDay(d).getTime();
        const endMs = endOfDay(d).getTime();

        const dayCal = mealsList
          .filter((m: any) => {
            const t = new Date(m.created_at).getTime();
            return t >= startMs && t <= endMs;
          })
          .reduce((sum: number, m: any) => sum + (Number(m.total_calories) || 0), 0);

        const dayWater = waterList
          .filter((w: any) => {
            const t = new Date(w.created_at).getTime();
            return t >= startMs && t <= endMs;
          })
          .reduce((sum: number, w: any) => sum + (Number(w.amount_ml) || 0), 0);

        days.push({
          dateLabel: format(d, 'MMM d'),
          dayShort: i === 0 ? 'Today' : format(d, 'EEE'),
          isToday: i === 0,
          calories: dayCal,
          calorieHit: dayCal >= minCal && dayCal <= maxCal,
          waterMl: dayWater,
          waterHit: dayWater >= wGoal,
        });
      }

      setSevenDayBreakdown(days);
    } catch (error) {
      console.error('Error loading badges:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteTodayHydration = async () => {
    const todayEntry = sevenDayBreakdown.find((d) => d.isToday);
    const remainingMl = Math.max(waterGoalMl - (todayEntry?.waterMl || 0), 250);
    setSubmittingAction('water');
    try {
      const userId = await resolveCurrentUserId();
      if (!userId) {
        navigate('/auth');
        return;
      }

      const { error } = await supabase.from('water_logs').insert({
        user_id: userId,
        amount_ml: remainingMl,
        label: `Hydration Goal Completion (+${remainingMl}ml)`,
        created_at: new Date().toISOString(),
      });

      if (error) throw error;

      toast({
        title: `Logged +${remainingMl} ml water`,
        description: 'Daily hydration target reached! Checking 7-day streak milestone...',
      });

      notifyWaterLogUpdated();
      await loadBadgesAndStreaks();
    } catch (error: any) {
      toast({
        title: 'Could not log water',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleCompleteTodayCalorieTarget = async () => {
    const todayEntry = sevenDayBreakdown.find((d) => d.isToday);
    const currentCal = todayEntry?.calories || 0;
    const neededCal = Math.max(targetCalories - currentCal, 450);

    setSubmittingAction('calories');
    try {
      const userId = await resolveCurrentUserId();
      if (!userId) {
        navigate('/auth');
        return;
      }

      const protein = Math.round((neededCal * 0.3) / 4);
      const carbs = Math.round((neededCal * 0.4) / 4);
      const fat = Math.round((neededCal * 0.3) / 9);

      const { error } = await supabase.from('meal_entries').insert({
        user_id: userId,
        meal_slot: 'dinner',
        total_calories: neededCal,
        total_protein: protein,
        total_carbs: carbs,
        total_fat: fat,
        confidence: 0.96,
        notes: 'Balanced dinner to complete daily calorie target.',
        analyzer_json: {
          food: [
            {
              name: 'Herb-Roasted Chicken Breast, Sweet Potato Mash & Avocado Salad',
              quantity: '420g plate',
              calories: neededCal,
              protein,
              carbs,
              fat,
            },
          ],
          flags: ['target_aligned', 'high_protein'],
          suggestions: [],
        },
        created_at: new Date().toISOString(),
      });

      if (error) throw error;

      toast({
        title: `Logged Dinner (+${neededCal} kcal)`,
        description: 'Daily calorie target achieved! Checking 7-day streak milestone...',
      });

      await loadBadgesAndStreaks();
    } catch (error: any) {
      toast({
        title: 'Could not log meal',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setSubmittingAction(null);
    }
  };

  const getUnlockDate = (badgeId: string) => {
    const found = userBadges.find((ub) => ub.badge_id === badgeId);
    return found ? found.unlocked_at : null;
  };

  const calorieHitCount = sevenDayBreakdown.filter((d) => d.calorieHit).length;
  const waterHitCount = sevenDayBreakdown.filter((d) => d.waterHit).length;
  const todayItem = sevenDayBreakdown.find((d) => d.isToday);

  const getBadgeProgress = (badge: Badge, unlocked: boolean) => {
    if (unlocked) {
      return { percent: 100, label: 'Completed (100%)' };
    }
    const rule = badge.rule_json || {};
    switch (rule.type) {
      case 'calorie_target_streak': {
        const target = rule.days || 7;
        const pct = Math.min(Math.round((calorieHitCount / target) * 100), 100);
        return { percent: pct, label: `${calorieHitCount} / ${target} consecutive days` };
      }
      case 'water_target_streak': {
        const target = rule.days || 7;
        const pct = Math.min(Math.round((waterHitCount / target) * 100), 100);
        return { percent: pct, label: `${waterHitCount} / ${target} consecutive days` };
      }
      case 'meal_count': {
        const target = rule.count || 10;
        const current = Math.min(mealCountTotal, target);
        const pct = Math.min(Math.round((current / target) * 100), 100);
        return { percent: pct, label: `${current} / ${target} meals logged` };
      }
      case 'streak': {
        const target = rule.days || 7;
        const current = Math.min(currentStreakDays, target);
        const pct = Math.min(Math.round((current / target) * 100), 100);
        return { percent: pct, label: `${current} / ${target} day streak` };
      }
      case 'daily_water': {
        const target = rule.target_ml || rule.amount_ml || waterGoalMl;
        const current = Math.min(todayItem?.waterMl || 0, target);
        const pct = Math.min(Math.round((current / target) * 100), 100);
        return { percent: pct, label: `${current} / ${target} ml today` };
      }
      case 'daily_macro': {
        const macroKey = rule.macro === 'carbs' ? 'carbs' : rule.macro === 'fat' ? 'fat' : 'protein';
        const target = targetMacros[macroKey];
        const current = Math.min(todayMacros[macroKey], target);
        const pct = Math.min(Math.round((current / target) * 100), 100);
        return { percent: pct, label: `${todayMacros[macroKey]}g / ${target}g ${macroKey} today` };
      }
      case 'daily_flag': {
        const hasTodayCal = (todayItem?.calories || 0) > 0;
        return {
          percent: hasTodayCal ? 50 : 0,
          label: hasTodayCal ? 'Log meals within low-sugar target' : 'Log a meal today to begin',
        };
      }
      case 'consistency':
      case 'perfect_week': {
        const target = rule.days || 7;
        const pct = Math.min(Math.round((calorieHitCount / target) * 100), 100);
        return { percent: pct, label: `${calorieHitCount} / ${target} days on target` };
      }
      default:
        return { percent: 0, label: 'Not started' };
    }
  };

  const filteredBadges = allBadges.filter((b) => {
    const unlocked = Boolean(getUnlockDate(b.id));
    if (filter === 'unlocked') return unlocked;
    if (filter === 'locked') return !unlocked;
    return true;
  });

  if (loading) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background">
        <DesktopHeader />
        <MobileTopBar title="Milestones" />
        <div className="max-w-6xl w-full mx-auto px-4 md:px-8 py-8 space-y-6">
          <div className="h-8 w-48 bg-muted animate-pulse rounded-md" />
          <div className="grid md:grid-cols-2 gap-4">
            <div className="h-44 bg-card border border-border rounded-xl animate-pulse" />
            <div className="h-44 bg-card border border-border rounded-xl animate-pulse" />
          </div>
        </div>
        <MobileNav />
      </div>
    );
  }

  const calorieStreakBadge = allBadges.find(
    (b) => b.rule_json?.type === 'calorie_target_streak'
  );
  const waterStreakBadge = allBadges.find(
    (b) => b.rule_json?.type === 'water_target_streak'
  );
  const calorieBadgeUnlocked = Boolean(
    calorieStreakBadge && getUnlockDate(calorieStreakBadge.id)
  );
  const waterBadgeUnlocked = Boolean(
    waterStreakBadge && getUnlockDate(waterStreakBadge.id)
  );

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background pb-20 md:pb-12">
      <DesktopHeader />
      <MobileTopBar
        title="Consistency Milestones"
        subtitle={`${userBadges.length} of ${allBadges.length} achieved · ${totalPoints} pts`}
      />

      <main className="max-w-6xl w-full mx-auto px-4 md:px-8 pt-4 md:pt-6 space-y-5 overflow-x-hidden">
        {/* Header & Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-border pb-4 min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">
              Habit & Adherence Recognition · {totalPoints} Total Points
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
              Milestones & 7-Day Streak Challenges
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-secondary rounded-lg self-start sm:self-auto">
            {(['all', 'unlocked', 'locked'] as BadgeFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  filter === f
                    ? 'bg-card text-foreground shadow-soft font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {f === 'all' && `All (${allBadges.length})`}
                {f === 'unlocked' && `Achieved (${userBadges.length})`}
                {f === 'locked' && `In Progress (${allBadges.length - userBadges.length})`}
              </button>
            ))}
          </div>
        </div>

        {/* 7-Day Consecutive Calorie & Hydration Target Challenge Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full min-w-0">
          {/* Card 1: 7-Day Calorie Target Streak */}
          <Card
            className={`border shadow-soft min-w-0 overflow-hidden ${
              calorieBadgeUnlocked ? 'border-primary/50 bg-card' : 'border-border bg-card'
            }`}
          >
            <CardHeader className="py-3.5 px-4 border-b border-border">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Flame className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <CardTitle className="text-sm font-semibold truncate">
                      7-Day Calorie Target Streak
                    </CardTitle>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Hit {minCalTarget}–{maxCalTarget} kcal for 7 consecutive days
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary shrink-0">
                  +150 pts
                </span>
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-3.5 min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">
                  Streak Progress:{' '}
                  <strong className="font-mono tabular-nums text-primary">
                    {calorieHitCount} / 7 days
                  </strong>
                </span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  Today: <strong className="text-foreground">{todayItem?.calories || 0}</strong> / {targetCalories} kcal
                </span>
              </div>

              <Progress value={(calorieHitCount / 7) * 100} className="h-2" />

              {/* 7-Day Day-by-Day Visual Tracker */}
              <div className="grid grid-cols-7 gap-1.5 pt-0.5">
                {sevenDayBreakdown.map((day, idx) => (
                  <div
                    key={idx}
                    className={`p-1.5 rounded-lg border text-center transition-colors min-w-0 ${
                      day.calorieHit
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : day.isToday
                        ? 'border-amber-500/50 bg-amber-500/10 text-foreground'
                        : 'border-border bg-secondary/40 text-muted-foreground'
                    }`}
                  >
                    <p className="text-[10px] font-medium truncate">{day.dayShort}</p>
                    <div className="my-1 flex justify-center">
                      {day.calorieHit ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                      ) : (
                        <Target className="w-3.5 h-3.5 opacity-60" />
                      )}
                    </div>
                    <p className="text-[10px] font-mono tabular-nums truncate">
                      {day.calories}
                    </p>
                  </div>
                ))}
              </div>

              {/* Action / Status Footer */}
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                {calorieBadgeUnlocked ? (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>7-Day Calorie Target Badge Unlocked (+150 pts)</span>
                  </div>
                ) : (
                  <>
                    <span className="text-xs text-muted-foreground">
                      {todayItem?.calorieHit
                        ? 'Today’s calorie target reached!'
                        : `Need +${Math.max(minCalTarget - (todayItem?.calories || 0), 0)} kcal today for Day 7`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate('/analyze')}
                        className="h-8 text-xs px-2.5"
                      >
                        Scan Meal
                      </Button>
                      {!todayItem?.calorieHit && (
                        <Button
                          size="sm"
                          disabled={submittingAction === 'calories'}
                          onClick={handleCompleteTodayCalorieTarget}
                          className="h-8 text-xs px-2.5 bg-primary hover:bg-primary/90 text-primary-foreground"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1 shrink-0" />
                          {submittingAction === 'calories'
                            ? 'Logging...'
                            : 'Complete Day 7 Dinner'}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Card 2: 7-Day Hydration Streak */}
          <Card
            className={`border shadow-soft min-w-0 overflow-hidden ${
              waterBadgeUnlocked ? 'border-blue-600/50 bg-card' : 'border-border bg-card'
            }`}
          >
            <CardHeader className="py-3.5 px-4 border-b border-border">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-blue-600/10 text-blue-600 flex items-center justify-center shrink-0">
                    <Droplets className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <CardTitle className="text-sm font-semibold truncate">
                      7-Day Hydration Streak
                    </CardTitle>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Reach {waterGoalMl} ml daily water intake for 7 consecutive days
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-blue-600/10 text-blue-600 shrink-0">
                  +150 pts
                </span>
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-3.5 min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">
                  Streak Progress:{' '}
                  <strong className="font-mono tabular-nums text-blue-600">
                    {waterHitCount} / 7 days
                  </strong>
                </span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  Today: <strong className="text-foreground">{todayItem?.waterMl || 0}</strong> / {waterGoalMl} ml
                </span>
              </div>

              <div className="h-2 bg-secondary rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200 rounded-full"
                  style={{ width: `${Math.min((waterHitCount / 7) * 100, 100)}%` }}
                />
              </div>

              {/* 7-Day Day-by-Day Visual Tracker */}
              <div className="grid grid-cols-7 gap-1.5 pt-0.5">
                {sevenDayBreakdown.map((day, idx) => (
                  <div
                    key={idx}
                    className={`p-1.5 rounded-lg border text-center transition-colors min-w-0 ${
                      day.waterHit
                        ? 'border-blue-600/40 bg-blue-600/10 text-blue-600'
                        : day.isToday
                        ? 'border-amber-500/50 bg-amber-500/10 text-foreground'
                        : 'border-border bg-secondary/40 text-muted-foreground'
                    }`}
                  >
                    <p className="text-[10px] font-medium truncate">{day.dayShort}</p>
                    <div className="my-1 flex justify-center">
                      {day.waterHit ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                      ) : (
                        <Droplets className="w-3.5 h-3.5 opacity-60" />
                      )}
                    </div>
                    <p className="text-[10px] font-mono tabular-nums truncate">
                      {(day.waterMl / 1000).toFixed(1)}L
                    </p>
                  </div>
                ))}
              </div>

              {/* Action / Status Footer */}
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                {waterBadgeUnlocked ? (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>7-Day Hydration Streak Badge Unlocked (+150 pts)</span>
                  </div>
                ) : (
                  <>
                    <span className="text-xs text-muted-foreground">
                      {todayItem?.waterHit
                        ? 'Today’s water goal reached!'
                        : `${Math.max(waterGoalMl - (todayItem?.waterMl || 0), 0)} ml remaining today for Day 7`}
                    </span>
                    {!todayItem?.waterHit && (
                      <Button
                        size="sm"
                        disabled={submittingAction === 'water'}
                        onClick={handleCompleteTodayHydration}
                        className="h-8 text-xs px-2.5 bg-blue-600 hover:bg-blue-700 text-white"
                      >
                        <Droplets className="w-3.5 h-3.5 mr-1 shrink-0" />
                        {submittingAction === 'water'
                          ? 'Logging...'
                          : `+${Math.max(waterGoalMl - (todayItem?.waterMl || 0), 250)} ml (Complete Day 7)`}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* All Milestones Grid & Points Activity Ledger */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start w-full min-w-0">
          {/* Milestones Grid */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0 w-full">
            {filteredBadges.map((badge) => {
              const unlockedAt = getUnlockDate(badge.id);
              const unlocked = Boolean(unlockedAt);
              const progressInfo = getBadgeProgress(badge, unlocked);

              return (
                <Card
                  key={badge.id}
                  className={`border transition-colors min-w-0 overflow-hidden ${
                    unlocked
                      ? 'border-primary/35 bg-card shadow-soft'
                      : 'border-border bg-card/75'
                  }`}
                >
                  <CardContent className="p-4 sm:p-5 flex items-start gap-3.5">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        unlocked
                          ? 'bg-primary/10 text-primary'
                          : 'bg-secondary text-muted-foreground'
                      }`}
                    >
                      {unlocked ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <Lock className="w-4 h-4" />
                      )}
                    </div>

                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-semibold text-sm text-foreground truncate">
                          {badge.name}
                        </h3>
                        <span className="text-xs font-mono tabular-nums font-semibold text-primary whitespace-nowrap shrink-0">
                          +{badge.points} pts
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {badge.description}
                      </p>

                      {/* Progress Bar inside Badge Card */}
                      <div className="pt-1 space-y-1">
                        <Progress value={progressInfo.percent} className="h-1.5" />
                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground font-mono tabular-nums">
                          <span className="truncate">
                            {unlocked && unlockedAt
                              ? `Unlocked · ${format(new Date(unlockedAt), 'MMM d, yyyy')}`
                              : progressInfo.label}
                          </span>
                          <span className="shrink-0">{progressInfo.percent}%</span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Points Activity Ledger */}
          <div className="lg:col-span-4 min-w-0 w-full">
            <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-base font-semibold flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 truncate">
                    <Award className="w-4 h-4 text-primary shrink-0" />
                    <span className="truncate">Recent Points Ledger</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-primary font-semibold shrink-0">
                    {totalPoints} pts
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-3">
                {pointsHistory.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">
                    Log meals and complete milestones to earn points.
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {pointsHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs min-w-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-foreground truncate">{entry.reason}</p>
                          <p className="text-muted-foreground font-mono tabular-nums text-[11px]">
                            {format(new Date(entry.created_at), 'MMM d, h:mm a')}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-primary whitespace-nowrap shrink-0">
                          +{entry.points} pts
                        </span>
                      </div>
                    ))}
                  </div>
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
