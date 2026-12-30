// TRIAL: a reminder on this phone some hours before a plan. Real reminders for everyone come from the server later.
import { notificationsModule } from '@/notifications/push';
import { remindAt, reminderWord, type Slot } from './plan';

/** Schedules it when alerts are on and the time hasn't passed. Says whether it did. */
export async function remindMe(title: string, slot: Slot, hours: number): Promise<boolean> {
  const at = remindAt(slot, hours);
  const notifications = notificationsModule();
  if (!at || !notifications) return false;
  try {
    const { status } = await notifications.getPermissionsAsync();
    if (status !== 'granted') return false;
    await notifications.scheduleNotificationAsync({
      content: { title, body: `Starts in ${reminderWord(hours)}` },
      trigger: { type: notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
    return true;
  } catch {
    return false;
  }
}
