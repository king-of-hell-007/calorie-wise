import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DesktopHeader, MobileTopBar, MobileNav } from '@/components/MobileNav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase, saveActiveMealPlan, resolveCurrentUserId } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  DIETARY_PRESETS,
  DietaryPreferenceId,
  calculateMacrosForDiet,
  resolveDietaryPreset,
} from '@/lib/dietaryMacros';
import {
  User,
  LogOut,
  Target,
  TrendingUp,
  Settings,
  SlidersHorizontal,
  Scale,
  Droplets,
  CalendarCheck,
  UtensilsCrossed,
  CheckCircle2,
  Bell,
  Sun,
  Moon,
  Monitor,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import {
  syncThemePreferenceToBackend,
  type ThemePreference,
} from '@/lib/themePreference';
import {
  getHydrationReminderSettings,
  saveHydrationReminderSettings,
  triggerImmediateHydrationReminder,
  requestBrowserNotificationPermission,
  HydrationReminderSettings,
} from '@/lib/hydrationReminders';

type ProfileData = {
  id: string;
  email: string;
  age: number;
  sex: string;
  height_cm: number;
  weight_kg: number;
  bmi: number;
  bmr: number;
  tdee: number;
  target_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  water_goal_ml?: number;
  goal: string;
  baseline_activity: string;
  exercise_frequency: string;
  dietary_preferences?: string | null;
  current_streak_days: number;
  longest_streak_days: number;
  total_points: number;
};

type MealPlanData = {
  id: string;
  daily_target_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  tolerance_percent: number;
  plan_json?: {
    meals_per_day?: number;
    snacks_allowed?: boolean;
    water_goal_ml?: number;
    dietary_preference?: string;
    dietary_notes?: string;
  };
};

export default function Profile() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [mealPlan, setMealPlan] = useState<MealPlanData | null>(null);
  const [quickWeight, setQuickWeight] = useState<string>('');
  const [quickWaterGoal, setQuickWaterGoal] = useState<string>('2500');
  const [selectedDiet, setSelectedDiet] = useState<DietaryPreferenceId>('balanced');
  const [dietaryNotes, setDietaryNotes] = useState<string>('');
  const [updatingWeight, setUpdatingWeight] = useState(false);
  const [updatingDiet, setUpdatingDiet] = useState(false);
  const [reminderSettings, setReminderSettings] = useState<HydrationReminderSettings>(() =>
    getHydrationReminderSettings()
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      const userId = await resolveCurrentUserId();
      if (!userId) {
        navigate('/auth');
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        navigate('/onboarding');
        return;
      }
      const prof = data as ProfileData;
      setProfile(prof);

      if (prof?.weight_kg) {
        setQuickWeight(String(prof.weight_kg));
      }
      if (prof?.water_goal_ml) {
        setQuickWaterGoal(String(prof.water_goal_ml));
      }

      const preset = resolveDietaryPreset(prof?.dietary_preferences);
      setSelectedDiet(preset.id);

      let loadedNotes = '';
      if (prof?.dietary_preferences && prof.dietary_preferences.includes('—')) {
        const parts = prof.dietary_preferences.split('—');
        loadedNotes = parts.slice(1).join('—').trim();
        setDietaryNotes(loadedNotes);
      }

      const { data: planRow } = await supabase
        .from('meal_plans')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();

      if (planRow) {
        setMealPlan(planRow as unknown as MealPlanData);
        const planJson = planRow.plan_json as any;
        if (planJson?.dietary_notes && !loadedNotes) {
          setDietaryNotes(planJson.dietary_notes);
        }
      }
    } catch (error: any) {
      toast({
        title: 'Error loading profile',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSelectDietaryPreference = async (dietId: DietaryPreferenceId, customNotes?: string) => {
    if (!profile) return;
    setSelectedDiet(dietId);
    setUpdatingDiet(true);

    try {
      const targetCalories = profile.target_calories || 2250;
      const { protein_g, carbs_g, fat_g, preset } = calculateMacrosForDiet(targetCalories, dietId);
      const notesToSave = (customNotes !== undefined ? customNotes : dietaryNotes).trim();
      const formattedPreference = notesToSave
        ? `${preset.label} — ${notesToSave}`
        : preset.label;

      const updatedFields = {
        dietary_preferences: formattedPreference,
        protein_g,
        carbs_g,
        fat_g,
      };

      const { error } = await supabase
        .from('profiles')
        .update(updatedFields as any)
        .eq('id', profile.id);

      if (error) throw error;

      const waterGoal = profile.water_goal_ml || 2500;
      const { data: savedPlan } = await saveActiveMealPlan(profile.id, {
        daily_target_calories: targetCalories,
        protein_g,
        carbs_g,
        fat_g,
        tolerance_percent: mealPlan?.tolerance_percent || 7,
        plan_json: {
          meals_per_day: 3,
          snacks_allowed: true,
          water_goal_ml: waterGoal,
          dietary_preference: preset.id,
          dietary_notes: notesToSave,
        },
      });
      if (savedPlan) {
        setMealPlan(savedPlan as unknown as MealPlanData);
      }

      setProfile({ ...profile, ...updatedFields });

      toast({
        title: `${preset.label} macro goals applied`,
        description: `Daily targets adjusted to ${protein_g}g Protein · ${carbs_g}g Carbs · ${fat_g}g Fat (${targetCalories} kcal).`,
      });
    } catch (error: any) {
      toast({
        title: 'Could not update dietary preference',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setUpdatingDiet(false);
    }
  };

  const handleQuickWeightUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const newWeight = parseFloat(quickWeight);
    const newWaterGoal = Math.min(Math.max(parseInt(quickWaterGoal, 10) || 2500, 1000), 6000);

    if (isNaN(newWeight) || newWeight < 30 || newWeight > 300) {
      toast({
        title: 'Invalid weight',
        description: 'Please enter a valid weight between 30 kg and 300 kg.',
        variant: 'destructive',
      });
      return;
    }

    setUpdatingWeight(true);
    try {
      const heightM = (profile.height_cm || 175) / 100;
      const newBmi = Number((newWeight / (heightM * heightM)).toFixed(1));
      const age = profile.age || 29;
      let bmr = 10 * newWeight + 6.25 * (profile.height_cm || 175) - 5 * age + 5;
      if (profile.sex === 'female') {
        bmr = 10 * newWeight + 6.25 * (profile.height_cm || 175) - 5 * age - 161;
      }

      const activityFactors: Record<string, number> = {
        sedentary: 1.2,
        mild: 1.375,
        moderate: 1.55,
        heavy: 1.725,
        very_heavy: 1.9,
      };
      const tdee = Math.round(bmr * (activityFactors[profile.baseline_activity] || 1.55));
      let targetCalories = tdee;
      if (profile.goal === 'lose_weight') targetCalories = tdee - 300;
      if (profile.goal === 'gain_weight') targetCalories = tdee + 300;

      // Respect the active dietary preference when recalculating macros!
      const { protein_g: proteinG, carbs_g: carbsG, fat_g: fatG, preset } = calculateMacrosForDiet(
        targetCalories,
        selectedDiet
      );

      const updatedFields = {
        weight_kg: newWeight,
        bmi: newBmi,
        bmr: Math.round(bmr),
        tdee,
        target_calories: targetCalories,
        protein_g: proteinG,
        carbs_g: carbsG,
        fat_g: fatG,
        water_goal_ml: newWaterGoal,
      };

      let { error } = await supabase
        .from('profiles')
        .update(updatedFields)
        .eq('id', profile.id);

      if (error && /water_goal_ml/i.test(error.message || '')) {
        const { water_goal_ml: _ignored, ...legacyFields } = updatedFields;
        const retry = await supabase
          .from('profiles')
          .update(legacyFields)
          .eq('id', profile.id);
        error = retry.error;
      }

      if (error) throw error;

      const { data: savedPlan } = await saveActiveMealPlan(profile.id, {
        daily_target_calories: targetCalories,
        protein_g: proteinG,
        carbs_g: carbsG,
        fat_g: fatG,
        tolerance_percent: mealPlan?.tolerance_percent || 7,
        plan_json: {
          meals_per_day: 3,
          snacks_allowed: true,
          water_goal_ml: newWaterGoal,
          dietary_preference: preset.id,
          dietary_notes: dietaryNotes.trim(),
        },
      });
      if (savedPlan) {
        setMealPlan(savedPlan as unknown as MealPlanData);
      }

      setProfile({ ...profile, ...updatedFields });
      toast({
        title: 'Biometrics & macro targets updated',
        description: `Weight logged at ${newWeight} kg. ${preset.label} targets set to ${targetCalories} kcal (${proteinG}g P / ${carbsG}g C / ${fatG}g F).`,
      });
    } catch (error: any) {
      toast({
        title: 'Update failed',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setUpdatingWeight(false);
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      navigate('/auth');
    } catch (error: any) {
      toast({
        title: 'Error signing out',
        description: error.message,
        variant: 'destructive',
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background">
        <DesktopHeader />
        <MobileTopBar title="Profile & Targets" />
        <div className="max-w-6xl w-full mx-auto px-4 md:px-8 py-8 space-y-6">
          <div className="h-8 w-48 bg-muted animate-pulse rounded-md" />
          <div className="grid md:grid-cols-2 gap-6">
            <div className="h-56 bg-card border border-border rounded-xl animate-pulse" />
            <div className="h-56 bg-card border border-border rounded-xl animate-pulse" />
          </div>
        </div>
        <MobileNav />
      </div>
    );
  }

  if (!profile) {
    return null;
  }

  const getGoalText = (goal: string) => {
    const goals: { [key: string]: string } = {
      lose_weight: 'Fat Loss (-300 kcal/day)',
      gain_weight: 'Lean Mass Gain (+300 kcal/day)',
      maintain: 'Weight Maintenance',
      recomposition: 'Body Recomposition',
      custom: 'Custom Goal',
    };
    return goals[goal] || goal || 'Not specified';
  };

  const getActivityText = (activity: string) => {
    const activities: { [key: string]: string } = {
      sedentary: 'Sedentary',
      mild: 'Lightly Active',
      moderate: 'Moderately Active',
      heavy: 'Very Active',
      very_heavy: 'Extra Active',
    };
    return activities[activity] || activity || 'Moderate';
  };

  const targetCal = profile.target_calories || 2250;
  const tolerancePct = mealPlan?.tolerance_percent || 7;
  const minOpt = Math.round(targetCal * (1 - tolerancePct / 100));
  const maxOpt = Math.round(targetCal * (1 + tolerancePct / 100));
  const activePreset = resolveDietaryPreset(selectedDiet);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background pb-20 md:pb-12">
      <DesktopHeader />
      <MobileTopBar title="Profile & Targets" subtitle={profile.email} />

      <main className="max-w-6xl w-full mx-auto px-4 md:px-8 pt-4 md:pt-6 space-y-5 overflow-x-hidden">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-border pb-4 min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground truncate">{profile.email}</p>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
              Metabolic Profile & Dietary Preferences
            </h1>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/onboarding')}
            className="h-9 text-xs font-medium self-start sm:self-auto shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
            Full Calibration Wizard
          </Button>
        </div>

        {/* Full-Width Dietary Preferences & Automatic Macro Split Selector */}
        <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
          <CardHeader className="pb-3 border-b border-border">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <UtensilsCrossed className="w-4 h-4 text-primary shrink-0" />
                  <span>Dietary Preferences & Automatic Macro Split</span>
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Select a dietary protocol below to automatically recalibrate your daily Protein, Carbohydrate, and Fat gram targets
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold text-primary shrink-0">
                Active: {activePreset.label} ({Math.round(activePreset.ratios.protein * 100)}P / {Math.round(activePreset.ratios.carbs * 100)}C / {Math.round(activePreset.ratios.fat * 100)}F)
              </span>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4 min-w-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {DIETARY_PRESETS.map((preset) => {
                const isSelected = selectedDiet === preset.id;
                const preview = calculateMacrosForDiet(targetCal, preset.id);
                const pPct = Math.round(preset.ratios.protein * 100);
                const cPct = Math.round(preset.ratios.carbs * 100);
                const fPct = Math.round(preset.ratios.fat * 100);

                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={updatingDiet}
                    onClick={() => handleSelectDietaryPreference(preset.id)}
                    className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 min-w-0 ${
                      isSelected
                        ? 'border-primary bg-primary/5 shadow-soft'
                        : 'border-border bg-card hover:bg-secondary/50'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-foreground truncate">
                          {preset.label}
                        </span>
                        {isSelected && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground line-clamp-2 leading-snug">
                        {preset.shortDesc}
                      </p>
                    </div>

                    <div className="pt-1.5 border-t border-border/60 space-y-0.5 font-mono tabular-nums">
                      <div className="text-[10px] text-muted-foreground">
                        {pPct}% P · {cPct}% C · {fPct}% F
                      </div>
                      <div className="text-[11px] font-semibold text-foreground truncate">
                        {preview.protein_g}g P · {preview.carbs_g}g C · {preview.fat_g}g F
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Optional Custom Dietary Restrictions / Allergies Note */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSelectDietaryPreference(selectedDiet, dietaryNotes);
              }}
              className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-border"
            >
              <Input
                placeholder="Optional dietary restrictions or allergies (e.g., gluten-free, dairy-free, nut allergy)..."
                value={dietaryNotes}
                onChange={(e) => setDietaryNotes(e.target.value)}
                className="h-9 text-xs flex-1 min-w-0"
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={updatingDiet}
                className="h-9 px-4 text-xs font-semibold shrink-0"
              >
                Save Dietary Notes
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 w-full min-w-0">
          {/* Expenditure & Daily Macros */}
          <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary shrink-0" />
                Energy Expenditure & Daily Macro Targets
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4 text-sm">
              <div className="grid grid-cols-3 gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">Resting (BMR)</p>
                  <p className="font-mono tabular-nums font-semibold mt-0.5 truncate">{profile.bmr} kcal</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">Maintenance (TDEE)</p>
                  <p className="font-mono tabular-nums font-semibold mt-0.5 truncate">{profile.tdee} kcal</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">Daily Target</p>
                  <p className="font-mono tabular-nums font-bold text-primary mt-0.5 truncate">
                    {profile.target_calories} kcal
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-border">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-xs text-muted-foreground">
                    Daily Macro Prescription ({activePreset.label})
                  </p>
                  <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                    {Math.round(activePreset.ratios.protein * 100)}% / {Math.round(activePreset.ratios.carbs * 100)}% / {Math.round(activePreset.ratios.fat * 100)}%
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 font-mono tabular-nums text-xs">
                  <div className="p-2.5 rounded-lg bg-secondary/50 border border-border min-w-0">
                    <span className="text-muted-foreground block font-sans truncate">Protein</span>
                    <strong className="text-sm text-foreground">{profile.protein_g}g</strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-secondary/50 border border-border min-w-0">
                    <span className="text-muted-foreground block font-sans truncate">Carbs</span>
                    <strong className="text-sm text-foreground">{profile.carbs_g}g</strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-secondary/50 border border-border min-w-0">
                    <span className="text-muted-foreground block font-sans truncate">Fat</span>
                    <strong className="text-sm text-foreground">{profile.fat_g}g</strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-secondary/50 border border-border min-w-0">
                    <span className="text-muted-foreground block font-sans truncate">Water</span>
                    <strong className="text-sm text-blue-600">{profile.water_goal_ml || 2500}ml</strong>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Biometrics + Quick Weight & Water Goal Check-In */}
          <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <User className="w-4 h-4 text-primary shrink-0" />
                Biometrics & Hydration Calibration
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4 text-sm">
              <div className="grid grid-cols-3 gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">Age</p>
                  <p className="font-mono tabular-nums font-semibold mt-0.5 truncate">{profile.age || '—'} yrs</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">Height</p>
                  <p className="font-mono tabular-nums font-semibold mt-0.5 truncate">{profile.height_cm || '—'} cm</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">BMI</p>
                  <p className="font-mono tabular-nums font-bold text-primary mt-0.5 truncate">
                    {Number(profile.bmi || 0).toFixed(1)}
                  </p>
                </div>
              </div>

              <form onSubmit={handleQuickWeightUpdate} className="pt-3 border-t border-border space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label htmlFor="quick-weight" className="text-xs text-muted-foreground flex items-center gap-1">
                      <Scale className="w-3.5 h-3.5 text-primary" />
                      <span>Weight (kg)</span>
                    </label>
                    <Input
                      id="quick-weight"
                      type="number"
                      step="0.1"
                      min={30}
                      max={300}
                      value={quickWeight}
                      onChange={(e) => setQuickWeight(e.target.value)}
                      className="h-9 font-mono tabular-nums text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="quick-water" className="text-xs text-muted-foreground flex items-center gap-1">
                      <Droplets className="w-3.5 h-3.5 text-blue-600" />
                      <span>Water Goal (ml)</span>
                    </label>
                    <Input
                      id="quick-water"
                      type="number"
                      step="250"
                      min={1000}
                      max={6000}
                      value={quickWaterGoal}
                      onChange={(e) => setQuickWaterGoal(e.target.value)}
                      className="h-9 font-mono tabular-nums text-sm"
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={updatingWeight}
                  className="w-full h-9 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold"
                >
                  {updatingWeight ? 'Updating...' : 'Save Weight & Hydration Targets'}
                </Button>
              </form>

              {/* Hydration Reminder Schedule & Push Settings */}
              <div className="pt-3 border-t border-border space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Hydration Reminder Schedule</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !reminderSettings.enabled;
                      const updated = saveHydrationReminderSettings({ enabled: next });
                      setReminderSettings(updated);
                      toast({
                        title: next ? 'Hydration reminders enabled' : 'Hydration reminders paused',
                        description: next
                          ? `Reminding every ${updated.intervalMinutes} mins (${updated.startHour}:00–${updated.endHour}:00).`
                          : 'Scheduled hydration reminders are paused.',
                      });
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                      reminderSettings.enabled
                        ? 'bg-blue-600/10 text-blue-600 border-blue-600/30'
                        : 'bg-secondary text-muted-foreground border-border'
                    }`}
                  >
                    {reminderSettings.enabled ? 'Active' : 'Paused'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-muted-foreground mr-1">Cadence:</span>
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
                            title: `Reminder interval set to ${mins} mins`,
                            description: 'Your hydration schedule has been updated.',
                          });
                        }}
                        className={`px-2 py-0.5 rounded font-mono tabular-nums text-[11px] transition-colors ${
                          reminderSettings.intervalMinutes === mins && reminderSettings.enabled
                            ? 'bg-blue-600 text-white font-semibold'
                            : 'bg-secondary text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {mins === 120 ? '2h' : `${mins}m`}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const perm = await requestBrowserNotificationPermission();
                        setReminderSettings(getHydrationReminderSettings());
                        toast({
                          title:
                            perm === 'granted'
                              ? 'Browser Push Enabled'
                              : 'Local Toast Reminders Active',
                          description:
                            perm === 'granted'
                              ? 'Native push notifications and in-app water log toasts are active.'
                              : 'Interactive local toast reminders are active.',
                        });
                      }}
                      className="px-2 py-0.5 rounded text-[11px] font-medium border border-border bg-secondary/50 hover:border-blue-600 text-foreground transition-colors"
                    >
                      {reminderSettings.browserPushEnabled ? 'Push Ready' : 'Enable Push'}
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerImmediateHydrationReminder()}
                      className="px-2 py-0.5 rounded text-[11px] font-medium border border-blue-600/35 text-blue-600 hover:bg-blue-600/10 transition-colors"
                    >
                      Test Alert
                    </button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Active Meal Plan Allocation & Tolerance Window */}
          <Card className="border border-border shadow-soft min-w-0 overflow-hidden">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-primary shrink-0" />
                Active Meal Plan & Slot Allocation
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-border">
                <span className="text-muted-foreground">Optimal Daily Calorie Window (±{tolerancePct}%)</span>
                <span className="font-mono tabular-nums font-semibold text-foreground">
                  {minOpt} – {maxOpt} kcal
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 font-mono tabular-nums">
                <div className="p-2.5 rounded-lg bg-secondary/40 border border-border">
                  <span className="font-sans text-muted-foreground block">Breakfast (25%)</span>
                  <strong className="text-foreground">~{Math.round(targetCal * 0.25)} kcal · {Math.round(profile.protein_g * 0.25)}g P</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-secondary/40 border border-border">
                  <span className="font-sans text-muted-foreground block">Lunch (35%)</span>
                  <strong className="text-foreground">~{Math.round(targetCal * 0.35)} kcal · {Math.round(profile.protein_g * 0.35)}g P</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-secondary/40 border border-border">
                  <span className="font-sans text-muted-foreground block">Dinner (30%)</span>
                  <strong className="text-foreground">~{Math.round(targetCal * 0.3)} kcal · {Math.round(profile.protein_g * 0.3)}g P</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-secondary/40 border border-border">
                  <span className="font-sans text-muted-foreground block">Snack (10%)</span>
                  <strong className="text-foreground">~{Math.round(targetCal * 0.1)} kcal · {Math.round(profile.protein_g * 0.1)}g P</strong>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Training Protocol & Account Actions */}
          <Card className="border border-border shadow-soft flex flex-col justify-between min-w-0 overflow-hidden">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Target className="w-4 h-4 text-primary shrink-0" />
                Protocol & Account Settings
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4 text-sm">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-3 py-1 border-b border-border">
                  <span className="text-muted-foreground">Primary Goal</span>
                  <span className="font-medium text-foreground text-right">{getGoalText(profile.goal)}</span>
                </div>
                <div className="flex justify-between gap-3 py-1 border-b border-border">
                  <span className="text-muted-foreground">Dietary Preference</span>
                  <span className="font-medium text-primary text-right">
                    {profile.dietary_preferences || activePreset.label}
                  </span>
                </div>
                <div className="flex justify-between gap-3 py-1 border-b border-border">
                  <span className="text-muted-foreground">Activity Multiplier</span>
                  <span className="font-medium text-foreground text-right">{getActivityText(profile.baseline_activity)}</span>
                </div>
                <div className="flex justify-between gap-3 py-1">
                  <span className="text-muted-foreground">Consistency Record</span>
                  <span className="font-mono tabular-nums font-semibold text-foreground text-right">
                    {profile.current_streak_days || 0}d active · {profile.longest_streak_days || 0}d best · {profile.total_points || 0} pts
                  </span>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-border">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Appearance Theme</span>
                  <span className="text-[11px] text-muted-foreground capitalize">
                    {theme || 'system'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="Appearance theme">
                  {(
                    [
                      { value: 'light', label: 'Light', Icon: Sun },
                      { value: 'dark', label: 'Dark', Icon: Moon },
                      { value: 'system', label: 'System', Icon: Monitor },
                    ] as const
                  ).map(({ value, label, Icon }) => {
                    const isActive = (theme || 'system') === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => {
                          setTheme(value);
                          void syncThemePreferenceToBackend(value as ThemePreference);
                          toast({
                            title: `Appearance set to ${label}`,
                            description: 'Your theme preference is saved and synced to your profile.',
                          });
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-lg border text-xs font-medium transition-colors ${
                          isActive
                            ? 'border-primary bg-primary/10 text-primary font-semibold'
                            : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground hover:border-primary/40'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <Button
                  variant="outline"
                  className="flex-1 h-9 text-xs whitespace-nowrap"
                  onClick={() => navigate('/admin')}
                >
                  <Settings className="w-3.5 h-3.5 mr-1.5" />
                  System Status
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1 h-9 text-xs whitespace-nowrap"
                  onClick={handleLogout}
                >
                  <LogOut className="w-3.5 h-3.5 mr-1.5" />
                  Switch Account / Sign Out
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>

      <MobileNav />
    </div>
  );
}
