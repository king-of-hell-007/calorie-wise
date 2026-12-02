import { useEffect, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { Droplets, Bell, X, Clock, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { resolveCurrentUserId } from '@/integrations/supabase/client';
import {
  getHydrationReminderSettings,
  saveHydrationReminderSettings,
  getTodayHydrationSnapshot,
  logWaterFromReminder,
  sendBrowserPushNotification,
  HydrationReminderSettings,
} from '@/lib/hydrationReminders';

type ActivePromptState = {
  visible: boolean;
  todayWaterMl: number;
  waterGoalMl: number;
  remainingMl: number;
  progressPct: number;
  message: string;
};

export function HydrationReminderHost() {
  const location = useLocation();
  const { toast } = useToast();
  const [settings, setSettings] = useState<HydrationReminderSettings>(() =>
    getHydrationReminderSettings()
  );
  const [prompt, setPrompt] = useState<ActivePromptState | null>(null);
  const [loggingAmount, setLoggingAmount] = useState<number | null>(null);

  const isAuthOrLanding =
    location.pathname === '/' ||
    location.pathname === '/auth' ||
    location.pathname === '/onboarding' ||
    location.pathname === '/admin';

  const showHydrationReminder = useCallback(
    async (options?: { manual?: boolean; customMessage?: string }) => {
      const userId = await resolveCurrentUserId();
      if (!userId) return;

      const currentSettings = getHydrationReminderSettings();
      if (!options?.manual && !currentSettings.enabled) return;

      const snapshot = await getTodayHydrationSnapshot();
      // If not manual and user already hit 100% of daily water goal, don't nag
      if (!options?.manual && snapshot.remainingMl <= 0) {
        return;
      }

      const defaultMsg =
        snapshot.remainingMl > 0
          ? `You're at ${snapshot.todayWaterMl} / ${snapshot.waterGoalMl} ml today (${snapshot.remainingMl} ml left to reach your daily hydration target).`
          : `Daily hydration target achieved (${snapshot.todayWaterMl} / ${snapshot.waterGoalMl} ml)! Keep up your streak.`;

      const message = options?.customMessage || defaultMsg;

      saveHydrationReminderSettings({
        lastReminderAt: new Date().toISOString(),
      });

      setPrompt({
        visible: true,
        todayWaterMl: snapshot.todayWaterMl,
        waterGoalMl: snapshot.waterGoalMl,
        remainingMl: snapshot.remainingMl,
        progressPct: snapshot.progressPct,
        message,
      });

      if (currentSettings.browserPushEnabled) {
        sendBrowserPushNotification(
          'Time to Hydrate · CalorieWise',
          `${snapshot.todayWaterMl}/${snapshot.waterGoalMl} ml logged today. Drink a 250ml glass of water to stay on track!`
        );
      }
    },
    []
  );

  // Sync settings and listen for manual reminder triggers or water updates
  useEffect(() => {
    const handleSettingsChange = (e: Event) => {
      const custom = e as CustomEvent<HydrationReminderSettings>;
      if (custom.detail) {
        setSettings(custom.detail);
      } else {
        setSettings(getHydrationReminderSettings());
      }
    };

    const handleManualTrigger = (e: Event) => {
      const custom = e as CustomEvent<{ customMessage?: string; manual?: boolean }>;
      showHydrationReminder({
        manual: true,
        customMessage: custom.detail?.customMessage,
      });
    };

    const handleWaterUpdated = async () => {
      if (prompt?.visible) {
        const snapshot = await getTodayHydrationSnapshot();
        setPrompt((prev) =>
          prev
            ? {
                ...prev,
                todayWaterMl: snapshot.todayWaterMl,
                waterGoalMl: snapshot.waterGoalMl,
                remainingMl: snapshot.remainingMl,
                progressPct: snapshot.progressPct,
              }
            : null
        );
      }
    };

    window.addEventListener('cw:reminder-settings-updated', handleSettingsChange);
    window.addEventListener('cw:trigger-water-reminder', handleManualTrigger);
    window.addEventListener('cw:water-updated', handleWaterUpdated);

    return () => {
      window.removeEventListener('cw:reminder-settings-updated', handleSettingsChange);
      window.removeEventListener('cw:trigger-water-reminder', handleManualTrigger);
      window.removeEventListener('cw:water-updated', handleWaterUpdated);
    };
  }, [prompt?.visible, showHydrationReminder]);

  // Periodic background check for scheduled hydration reminders
  useEffect(() => {
    if (isAuthOrLanding) return;

    const evaluateSchedule = async () => {
      const userId = await resolveCurrentUserId();
      if (!userId) return;

      const current = getHydrationReminderSettings();
      if (!current.enabled) return;

      const now = new Date();
      const currentHour = now.getHours();

      // Check active window
      const withinWindow =
        current.startHour <= current.endHour
          ? currentHour >= current.startHour && currentHour <= current.endHour
          : currentHour >= current.startHour || currentHour <= current.endHour;

      if (!withinWindow) return;

      // Check snooze
      if (current.snoozedUntil) {
        const snoozeUntilMs = new Date(current.snoozedUntil).getTime();
        if (now.getTime() < snoozeUntilMs) return;
      }

      const snapshot = await getTodayHydrationSnapshot();
      if (snapshot.remainingMl <= 0) return;

      const lastDrinkMs = snapshot.lastDrinkAt ? new Date(snapshot.lastDrinkAt).getTime() : 0;
      const lastRemMs = current.lastReminderAt ? new Date(current.lastReminderAt).getTime() : 0;
      const mostRecentActivityMs = Math.max(lastDrinkMs, lastRemMs);

      const intervalMs = current.intervalMinutes * 60 * 1000;
      if (mostRecentActivityMs === 0 || now.getTime() - mostRecentActivityMs >= intervalMs) {
        showHydrationReminder({ manual: false });
      }
    };

    // Initial check shortly after entering dashboard/app so users behind on water get a helpful nudge
    const initialTimer = window.setTimeout(() => {
      evaluateSchedule();
    }, 3500);

    const intervalTimer = window.setInterval(() => {
      evaluateSchedule();
    }, 30000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalTimer);
    };
  }, [isAuthOrLanding, settings.enabled, settings.intervalMinutes, showHydrationReminder]);

  const handleQuickLogWater = async (amountMl: number) => {
    setLoggingAmount(amountMl);
    try {
      const result = await logWaterFromReminder(
        amountMl,
        `Hydration Reminder (+${amountMl}ml)`
      );

      toast({
        title: `Logged +${amountMl} ml water`,
        description:
          result.remainingMl > 0
            ? `Today's total: ${result.todayWaterMl} / ${result.waterGoalMl} ml (${result.remainingMl} ml left).`
            : `Daily hydration goal achieved (${result.todayWaterMl} / ${result.waterGoalMl} ml)!`,
      });

      if (result.newlyUnlockedBadges.length > 0) {
        for (const badge of result.newlyUnlockedBadges) {
          toast({
            title: `Milestone Unlocked: ${badge.name}`,
            description: `+${badge.points} pts credited to your ledger!`,
          });
        }
      }

      setPrompt(null);
    } catch (error: any) {
      toast({
        title: 'Could not log water',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setLoggingAmount(null);
    }
  };

  const handleSnooze = (minutes: number) => {
    const snoozeUntil = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    saveHydrationReminderSettings({
      snoozedUntil: snoozeUntil,
      lastReminderAt: new Date().toISOString(),
    });
    setPrompt(null);
    toast({
      title: `Hydration reminder snoozed`,
      description: `We'll remind you again in ${minutes} minutes.`,
    });
  };

  if (isAuthOrLanding || !prompt?.visible) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 right-3 left-3 sm:left-auto sm:right-5 sm:w-[380px] z-50 animate-in fade-in slide-in-from-bottom-4 duration-200"
    >
      <div className="rounded-xl border border-blue-600/35 bg-card/95 backdrop-blur-md shadow-lg p-4 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-600/10 text-blue-600 flex items-center justify-center shrink-0">
              <Droplets className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-foreground">
                  Hydration Check-In
                </span>
                <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-blue-600/10 text-blue-600 font-semibold">
                  {prompt.progressPct}%
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground font-mono tabular-nums truncate">
                {prompt.todayWaterMl} / {prompt.waterGoalMl} ml logged today
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPrompt(null)}
            aria-label="Dismiss hydration reminder"
            className="p-1 text-muted-foreground hover:text-foreground rounded-md transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          {prompt.message}
        </p>

        {/* Progress Bar */}
        <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all duration-300 rounded-full"
            style={{ width: `${prompt.progressPct}%` }}
          />
        </div>

        {/* Integrated 1-Click Water Logging Actions */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <Button
            type="button"
            size="sm"
            disabled={loggingAmount !== null}
            onClick={() => handleQuickLogWater(250)}
            className="flex-1 h-8 text-xs font-mono tabular-nums bg-blue-600 hover:bg-blue-700 text-white px-2.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5 mr-1 shrink-0" />
            {loggingAmount === 250 ? 'Logging...' : '+250 ml'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loggingAmount !== null}
            onClick={() => handleQuickLogWater(500)}
            className="flex-1 h-8 text-xs font-mono tabular-nums border-blue-600/35 text-blue-600 hover:bg-blue-600/10 px-2.5"
          >
            <Droplets className="w-3.5 h-3.5 mr-1 shrink-0" />
            {loggingAmount === 500 ? 'Logging...' : '+500 ml'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={loggingAmount !== null}
            onClick={() => handleSnooze(30)}
            className="h-8 text-xs text-muted-foreground hover:text-foreground px-2"
            title="Snooze for 30 minutes"
          >
            <Clock className="w-3.5 h-3.5 mr-1 shrink-0" />
            30m
          </Button>
        </div>

        <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-1 border-t border-border/60">
          <span className="flex items-center gap-1">
            <Bell className="w-3 h-3 text-blue-600" />
            Every {settings.intervalMinutes}m ({settings.startHour}:00–{settings.endHour}:00)
          </span>
          <button
            type="button"
            onClick={() => {
              saveHydrationReminderSettings({ enabled: false });
              setPrompt(null);
              toast({
                title: 'Hydration reminders paused',
                description: 'You can re-enable reminders anytime from Overview or Profile.',
              });
            }}
            className="hover:underline text-muted-foreground hover:text-foreground"
          >
            Pause reminders
          </button>
        </div>
      </div>
    </div>
  );
}
