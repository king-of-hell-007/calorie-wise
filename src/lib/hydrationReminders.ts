import { supabase, resolveCurrentUserId, isSupabaseConfigured } from '@/integrations/supabase/client';
import { startOfDay, endOfDay } from 'date-fns';

export type HydrationReminderSettings = {
  enabled: boolean;
  intervalMinutes: 30 | 60 | 90 | 120;
  startHour: number; // 0 - 23
  endHour: number; // 0 - 23
  browserPushEnabled: boolean;
  defaultAmountMl: number;
  lastReminderAt: string | null;
  snoozedUntil: string | null;
};

const STORAGE_KEY = 'cw_hydration_reminder_settings_v1';

export const DEFAULT_REMINDER_SETTINGS: HydrationReminderSettings = {
  enabled: true,
  intervalMinutes: 60,
  startHour: 8,
  endHour: 22,
  browserPushEnabled: false,
  defaultAmountMl: 250,
  lastReminderAt: null,
  snoozedUntil: null,
};

export function getHydrationReminderSettings(): HydrationReminderSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_REMINDER_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_REMINDER_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_REMINDER_SETTINGS };
  }
}

export function saveHydrationReminderSettings(
  partial: Partial<HydrationReminderSettings>
): HydrationReminderSettings {
  const current = getHydrationReminderSettings();
  const updated: HydrationReminderSettings = {
    ...current,
    ...partial,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent('cw:reminder-settings-updated', { detail: updated })
  );

  // Best-effort background sync to Supabase when connected and authenticated
  if (isSupabaseConfigured) {
    resolveCurrentUserId()
      .then((userId) => {
        if (!userId) return;
        return supabase.from('hydration_reminder_settings').upsert(
          {
            user_id: userId,
            enabled: updated.enabled,
            interval_minutes: updated.intervalMinutes,
            start_hour: updated.startHour,
            end_hour: updated.endHour,
            browser_push_enabled: updated.browserPushEnabled,
            default_amount_ml: updated.defaultAmountMl,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );
      })
      .catch(() => {
        // local storage remains authoritative if table migration isn't applied yet
      });
  }

  return updated;
}

export function notifyWaterLogUpdated() {
  window.dispatchEvent(new CustomEvent('cw:water-updated'));
}

export function triggerImmediateHydrationReminder(customMessage?: string) {
  window.dispatchEvent(
    new CustomEvent('cw:trigger-water-reminder', {
      detail: { customMessage, manual: true },
    })
  );
}

export async function getTodayHydrationSnapshot(): Promise<{
  userId: string;
  todayWaterMl: number;
  waterGoalMl: number;
  remainingMl: number;
  progressPct: number;
  lastDrinkAt: string | null;
}> {
  const userId = await resolveCurrentUserId();
  if (!userId) {
    return {
      userId: '',
      todayWaterMl: 0,
      waterGoalMl: 2500,
      remainingMl: 2500,
      progressPct: 0,
      lastDrinkAt: null,
    };
  }

  const { data: profileData } = await supabase
    .from('profiles')
    .select('water_goal_ml')
    .eq('id', userId)
    .maybeSingle();

  const waterGoalMl = Math.max(Number(profileData?.water_goal_ml) || 2500, 500);

  const now = new Date();
  const dayStartIso = startOfDay(now).toISOString();
  const dayEndIso = endOfDay(now).toISOString();

  const { data: waterData } = await supabase
    .from('water_logs')
    .select('amount_ml, created_at')
    .eq('user_id', userId)
    .gte('created_at', dayStartIso)
    .lte('created_at', dayEndIso)
    .order('created_at', { ascending: false });

  const entries = (waterData || []) as Array<{ amount_ml: number; created_at: string }>;
  const todayWaterMl = entries.reduce((sum, item) => sum + (Number(item.amount_ml) || 0), 0);
  const remainingMl = Math.max(waterGoalMl - todayWaterMl, 0);
  const progressPct = Math.min(Math.round((todayWaterMl / waterGoalMl) * 100), 100);
  const lastDrinkAt = entries.length > 0 ? entries[0].created_at : null;

  return {
    userId,
    todayWaterMl,
    waterGoalMl,
    remainingMl,
    progressPct,
    lastDrinkAt,
  };
}

export async function logWaterFromReminder(
  amountMl: number,
  label = `Reminder Quick Log (${amountMl}ml)`
): Promise<{
  todayWaterMl: number;
  waterGoalMl: number;
  remainingMl: number;
  newlyUnlockedBadges: Array<{ name: string; points: number }>;
}> {
  const userId = await resolveCurrentUserId();
  if (!userId) {
    throw new Error('Please sign in to log water intake.');
  }

  const { error: insertError } = await supabase.from('water_logs').insert({
    user_id: userId,
    amount_ml: amountMl,
    label,
    created_at: new Date().toISOString(),
  });

  if (insertError) {
    throw insertError;
  }

  // Reset snooze & update lastReminderAt so we don't immediately nag after logging water
  saveHydrationReminderSettings({
    lastReminderAt: new Date().toISOString(),
    snoozedUntil: null,
  });

  let newlyUnlockedBadges: Array<{ name: string; points: number }> = [];
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    const { data: badgeRes } = await supabase.functions.invoke('check-badges', {
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    });
    if (badgeRes?.newlyUnlocked?.length > 0) {
      newlyUnlockedBadges = badgeRes.newlyUnlocked;
    }
  }

  const snapshot = await getTodayHydrationSnapshot();
  notifyWaterLogUpdated();

  return {
    todayWaterMl: snapshot.todayWaterMl,
    waterGoalMl: snapshot.waterGoalMl,
    remainingMl: snapshot.remainingMl,
    newlyUnlockedBadges,
  };
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    saveHydrationReminderSettings({ browserPushEnabled: true });
    return 'granted';
  }
  try {
    const permission = await Notification.requestPermission();
    saveHydrationReminderSettings({
      browserPushEnabled: permission === 'granted',
    });
    return permission;
  } catch {
    return 'denied';
  }
}

export function sendBrowserPushNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, {
      body,
      tag: 'caloriewise-hydration-reminder',
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Ignore errors in restricted iframe contexts where native Notification constructor may be blocked
  }
}

export function getNextReminderLabel(
  settings: HydrationReminderSettings,
  lastDrinkAt: string | null
): string {
  if (!settings.enabled) return 'Paused';

  const now = new Date();
  if (settings.snoozedUntil) {
    const snoozeDate = new Date(settings.snoozedUntil);
    if (snoozeDate.getTime() > now.getTime()) {
      const diffMins = Math.max(1, Math.ceil((snoozeDate.getTime() - now.getTime()) / 60000));
      return `Snoozed (${diffMins}m)`;
    }
  }

  const baseIso =
    lastDrinkAt && settings.lastReminderAt
      ? new Date(lastDrinkAt) > new Date(settings.lastReminderAt)
        ? lastDrinkAt
        : settings.lastReminderAt
      : lastDrinkAt || settings.lastReminderAt;

  if (!baseIso) {
    return `Every ${settings.intervalMinutes}m`;
  }

  const nextTime = new Date(new Date(baseIso).getTime() + settings.intervalMinutes * 60000);
  const diffMins = Math.ceil((nextTime.getTime() - now.getTime()) / 60000);
  if (diffMins <= 0) {
    return 'Due now';
  }
  return `In ${diffMins}m`;
}
