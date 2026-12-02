import { useNavigate, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import heroImage from '@/assets/hero-nutrition.jpg';
import { ArrowRight, Camera, TrendingUp, CheckCircle2 } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function Index() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Bar Contract: 3 Zones */}
      <header className="flex items-center justify-between gap-8 px-6 md:px-10 h-16 border-b border-border bg-card/90 backdrop-blur-md sticky top-0 z-40">
        <Link
          to="/"
          className="text-lg font-bold tracking-tight text-foreground whitespace-nowrap shrink-0"
        >
          CalorieWise
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted-foreground">
          <Link to="/dashboard" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Dashboard
          </Link>
          <Link to="/analyze" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Analyze Meal
          </Link>
          <Link to="/progress" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            7-Day Progress
          </Link>
          <Link to="/badges" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Milestones
          </Link>
          <Link to="/profile" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Profile
          </Link>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <ThemeToggle />
          <Button
            onClick={() => navigate('/dashboard')}
            size="sm"
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold px-4 py-2 h-9 rounded-lg whitespace-nowrap shrink-0"
          >
            Open Dashboard
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-6 md:px-10 pt-12 pb-16 md:py-20">
          <div className="grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <p className="text-xs font-semibold tracking-wide text-primary">
                Clinical-Grade Visual Nutrition Log
              </p>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-foreground leading-[1.12]">
                Effortless macro tracking from a single meal photo.
              </h1>
              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-xl">
                Photograph your plate to quantify portion weights, calories, protein, carbohydrates, and dietary fats in seconds—paired with Mifflin-St Jeor expenditure targets.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  onClick={() => navigate('/dashboard')}
                  size="lg"
                  className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold px-6 h-12 rounded-xl whitespace-nowrap"
                >
                  Open App Dashboard
                  <ArrowRight className="ml-2 w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => navigate('/analyze')}
                  className="h-12 px-6 rounded-xl font-medium whitespace-nowrap"
                >
                  <Camera className="w-4 h-4 mr-2" />
                  Analyze a Meal Now
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  onClick={() => navigate('/auth')}
                  className="h-12 px-4 rounded-xl text-sm text-muted-foreground hover:text-foreground whitespace-nowrap"
                >
                  Sign In / Switch Account
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-2">
                <span>Mifflin-St Jeor TDEE calibration</span>
                <span aria-hidden="true">·</span>
                <span>Per-ingredient gram estimation</span>
                <span aria-hidden="true">·</span>
                <span>7-day macro adherence analytics</span>
              </div>
            </div>

            {/* Right Visual Sample Card */}
            <div className="lg:col-span-5 flex flex-col justify-between bg-card border border-border rounded-2xl overflow-hidden shadow-medium">
              <div className="relative h-56 overflow-hidden bg-muted">
                <img
                  src={heroImage}
                  alt="Balanced meal plate with lean protein and vegetables"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-end p-5">
                  <div className="text-white">
                    <p className="text-xs text-white/80">Sample Plate Analysis · Lunch</p>
                    <p className="text-lg font-semibold">Pan-Seared Salmon & Quinoa Bowl</p>
                  </div>
                </div>
              </div>

              <div className="p-6 space-y-5 flex-1 flex flex-col justify-between">
                <div className="flex items-baseline justify-between border-b border-border pb-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Estimated Energy</p>
                    <p className="text-3xl font-bold font-mono tabular-nums text-foreground mt-0.5">
                      665 <span className="text-sm font-sans font-normal text-muted-foreground">kcal</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">Portion Mass</p>
                    <p className="text-sm font-mono tabular-nums font-semibold text-foreground mt-1">
                      450g · 94% confidence
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Protein</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-primary mt-0.5">51g</p>
                    <p className="text-xs text-muted-foreground">31% of kcal</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Carbohydrates</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-foreground mt-0.5">42g</p>
                    <p className="text-xs text-muted-foreground">25% of kcal</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Dietary Fat</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-foreground mt-0.5">31g</p>
                    <p className="text-xs text-muted-foreground">44% of kcal</p>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Atlantic Salmon Fillet (180g)</span>
                    <span className="font-mono tabular-nums text-foreground">375 kcal · 40g P</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Steamed Tri-Color Quinoa (160g)</span>
                    <span className="font-mono tabular-nums text-foreground">195 kcal · 7g P</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Charred Broccolini in Olive Oil (110g)</span>
                    <span className="font-mono tabular-nums text-foreground">95 kcal · 4g P</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Quantitative Strip Below Hero Split */}
          <div id="benchmarks" className="grid grid-cols-2 md:grid-cols-4 gap-6 mt-12 pt-10 border-t border-border">
            <div>
              <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-foreground">&lt; 3.5s</p>
              <p className="text-xs text-muted-foreground mt-1">Median plate vision breakdown time</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-foreground">±10%</p>
              <p className="text-xs text-muted-foreground mt-1">Portion weight tolerance with confidence interval</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-foreground">4 Macros</p>
              <p className="text-xs text-muted-foreground mt-1">Calories, protein, carbs, and fat per item</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-foreground">100%</p>
              <p className="text-xs text-muted-foreground mt-1">Personalized BMR & TDEE daily macro targets</p>
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="border-t border-border bg-card py-16">
          <div className="max-w-6xl mx-auto px-6 md:px-10">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground">
                Designed for daily adherence without manual barcode hunting
              </h2>
              <p className="text-muted-foreground mt-2 text-sm sm:text-base">
                Traditional food journals fail because weighing and searching every ingredient takes 15 minutes a day. CalorieWise reduces meal logging to three deterministic steps.
              </p>
            </div>

            <div id="macro-engine" className="grid md:grid-cols-3 gap-8">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-secondary flex items-center justify-center text-foreground">
                  <Camera className="w-5 h-5 text-primary" />
                </div>
                <h3 className="text-lg font-semibold text-foreground">01. Visual Plate Capture</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Take a photo with your camera or upload from your device. Multi-item plates are segmented into distinct ingredients with estimated gram weights.
                </p>
              </div>

              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-secondary flex items-center justify-center text-foreground">
                  <CheckCircle2 className="w-5 h-5 text-primary" />
                </div>
                <h3 className="text-lg font-semibold text-foreground">02. Calibrated Macro Targets</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Your daily energy budget and protein-to-energy ratio are computed from your resting metabolic rate, activity multiplier, and body composition goal.
                </p>
              </div>

              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-secondary flex items-center justify-center text-foreground">
                  <TrendingUp className="w-5 h-5 text-primary" />
                </div>
                <h3 className="text-lg font-semibold text-foreground">03. 7-Day Trend Verification</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Review rolling 7-day calorie averages, macronutrient distribution ratios, and consistency milestones to stay on target week over week.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-border bg-background py-8">
        <div className="max-w-6xl mx-auto px-6 md:px-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} CalorieWise. Evidence-based nutrition & macro tracking.</p>
          <div className="flex items-center gap-6">
            <Link to="/dashboard" className="hover:text-foreground transition-colors">
              Dashboard
            </Link>
            <Link to="/analyze" className="hover:text-foreground transition-colors">
              Analyze Meal
            </Link>
            <Link to="/progress" className="hover:text-foreground transition-colors">
              Progress
            </Link>
            <Link to="/auth" className="hover:text-foreground transition-colors">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}