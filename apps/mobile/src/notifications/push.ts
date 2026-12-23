import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';

import { api } from '@/lib/supabase';

type Module = typeof import('expo-notifications');

export type PushStatus = 'unavailable' | 'undetermined' | 'denied' | 'granted';
export type PushResult = { status: 'on' } | { status: 'denied' } | { status: 'unavailable'; reason: string };

let loaded: Module | null | undefined;

/**
 * The native module is missing from phone builds made before alerts existed, so load it on demand and treat a
 * failure as "alerts aren't available here" rather than crashing the app.
 */
export function notificationsModule(): Module | null {
  if (loaded !== undefined) return loaded;
  // Metro reports a missing native module as a fatal error even inside try/catch, so check first.
  if (!requireOptionalNativeModule('ExpoPushTokenManager')) {
    loaded = null;
    return loaded;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loaded = require('expo-notifications') as Module;
  } catch {
    loaded = null;
  }
  return loaded;
}

/** Applies the foreground behaviour: live updates already show new things, so no banner while the app is open. */
export function configureForeground() {
  try {
    notificationsModule()?.setNotificationHandler({
      handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: true }),
    });
  } catch {
    // Alerts are optional; nothing else depends on this.
  }
}

export async function pushStatus(): Promise<PushStatus> {
  const notifications = notificationsModule();
  if (!notifications) return 'unavailable';
  try {
    const { status } = await notifications.getPermissionsAsync();
    return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
  } catch {
    return 'unavailable';
  }
}

async function deviceToken(notifications: Module): Promise<string> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('Alerts need an Expo project id, which this build does not have.');
  return (await notifications.getExpoPushTokenAsync({ projectId })).data;
}

/** Asks permission if needed (only ever called from a tap), then registers this phone for alerts. */
export async function enablePush(): Promise<PushResult> {
  const notifications = notificationsModule();
  if (!notifications) return { status: 'unavailable', reason: 'This build of the app can’t show alerts yet.' };
  try {
    let { status } = await notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return { status: 'denied' };
    await api.registerDevice(await deviceToken(notifications));
    return { status: 'on' };
  } catch (error) {
    return { status: 'unavailable', reason: error instanceof Error ? error.message : 'Alerts couldn’t be turned on.' };
  }
}

/** Re-registers on launch when permission was already given, since tokens can change and move between accounts. */
export async function syncPush(): Promise<void> {
  const notifications = notificationsModule();
  if (!notifications || (await pushStatus()) !== 'granted') return;
  try {
    await api.registerDevice(await deviceToken(notifications));
  } catch {
    // Try again next launch.
  }
}

/** Forgets this phone for the signed-in account. Best effort: a failure must not block signing out. */
export async function forgetPush(): Promise<void> {
  const notifications = notificationsModule();
  if (!notifications || (await pushStatus()) !== 'granted') return;
  try {
    await api.unregisterDevice(await deviceToken(notifications));
  } catch {
    // The server also moves a token to whoever registers it next.
  }
}
