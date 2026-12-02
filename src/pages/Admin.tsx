import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DesktopHeader, MobileNav } from "@/components/MobileNav";
import { ShieldCheck, Server, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

const Admin = () => {
  return (
    <div className="min-h-screen bg-background pb-20 md:pb-12">
      <DesktopHeader />

      <div className="md:hidden sticky top-0 z-30 bg-card/90 backdrop-blur-md border-b border-border px-4 h-14 flex items-center justify-between">
        <span className="text-base font-bold tracking-tight text-foreground">System Status</span>
        <Link to="/profile">
          <Button variant="ghost" size="sm" className="h-8 px-2 text-xs">
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Profile
          </Button>
        </Link>
      </div>

      <main className="max-w-4xl mx-auto px-4 md:px-8 pt-6 md:pt-8 space-y-6">
        <div className="flex items-center justify-between border-b border-border pb-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Backend Configuration</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground mt-1">
              AI Nutrition Engine Status
            </h1>
          </div>
          <Link to="/profile" className="hidden md:inline-flex">
            <Button variant="outline" size="sm" className="h-9 text-xs">
              Back to Profile
            </Button>
          </Link>
        </div>

        <Card className="border border-border shadow-soft">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" />
              Server-Side Vision Pipeline
            </CardTitle>
            <CardDescription className="text-xs">
              Meal photographs are processed on the backend server via structured JSON schema validation
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-secondary/50 border border-border">
              <ShieldCheck className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-foreground">Managed Server Endpoint Active</p>
                <p className="text-muted-foreground leading-relaxed">
                  Requests from the Meal Analyzer are routed to <code className="font-mono">/api/analyze-nutrition</code> using the server-configured Gemini vision model.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4 pt-2 text-xs">
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Portion Quantification</p>
                <p className="font-semibold text-foreground mt-1">Per-item gram weight + error %</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Macronutrient Schema</p>
                <p className="font-semibold text-foreground mt-1">Calories, Protein, Carbs, Fat</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border bg-card">
                <p className="text-muted-foreground">Dietary Guidance</p>
                <p className="font-semibold text-foreground mt-1">Automated swap recommendations</p>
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
