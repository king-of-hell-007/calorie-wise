import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { supabase, saveActiveMealPlan } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  DIETARY_PRESETS,
  calculateMacrosForDiet,
  resolveDietaryPreset,
} from '@/lib/dietaryMacros';

type OnboardingData = {
  age: number;
  sex: 'male' | 'female' | 'prefer_not_to_say';
  height_cm: number;
  weight_kg: number;
  baseline_activity: 'sedentary' | 'mild' | 'moderate' | 'heavy' | 'very_heavy';
  exercise_frequency: 'never' | 'rarely' | 'regularly' | 'daily';
  exercise_duration: '15_30_min' | '30_60_min' | '60_120_min' | '120_plus_min';
  goal: 'lose_weight' | 'gain_weight' | 'maintain' | 'recomposition' | 'custom';
  goal_custom_text?: string;
  dietary_preferences?: string;
};

export default function Onboarding() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [data, setData] = useState<Partial<OnboardingData>>({});
  const [bmi, setBmi] = useState<number | null>(null);
  const [suggestedGoal, setSuggestedGoal] = useState<string>('');
  const [existingStats, setExistingStats] = useState<{
    total_points: number;
    current_streak_days: number;
    longest_streak_days: number;
  }>({
    total_points: 10,
    current_streak_days: 1,
    longest_streak_days: 1,
  });

  const totalSteps = 7;

  useEffect(() => {
    const loadExisting = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate('/auth');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();

      if (profile) {
        setData({
          age: profile.age || undefined,
          sex: profile.sex || undefined,
          height_cm: profile.height_cm || undefined,
          weight_kg: profile.weight_kg || undefined,
          baseline_activity: profile.baseline_activity || undefined,
          exercise_frequency: profile.exercise_frequency || undefined,
          exercise_duration: profile.exercise_duration || undefined,
          goal: profile.goal || undefined,
          goal_custom_text: profile.goal_custom_text || '',
          dietary_preferences: profile.dietary_preferences || '',
        });
        setExistingStats({
          total_points: profile.total_points ?? 10,
          current_streak_days: profile.current_streak_days ?? 1,
          longest_streak_days: profile.longest_streak_days ?? 1,
        });
      }
    };
    loadExisting();
  }, [navigate]);

  const calculateBMI = (weight: number, height: number) => {
    const heightM = height / 100;
    return weight / (heightM * heightM);
  };

  const getBMICategory = (bmiVal: number) => {
    if (bmiVal < 18.5) return { category: 'Underweight', suggestion: 'gain_weight', color: 'text-blue-600' };
    if (bmiVal < 25) return { category: 'Normal Range', suggestion: 'maintain', color: 'text-primary' };
    if (bmiVal < 30) return { category: 'Overweight', suggestion: 'lose_weight', color: 'text-amber-600' };
    return { category: 'Class I+ Obesity', suggestion: 'lose_weight', color: 'text-destructive' };
  };

  const handleNext = () => {
    if (step === 4 && data.weight_kg && data.height_cm) {
      const calculatedBMI = calculateBMI(data.weight_kg, data.height_cm);
      setBmi(calculatedBMI);
      const { suggestion } = getBMICategory(calculatedBMI);
      setSuggestedGoal(suggestion);
      if (!data.goal) {
        setData((prev) => ({ ...prev, goal: suggestion as OnboardingData['goal'] }));
      }
    }
    if (step < totalSteps) setStep(step + 1);
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const calculatedBMI = calculateBMI(data.weight_kg!, data.height_cm!);

      let bmr = 0;
      if (data.sex === 'male') {
        bmr = 10 * data.weight_kg! + 6.25 * data.height_cm! - 5 * data.age! + 5;
      } else if (data.sex === 'female') {
        bmr = 10 * data.weight_kg! + 6.25 * data.height_cm! - 5 * data.age! - 161;
      } else {
        bmr = 10 * data.weight_kg! + 6.25 * data.height_cm! - 5 * data.age! - 78;
      }

      const activityFactors: Record<OnboardingData['baseline_activity'], number> = {
        sedentary: 1.2,
        mild: 1.375,
        moderate: 1.55,
        heavy: 1.725,
        very_heavy: 1.9,
      };

      const tdee = Math.round(bmr * (activityFactors[data.baseline_activity!] || 1.375));

      let targetCalories = tdee;
      if (data.goal === 'lose_weight') targetCalories = tdee - 300;
      if (data.goal === 'gain_weight') targetCalories = tdee + 300;

      const minCalories = data.sex === 'male' ? 1500 : 1200;
      targetCalories = Math.max(targetCalories, minCalories);

      const { protein_g: proteinG, carbs_g: carbG, fat_g: fatG, preset } =
        calculateMacrosForDiet(targetCalories, data.dietary_preferences);

      const waterGoalMl = Math.round((data.weight_kg! * 35) / 250) * 250;

      const profileData = {
        id: user.id,
        email: user.email,
        age: data.age,
        sex: data.sex,
        height_cm: data.height_cm,
        weight_kg: data.weight_kg,
        bmi: Number(calculatedBMI.toFixed(1)),
        bmr: Math.round(bmr),
        tdee,
        target_calories: targetCalories,
        protein_g: proteinG,
        carbs_g: carbG,
        fat_g: fatG,
        water_goal_ml: waterGoalMl,
        baseline_activity: data.baseline_activity,
        exercise_frequency: data.exercise_frequency,
        exercise_duration: data.exercise_duration,
        goal: data.goal,
        goal_custom_text: data.goal_custom_text || null,
        dietary_preferences: data.dietary_preferences || preset.label,
        onboarding_completed: true,
        total_points: existingStats.total_points,
        current_streak_days: existingStats.current_streak_days,
        longest_streak_days: existingStats.longest_streak_days,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('profiles')
        .upsert(profileData as any, { onConflict: 'id' });

      if (error) throw error;

      const { error: planError } = await saveActiveMealPlan(user.id, {
        daily_target_calories: targetCalories,
        protein_g: proteinG,
        carbs_g: carbG,
        fat_g: fatG,
        tolerance_percent: 7,
        plan_json: {
          meals_per_day: 3,
          snacks_allowed: true,
          water_goal_ml: waterGoalMl,
          dietary_preference: preset.id,
        },
      });
      if (planError) throw planError;

      toast({
        title: 'Metabolic targets saved',
        description: `Daily target calibrated to ${targetCalories} kcal (${proteinG}g P / ${carbG}g C / ${fatG}g F) & ${waterGoalMl} ml water.`,
      });

      navigate('/dashboard');
    } catch (error: any) {
      toast({
        title: 'Error saving profile',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold tracking-tight text-foreground">CalorieWise</span>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="text-xs font-semibold text-primary hover:underline"
          >
            Skip to Dashboard →
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Step {step} of {totalSteps}</span>
            <span className="font-mono tabular-nums text-foreground">
              {Math.round((step / totalSteps) * 100)}%
            </span>
          </div>
          <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-200"
              style={{ width: `${(step / totalSteps) * 100}%` }}
            />
          </div>
        </div>

        <Card className="border border-border shadow-medium">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl font-bold">
              {step === 1 && 'Metabolic Profile Calibration'}
              {step === 2 && 'Biological Baseline'}
              {step === 3 && 'Stature Measurement'}
              {step === 4 && 'Current Body Mass'}
              {step === 5 && 'Primary Nutrition Objective'}
              {step === 6 && 'Activity & Training Volume'}
              {step === 7 && 'Dietary Preferences'}
            </CardTitle>
            <CardDescription>
              {step === 1 && 'We use the Mifflin-St Jeor equation to compute your resting expenditure and optimal macronutrient split.'}
              {step === 2 && 'Used to calculate resting metabolic rate (BMR).'}
              {step === 3 && 'Enter your height in centimeters.'}
              {step === 4 && 'Enter your current morning weight in kilograms.'}
              {step === 5 && 'Select how we should calibrate your daily caloric balance.'}
              {step === 6 && 'Determines your Total Daily Energy Expenditure (TDEE) multiplier.'}
              {step === 7 && 'Optional notes used to tailor healthier swap recommendations.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {step === 1 && (
              <div className="space-y-3 text-sm text-muted-foreground leading-relaxed bg-secondary/50 p-4 rounded-xl border border-border">
                <p className="text-foreground font-medium">What gets calculated:</p>
                <ul className="space-y-1.5 list-disc list-inside">
                  <li>Resting Metabolic Rate (BMR) & Total Daily Energy Expenditure (TDEE)</li>
                  <li>Evidence-based protein target (1.8g–2.0g per kg of body weight)</li>
                  <li>Balanced dietary fat (25% of total energy) and carbohydrate allocation</li>
                </ul>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="age">Age (years)</Label>
                  <Input
                    id="age"
                    type="number"
                    min={13}
                    max={110}
                    value={data.age ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setData({ ...data, age: val === '' ? undefined : parseInt(val, 10) });
                    }}
                    placeholder="e.g., 29"
                  />
                </div>
                <div className="space-y-2.5">
                  <Label>Sex assigned at birth</Label>
                  <RadioGroup
                    value={data.sex || ''}
                    onValueChange={(v) => setData({ ...data, sex: v as OnboardingData['sex'] })}
                    className="space-y-2"
                  >
                    <div className="flex items-center space-x-2.5 p-3 rounded-lg border border-border hover:bg-secondary/40">
                      <RadioGroupItem value="male" id="male" />
                      <Label htmlFor="male" className="cursor-pointer flex-1 font-normal">Male</Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-3 rounded-lg border border-border hover:bg-secondary/40">
                      <RadioGroupItem value="female" id="female" />
                      <Label htmlFor="female" className="cursor-pointer flex-1 font-normal">Female</Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-3 rounded-lg border border-border hover:bg-secondary/40">
                      <RadioGroupItem value="prefer_not_to_say" id="prefer_not_to_say" />
                      <Label htmlFor="prefer_not_to_say" className="cursor-pointer flex-1 font-normal">Prefer not to say</Label>
                    </div>
                  </RadioGroup>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-2">
                <Label htmlFor="height">Height (cm)</Label>
                <Input
                  id="height"
                  type="number"
                  min={100}
                  max={250}
                  value={data.height_cm ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setData({ ...data, height_cm: val === '' ? undefined : parseInt(val, 10) });
                  }}
                  placeholder="e.g., 178"
                />
              </div>
            )}

            {step === 4 && (
              <div className="space-y-2">
                <Label htmlFor="weight">Current Weight (kg)</Label>
                <Input
                  id="weight"
                  type="number"
                  step="0.1"
                  min={30}
                  max={300}
                  value={data.weight_kg ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setData({ ...data, weight_kg: val === '' ? undefined : parseFloat(val) });
                  }}
                  placeholder="e.g., 74.5"
                />
              </div>
            )}

            {step === 5 && (bmi || (data.weight_kg && data.height_cm)) && (() => {
              const effectiveBmi = bmi ?? calculateBMI(data.weight_kg!, data.height_cm!);
              return (
              <div className="space-y-5">
                <div className="p-4 bg-secondary/50 rounded-xl border border-border flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">Calculated BMI</p>
                    <p className="text-sm font-medium text-foreground mt-0.5">
                      {getBMICategory(effectiveBmi).category}
                    </p>
                  </div>
                  <p className={`text-2xl font-bold font-mono tabular-nums ${getBMICategory(effectiveBmi).color}`}>
                    {effectiveBmi.toFixed(1)}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Label>Select your target objective</Label>
                  <RadioGroup
                    value={data.goal || ''}
                    onValueChange={(v) => setData({ ...data, goal: v as OnboardingData['goal'] })}
                    className="space-y-2"
                  >
                    <div className="flex items-center space-x-2.5 p-3 rounded-lg border border-border hover:bg-secondary/40">
                      <RadioGroupItem value="lose_weight" id="lose_weight" />
                      <Label htmlFor="lose_weight" className="cursor-pointer flex-1 font-normal">
                        Fat Loss (-300 kcal/day deficit) {suggestedGoal === 'lose_weight' && '· Recommended'}
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-3 rounded-lg border border-border hover:bg-secondary/40">
                      <RadioGroupItem value="recomposition" id="recomposition" />
                      <Label htmlFor="recomposition" className="cursor-pointer flex-1 font-normal">
                        Body Recomposition (maintenance calories, high protein)
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-3 rounded-lg border border-border hover:bg-secondary/40">
                      <RadioGroupItem value="maintain" id="maintain" />
                      <Label htmlFor="maintain" className="cursor-pointer flex-1 font-normal">
                        Weight Maintenance {suggestedGoal === 'maintain' && '· Recommended'}
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-3 rounded-lg border border-border hover:bg-secondary/40">
                      <RadioGroupItem value="gain_weight" id="gain_weight" />
                      <Label htmlFor="gain_weight" className="cursor-pointer flex-1 font-normal">
                        Lean Mass Gain (+300 kcal/day surplus) {suggestedGoal === 'gain_weight' && '· Recommended'}
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-3 rounded-lg border border-border hover:bg-secondary/40">
                      <RadioGroupItem value="custom" id="custom" />
                      <Label htmlFor="custom" className="cursor-pointer flex-1 font-normal">
                        Custom Objective
                      </Label>
                    </div>
                  </RadioGroup>
                  {data.goal === 'custom' && (
                    <Textarea
                      value={data.goal_custom_text || ''}
                      onChange={(e) => setData({ ...data, goal_custom_text: e.target.value })}
                      placeholder="Describe your specific nutrition goal..."
                      className="mt-2"
                    />
                  )}
                </div>
              </div>
              );
            })()}

            {step === 6 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label>Daily baseline activity</Label>
                  <RadioGroup
                    value={data.baseline_activity || ''}
                    onValueChange={(v) => setData({ ...data, baseline_activity: v as OnboardingData['baseline_activity'] })}
                    className="space-y-1.5"
                  >
                    <div className="flex items-center space-x-2.5 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="sedentary" id="sedentary" />
                      <Label htmlFor="sedentary" className="cursor-pointer flex-1 font-normal text-sm">Sedentary (desk job, minimal walking)</Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="mild" id="mild" />
                      <Label htmlFor="mild" className="cursor-pointer flex-1 font-normal text-sm">Lightly Active (light walking, 1–2 workouts/week)</Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="moderate" id="moderate" />
                      <Label htmlFor="moderate" className="cursor-pointer flex-1 font-normal text-sm">Moderately Active (3–5 structured workouts/week)</Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="heavy" id="heavy" />
                      <Label htmlFor="heavy" className="cursor-pointer flex-1 font-normal text-sm">Very Active (hard training 6–7 days/week)</Label>
                    </div>
                    <div className="flex items-center space-x-2.5 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="very_heavy" id="very_heavy" />
                      <Label htmlFor="very_heavy" className="cursor-pointer flex-1 font-normal text-sm">Extra Active (physical labor or 2× daily training)</Label>
                    </div>
                  </RadioGroup>
                </div>

                <div className="space-y-2">
                  <Label>Exercise frequency</Label>
                  <RadioGroup
                    value={data.exercise_frequency || ''}
                    onValueChange={(v) => setData({ ...data, exercise_frequency: v as OnboardingData['exercise_frequency'] })}
                    className="grid grid-cols-2 gap-2"
                  >
                    <div className="flex items-center space-x-2 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="never" id="never" />
                      <Label htmlFor="never" className="cursor-pointer font-normal text-sm">Never</Label>
                    </div>
                    <div className="flex items-center space-x-2 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="rarely" id="rarely" />
                      <Label htmlFor="rarely" className="cursor-pointer font-normal text-sm">1–2× / week</Label>
                    </div>
                    <div className="flex items-center space-x-2 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="regularly" id="regularly" />
                      <Label htmlFor="regularly" className="cursor-pointer font-normal text-sm">3–4× / week</Label>
                    </div>
                    <div className="flex items-center space-x-2 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="daily" id="daily" />
                      <Label htmlFor="daily" className="cursor-pointer font-normal text-sm">5–7× / week</Label>
                    </div>
                  </RadioGroup>
                </div>

                <div className="space-y-2">
                  <Label>Typical session duration</Label>
                  <RadioGroup
                    value={data.exercise_duration || ''}
                    onValueChange={(v) => setData({ ...data, exercise_duration: v as OnboardingData['exercise_duration'] })}
                    className="grid grid-cols-2 gap-2"
                  >
                    <div className="flex items-center space-x-2 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="15_30_min" id="15_30_min" />
                      <Label htmlFor="15_30_min" className="cursor-pointer font-normal text-sm">15–30 min</Label>
                    </div>
                    <div className="flex items-center space-x-2 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="30_60_min" id="30_60_min" />
                      <Label htmlFor="30_60_min" className="cursor-pointer font-normal text-sm">30–60 min</Label>
                    </div>
                    <div className="flex items-center space-x-2 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="60_120_min" id="60_120_min" />
                      <Label htmlFor="60_120_min" className="cursor-pointer font-normal text-sm">60–120 min</Label>
                    </div>
                    <div className="flex items-center space-x-2 p-2.5 rounded-lg border border-border">
                      <RadioGroupItem value="120_plus_min" id="120_plus_min" />
                      <Label htmlFor="120_plus_min" className="cursor-pointer font-normal text-sm">2+ hours</Label>
                    </div>
                  </RadioGroup>
                </div>
              </div>
            )}

            {step === 7 && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Select your dietary protocol (auto-calibrates daily macro split)</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {DIETARY_PRESETS.map((preset) => {
                      const activeId = resolveDietaryPreset(data.dietary_preferences).id;
                      const isSelected = activeId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setData({ ...data, dietary_preferences: preset.label })}
                          className={`p-3 rounded-xl border text-left transition-colors ${
                            isSelected
                              ? 'border-primary bg-primary/10 font-semibold'
                              : 'border-border bg-card hover:bg-secondary/40'
                          }`}
                        >
                          <div className="text-xs font-bold text-foreground">{preset.label}</div>
                          <div className="text-[11px] font-mono tabular-nums text-muted-foreground mt-0.5">
                            {Math.round(preset.ratios.protein * 100)}% P · {Math.round(preset.ratios.carbs * 100)}% C · {Math.round(preset.ratios.fat * 100)}% F
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="dietary_preferences">Custom dietary preferences or restrictions (optional)</Label>
                  <Textarea
                    id="dietary_preferences"
                    value={data.dietary_preferences || ''}
                    onChange={(e) => setData({ ...data, dietary_preferences: e.target.value })}
                    placeholder="e.g., Keto, Vegan, Paleo, dairy-free, nut allergy..."
                    rows={3}
                  />
                </div>
              </div>
            )}

            <div className="flex gap-3 pt-2">
              {step > 1 && (
                <Button variant="outline" onClick={handleBack} className="flex-1">
                  <ChevronLeft className="w-4 h-4 mr-1.5" />
                  Back
                </Button>
              )}
              {step < totalSteps ? (
                <Button
                  onClick={handleNext}
                  className="flex-1 bg-primary hover:bg-primary/90"
                  disabled={
                    (step === 2 && (!data.age || !data.sex)) ||
                    (step === 3 && !data.height_cm) ||
                    (step === 4 && !data.weight_kg) ||
                    (step === 5 && !data.goal) ||
                    (step === 6 && (!data.baseline_activity || !data.exercise_frequency || !data.exercise_duration))
                  }
                >
                  Continue
                  <ChevronRight className="w-4 h-4 ml-1.5" />
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  className="flex-1 bg-primary hover:bg-primary/90"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Saving Plan...' : 'Save Nutrition Plan'}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
