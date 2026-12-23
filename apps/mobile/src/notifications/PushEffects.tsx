import type { NotificationResponse } from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { configureForeground, notificationsModule, syncPush } from './push';
import { pushDestination } from './rules';

/** Registers this phone for alerts (if already allowed) and opens the right list when an alert is tapped. */
export function PushEffects() {
  const router = useRouter();

  useEffect(() => {
    configureForeground();
    void syncPush();
  }, []);

  useEffect(() => {
    const notifications = notificationsModule();
    if (!notifications) return;
    try {
      const open = (response: NotificationResponse) => {
        const href = pushDestination(response.notification.request.content.data);
        if (!href) return;
        router.push(href);
        notifications.clearLastNotificationResponse();
      };
      // The alert that launched the app, then any tapped while it runs.
      const launch = notifications.getLastNotificationResponse();
      if (launch) open(launch);
      const subscription = notifications.addNotificationResponseReceivedListener(open);
      return () => subscription.remove();
    } catch {
      return undefined;
    }
  }, [router]);

  return null;
}
