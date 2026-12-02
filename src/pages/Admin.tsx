import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DesktopHeader, MobileNav } from "@/components/MobileNav";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  supabase,
  isSupabaseConfigured,
  supabaseConfigSummary,
  EXPECTED_SUPABASE_PROJECT_ID,
  EXPECTED_SUPABASE_URL,
} from "@/integrations/supabase/client";
import {
  ShieldCheck,
  Server,
  Database,
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { Link } from "react-router-dom";

type HealthResponse = {
  status: string;
  service: string;
  geminiConfigured: boolean;
  supabaseConfigured: boolean;
  retiredSupabaseDetected?: boolean;
  supabaseHost?: string | null;
  expectedSupabaseHost?: string;
  model: string;
  timestamp: string;
};

type DbCheckState = {
  checked: boolean;
  ok: boolean;
  badgeCount: number | null;
  errorMessage: string | null;
};

const Admin = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [dbCheck, setDbCheck] = useState<DbCheckState>({
    checked: false,
    ok: false,
    badgeCount: null,
    errorMessage: null,
  });
  const [checking, setChecking] = useState(true);

  const runDiagnostics = async () => {
    setChecking(true);
    setHealthError(null);

    try {
      const resp = await fetch("/api/health");
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as HealthResponse;
      setHealth(data);
    } catch (err: any) {
      setHealth(null);
      setHealthError(err?.message || "Unable to reach backend API");
    }

    try {
      const { count, error } = await supabase
        .from("badges")
        .select("id", { count: "exact", head: true });
      if (error) {
        setDbCheck({
          checked: true,
          ok: false,
          badgeCount: null,
          errorMessage: error.message,
        });
      } else {
        setDbCheck({
          checked: true,
          ok: true,
          badgeCount: typeof count === "number" ? count : null,
          errorMessage: null,
        });
      }
    } catch (err: any) {
      setDbCheck({
        checked: true,
        ok: false,
        badgeCount: null,
        errorMessage: err?.message || "Database check failed",
      });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    runDiagnostics();
  }, []);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background pb-20 md:pb-12">
      <DesktopHeader />

      <div className="md:hidden sticky top-0 z-30 bg-card/90 backdrop-blur-md border-b border-border px-4 h-14 flex items-center justify-between gap-2">
        <span className="text-base font-bold tracking-tight text-foreground truncate">Backend & Supabase</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeToggle compact />
          <Link to="/profile">
            <Button variant="ghost" size="sm" className="h-8 px-2 text-xs">
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              Profile
            </Button>
          </Link>
        </div>
      </div>

      <main className="max-w-4xl w-full mx-auto px-4 md:px-8 pt-6 md:pt-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Backend & Database Integration</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground mt-1">
              CalorieWise Backend & Supabase Status
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={runDiagnostics}
              disabled={checking}
              className="h-9 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${checking ? "animate-spin" : ""}`} />
              Re-check
            </Button>
            <Link to="/profile" className="hidden md:inline-flex">
              <Button variant="outline" size="sm" className="h-9 text-xs">
                Back to Profile
              </Button>
            </Link>
          </div>
        </div>

        {/* Supabase Integration Card */}
        <Card className="border border-border shadow-soft overflow-hidden">
          <CardHeader className="pb-3 border-b border-border">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Database className="h-4 w-4 text-primary shrink-0" />
              Supabase Persistence & Auth
            </CardTitle>
            <CardDescription className="text-xs">
              Database connection, row-level security schema, and Edge Function bridge
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {(supabaseConfigSummary.retiredProjectDetected || health?.retiredSupabaseDetected) && (
              <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/40">
                <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1.5 text-xs min-w-0">
                  <p className="font-semibold text-foreground">
                    Update Environment Secrets to Live Supabase Project ({EXPECTED_SUPABASE_PROJECT_ID})
                  </p>
                  <p className="text-muted-foreground leading-relaxed">
                    The preview container still has the retired project URL in its environment secrets, so CalorieWise
                    safely switched to local preview persistence to prevent network errors. Your codebase config
                    (<code className="font-mono">supabase/config.toml</code>) and SQL migrations already target{" "}
                    <code className="font-mono">{EXPECTED_SUPABASE_PROJECT_ID}</code>. Update these 3 environment
                    variables in AI Studio Secrets to connect live immediately:
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground font-mono text-[11px] break-all">
                    <li>VITE_SUPABASE_URL={EXPECTED_SUPABASE_URL}</li>
                    <li>VITE_SUPABASE_PROJECT_ID={EXPECTED_SUPABASE_PROJECT_ID}</li>
                    <li>VITE_SUPABASE_PUBLISHABLE_KEY=&lt;your {EXPECTED_SUPABASE_PROJECT_ID} publishable/anon key&gt;</li>
                  </ul>
                  <p className="text-muted-foreground leading-relaxed pt-0.5">
                    Then run{" "}
                    <code className="font-mono">
                      supabase/migrations/20261202000000_hydration_milestones_and_rls_hardening.sql
                    </code>{" "}
                    in the Supabase SQL Editor to add hydration tables, dark-mode theme persistence, and fix the
                    unrestricted RLS warning on <code className="font-mono">meal_plans</code>.
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-start gap-3 p-4 rounded-xl bg-secondary/50 border border-border">
              {dbCheck.ok ? (
                <CheckCircle2 className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 text-xs min-w-0">
                <p className="font-semibold text-foreground">
                  {isSupabaseConfigured
                    ? `Connected to Hosted Supabase (${supabaseConfigSummary.urlHost || "configured"})`
                    : "Local Preview Persistence Active (Supabase Ready)"}
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  {isSupabaseConfigured
                    ? dbCheck.ok
                      ? `Live query succeeded (${dbCheck.badgeCount ?? 0} milestone definitions available). Profiles, meal entries, water logs, meal plans, theme preferences, and badges sync directly with Supabase.`
                      : /failed to fetch|network|resolve/i.test(dbCheck.errorMessage || "")
                      ? "Could not reach the configured Supabase host from this browser session. Verify your Supabase project is active (unpaused) and check your VITE_SUPABASE_URL."
                      : `Connected client reported: ${dbCheck.errorMessage || "Unable to query tables. Verify migrations in /supabase/migrations are applied."}`
                    : `Local browser persistence is active (${dbCheck.badgeCount ?? 11} milestones loaded) so every feature works smoothly right now. Once VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY point to ${EXPECTED_SUPABASE_PROJECT_ID}, all queries connect directly to your hosted Supabase PostgreSQL backend.`}
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Target Supabase Project</p>
                <p className="font-semibold font-mono text-foreground mt-1 truncate">
                  {EXPECTED_SUPABASE_PROJECT_ID}
                </p>
              </div>
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Tables & RLS</p>
                <p className="font-semibold text-foreground mt-1">
                  profiles, meals, water_logs, meal_plans, badges
                </p>
              </div>
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Edge Functions</p>
                <p className="font-semibold text-foreground mt-1">
                  check-badges & analyze-nutrition
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Express API & Vision Pipeline Card */}
        <Card className="border border-border shadow-soft overflow-hidden">
          <CardHeader className="pb-3 border-b border-border">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Server className="h-4 w-4 text-primary shrink-0" />
              Server-Side Vision & Barcode API
            </CardTitle>
            <CardDescription className="text-xs">
              Meal photographs and packaged UPC barcode lookups are routed through server endpoints
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-secondary/50 border border-border">
              <ShieldCheck className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs min-w-0">
                <p className="font-semibold text-foreground">
                  {health?.status === "ok"
                    ? "Backend API Reachable (/api/health OK)"
                    : healthError
                    ? `API Check Warning: ${healthError}`
                    : "Checking server health..."}
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Plate scans route to <code className="font-mono">/api/analyze-nutrition</code> (model:{" "}
                  <code className="font-mono">{health?.model || "gemini-4-hydrogen"}</code>) and numeric UPC
                  lookups route through <code className="font-mono">/api/barcode/:code</code> with input
                  validation.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Gemini Vision Key</p>
                <p className="font-semibold text-foreground mt-1">
                  {health?.geminiConfigured ? "Configured on Server" : "Fallback Analyzer Ready"}
                </p>
              </div>
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Barcode Proxy</p>
                <p className="font-semibold text-foreground mt-1">/api/barcode/:code (8–14 digits)</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Portion Quantification</p>
                <p className="font-semibold text-foreground mt-1">Grams, macros & swap tips</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </main>

      <MobileNav />
    </div>
  );
};

export default Admin;

