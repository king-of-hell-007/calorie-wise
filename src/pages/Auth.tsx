import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase, DEFAULT_USER, isSupabaseConfigured } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowLeft, UserCheck, SlidersHorizontal } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function Auth() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState(isSupabaseConfigured ? '' : DEFAULT_USER.email);
  const [password, setPassword] = useState(isSupabaseConfigured ? '' : 'caloriewise123');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      toast({
        title: 'Credentials required',
        description: 'Please enter both your email address and password.',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) throw error;

      toast({
        title: 'Signed in',
        description: `Welcome back, ${data?.user?.email || trimmedEmail}.`,
      });

      navigate('/dashboard');
    } catch (error: any) {
      toast({
        title: 'Sign in failed',
        description: error.message || 'Unable to sign in. Please check your credentials.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || password.length < 6) {
      toast({
        title: 'Invalid registration details',
        description: 'Please provide a valid email and a password with at least 6 characters.',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/dashboard`,
        },
      });

      if (error) throw error;

      if (data?.session) {
        toast({
          title: 'Account ready',
          description: 'Your nutrition dashboard and targets have been initialized.',
        });
        navigate('/onboarding');
      } else {
        toast({
          title: 'Check your email',
          description: 'We sent a confirmation link to verify your new CalorieWise account.',
        });
      }
    } catch (error: any) {
      toast({
        title: 'Sign up failed',
        description: error.message || 'Unable to create account.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    if (isSupabaseConfigured) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: DEFAULT_USER.email,
        password: 'demo-password',
      });
      if (error) throw error;
      toast({
        title: 'Demo session active',
        description: 'Loaded 7 days of sample nutrition & macro logs.',
      });
      navigate('/dashboard');
    } catch (error: any) {
      toast({
        title: 'Could not load demo profile',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <div className="flex items-center gap-2">
            {!isSupabaseConfigured && (
              <Link
                to="/dashboard"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Skip to Dashboard →
              </Link>
            )}
            <ThemeToggle compact />
          </div>
        </div>

        <Card className="border border-border shadow-medium">
          <CardHeader className="space-y-1 pb-4">
            <CardTitle className="text-2xl font-bold">Access CalorieWise</CardTitle>
            <CardDescription>
              {isSupabaseConfigured
                ? 'Sign in or create an account to sync your meals, hydration, and streak milestones.'
                : 'Sign in with your email or explore immediately with the local preview profile.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <Tabs defaultValue="signin" className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="signin">Sign In</TabsTrigger>
                <TabsTrigger value="signup">Create Account</TabsTrigger>
              </TabsList>

              <TabsContent value="signin">
                <form onSubmit={handleSignIn} className="space-y-4 mt-4">
                  <div className="space-y-2">
                    <Label htmlFor="signin-email">Email address</Label>
                    <Input
                      id="signin-email"
                      type="email"
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      disabled={loading}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="signin-password">Password</Label>
                    <Input
                      id="signin-password"
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={loading}
                    />
                  </div>
                  <Button type="submit" className="w-full bg-primary hover:bg-primary/90 text-primary-foreground h-11 font-semibold" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Signing in...
                      </>
                    ) : (
                      'Sign In & Open Dashboard'
                    )}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="signup">
                <form onSubmit={handleSignUp} className="space-y-4 mt-4">
                  <div className="space-y-2">
                    <Label htmlFor="signup-email">Email address</Label>
                    <Input
                      id="signup-email"
                      type="email"
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      disabled={loading}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="signup-password">Password (6+ characters)</Label>
                    <Input
                      id="signup-password"
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      disabled={loading}
                    />
                  </div>
                  <Button type="submit" className="w-full bg-primary hover:bg-primary/90 text-primary-foreground h-11 font-semibold" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Creating account...
                      </>
                    ) : (
                      'Create Account & Enter App'
                    )}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>

            {!isSupabaseConfigured && (
              <>
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-border" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-card px-2 text-muted-foreground">Instant Preview Access</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDemoLogin}
                    disabled={loading}
                    className="w-full h-10 font-medium text-xs"
                  >
                    <UserCheck className="w-4 h-4 mr-2 text-primary" />
                    Enter Immediately with Demo Profile
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => navigate('/onboarding')}
                    disabled={loading}
                    className="w-full h-9 font-normal text-xs text-muted-foreground hover:text-foreground"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                    Custom BMR/TDEE Calibration Wizard
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
