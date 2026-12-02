export type DietaryPreferenceId =
  | 'balanced'
  | 'high_protein'
  | 'keto'
  | 'paleo'
  | 'vegan'
  | 'vegetarian'
  | 'mediterranean'
  | 'low_carb';

export interface DietaryPreset {
  id: DietaryPreferenceId;
  label: string;
  shortDesc: string;
  ratios: {
    protein: number; // 0-1
    carbs: number;   // 0-1
    fat: number;     // 0-1
  };
}

export const DIETARY_PRESETS: DietaryPreset[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    shortDesc: 'Standard evidence-based split for sustainable energy',
    ratios: { protein: 0.30, carbs: 0.45, fat: 0.25 },
  },
  {
    id: 'high_protein',
    label: 'High Protein',
    shortDesc: 'Elevated protein for lean mass retention & satiety',
    ratios: { protein: 0.35, carbs: 0.40, fat: 0.25 },
  },
  {
    id: 'keto',
    label: 'Keto',
    shortDesc: 'Ultra-low carbohydrate, ketogenic high-fat protocol',
    ratios: { protein: 0.25, carbs: 0.05, fat: 0.70 },
  },
  {
    id: 'paleo',
    label: 'Paleo',
    shortDesc: 'Ancestral whole-food profile with moderate carbs & higher fat',
    ratios: { protein: 0.30, carbs: 0.30, fat: 0.40 },
  },
  {
    id: 'vegan',
    label: 'Vegan',
    shortDesc: '100% plant-based profile rich in complex carbohydrates',
    ratios: { protein: 0.25, carbs: 0.50, fat: 0.25 },
  },
  {
    id: 'vegetarian',
    label: 'Vegetarian',
    shortDesc: 'Plant-forward nutrition including eggs & dairy proteins',
    ratios: { protein: 0.25, carbs: 0.45, fat: 0.30 },
  },
  {
    id: 'mediterranean',
    label: 'Mediterranean',
    shortDesc: 'Heart-healthy monounsaturated fats, fish & whole grains',
    ratios: { protein: 0.25, carbs: 0.40, fat: 0.35 },
  },
  {
    id: 'low_carb',
    label: 'Low-Carb',
    shortDesc: 'Reduced glycemic load with high protein & healthy fats',
    ratios: { protein: 0.35, carbs: 0.20, fat: 0.45 },
  },
];

export function resolveDietaryPreset(rawPreference?: string | null): DietaryPreset {
  if (!rawPreference) return DIETARY_PRESETS[0];
  const normalized = rawPreference.trim().toLowerCase();

  const exact = DIETARY_PRESETS.find(
    (p) => p.id === normalized || p.label.toLowerCase() === normalized
  );
  if (exact) return exact;

  if (normalized.includes('keto')) return DIETARY_PRESETS.find((p) => p.id === 'keto')!;
  if (normalized.includes('paleo')) return DIETARY_PRESETS.find((p) => p.id === 'paleo')!;
  if (normalized.includes('vegan')) return DIETARY_PRESETS.find((p) => p.id === 'vegan')!;
  if (normalized.includes('vegetarian')) return DIETARY_PRESETS.find((p) => p.id === 'vegetarian')!;
  if (normalized.includes('mediterranean')) return DIETARY_PRESETS.find((p) => p.id === 'mediterranean')!;
  if (normalized.includes('low_carb') || normalized.includes('low carb') || normalized.includes('low-carb')) {
    return DIETARY_PRESETS.find((p) => p.id === 'low_carb')!;
  }
  if (normalized.includes('high_protein') || normalized.includes('high protein')) {
    return DIETARY_PRESETS.find((p) => p.id === 'high_protein')!;
  }

  return DIETARY_PRESETS[0];
}

export function calculateMacrosForDiet(
  targetCalories: number,
  preference?: string | null
): {
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  preset: DietaryPreset;
} {
  const safeCalories = Math.max(targetCalories || 2000, 1200);
  const preset = resolveDietaryPreset(preference);

  const protein_g = Math.round((safeCalories * preset.ratios.protein) / 4);
  const carbs_g = Math.round((safeCalories * preset.ratios.carbs) / 4);
  const fat_g = Math.round((safeCalories * preset.ratios.fat) / 9);

  return {
    protein_g,
    carbs_g,
    fat_g,
    preset,
  };
}
