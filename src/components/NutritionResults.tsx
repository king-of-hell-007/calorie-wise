import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, CheckCircle2, ArrowRightLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface FoodItem {
  name: string;
  quantity: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  confidence?: number;
  measurement_error_percent?: number;
}

interface NutritionData {
  status: string;
  food: FoodItem[];
  total: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  suggestions?: Array<{ reason: string; replacement: string }>;
  flags?: string[];
}

interface NutritionResultsProps {
  data: NutritionData;
  onReset: () => void;
  imageUrl?: string;
}

export const NutritionResults = ({ data, onReset, imageUrl }: NutritionResultsProps) => {
  const navigate = useNavigate();
  const { food = [], total, suggestions = [], flags = [] } = data || {};
  const { protein = 0, carbs = 0, fat = 0, calories = 0 } = total || {};

  const totalMacroCals = Math.max(protein * 4 + carbs * 4 + fat * 9, 1);
  const proteinPct = Math.round(((protein * 4) / totalMacroCals) * 100);
  const carbsPct = Math.round(((carbs * 4) / totalMacroCals) * 100);
  const fatPct = Math.max(0, 100 - proteinPct - carbsPct);

  return (
    <div className="w-full max-w-3xl mx-auto space-y-6">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-4">
        <Button
          variant="outline"
          size="sm"
          onClick={onReset}
          className="h-9 px-3.5 text-xs font-medium whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
          Analyze Another Plate
        </Button>

        <div className="flex items-center gap-1.5 text-xs text-primary font-medium whitespace-nowrap">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Saved to Journal</span>
        </div>
      </div>

      {/* Main Summary Card */}
      <Card className="border border-border shadow-soft overflow-hidden">
        <div className="grid md:grid-cols-12">
          {imageUrl && (
            <div className="md:col-span-5 bg-muted min-h-[200px]">
              <img
                src={imageUrl}
                alt="Analyzed meal"
                referrerPolicy="no-referrer"
                className="w-full h-full max-h-64 md:max-h-none object-cover"
              />
            </div>
          )}
          <div className={`${imageUrl ? 'md:col-span-7' : 'md:col-span-12'} p-5 sm:p-6 flex flex-col justify-between space-y-6`}>
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Meal Energy</p>
                <p className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-foreground mt-1 whitespace-nowrap">
                  {calories}{' '}
                  <span className="text-sm sm:text-base font-sans font-normal text-muted-foreground">kcal</span>
                </p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <span className="whitespace-nowrap">{food.length} {food.length === 1 ? 'item' : 'items'} identified</span>
                {flags.length > 0 && (
                  <p className="capitalize text-[11px] mt-0.5">
                    {flags.map((f) => f.replace(/_/g, ' ')).join(' · ')}
                  </p>
                )}
              </div>
            </div>

            {/* 3 Macro Columns */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-secondary/50 border border-border">
                <p className="text-xs text-muted-foreground truncate">Protein</p>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-primary mt-0.5 whitespace-nowrap">
                  {protein}g
                </p>
                <p className="text-[11px] font-mono tabular-nums text-muted-foreground mt-0.5 whitespace-nowrap">
                  {proteinPct}% kcal
                </p>
              </div>
              <div className="p-3 rounded-xl bg-secondary/50 border border-border">
                <p className="text-xs text-muted-foreground truncate">Carbs</p>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground mt-0.5 whitespace-nowrap">
                  {carbs}g
                </p>
                <p className="text-[11px] font-mono tabular-nums text-muted-foreground mt-0.5 whitespace-nowrap">
                  {carbsPct}% kcal
                </p>
              </div>
              <div className="p-3 rounded-xl bg-secondary/50 border border-border">
                <p className="text-xs text-muted-foreground truncate">Fat</p>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground mt-0.5 whitespace-nowrap">
                  {fat}g
                </p>
                <p className="text-[11px] font-mono tabular-nums text-muted-foreground mt-0.5 whitespace-nowrap">
                  {fatPct}% kcal
                </p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Itemized Food Breakdown Table */}
      <Card className="border border-border shadow-soft">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Itemized Ingredient Breakdown
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-border">
            {food.map((item, index) => (
              <div key={index} className="py-3.5 first:pt-1 last:pb-1 space-y-1.5">
                <div className="flex items-baseline justify-between gap-4">
                  <h4 className="font-medium text-foreground text-sm min-w-0 flex-1">
                    {item.name}
                  </h4>
                  <span className="font-bold font-mono tabular-nums text-sm text-foreground whitespace-nowrap shrink-0">
                    {item.calories} kcal
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground font-mono tabular-nums">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="whitespace-nowrap">{item.quantity}</span>
                    {typeof item.confidence === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">
                          {Math.round(item.confidence * 100)}% conf
                        </span>
                      </>
                    )}
                    {typeof item.measurement_error_percent === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">
                          ±{item.measurement_error_percent}%
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
                    <span>{item.protein}g P</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.carbs}g C</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.fat}g F</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Healthier Swap Suggestions */}
      {suggestions.length > 0 && (
        <Card className="border border-border shadow-soft">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-primary shrink-0" />
              Nutritional Optimization Adjustments
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {suggestions.map((item, idx) => (
              <div key={idx} className="p-3 rounded-lg bg-secondary/40 border border-border text-xs space-y-1">
                <p className="font-medium text-foreground">{item.replacement}</p>
                <p className="text-muted-foreground">Rationale: {item.reason}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Actions */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
        <p className="text-xs text-muted-foreground">
          Estimates are derived from visual portion geometry. Verify critical medical diets with a dietitian.
        </p>
        <div className="flex items-center gap-3 shrink-0 w-full sm:w-auto">
          <Button variant="outline" onClick={onReset} className="flex-1 sm:flex-initial h-10 text-xs whitespace-nowrap">
            Scan Another Meal
          </Button>
          <Button
            onClick={() => navigate('/dashboard')}
            className="flex-1 sm:flex-initial bg-primary hover:bg-primary/90 text-primary-foreground h-10 text-xs whitespace-nowrap"
          >
            View Daily Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
};