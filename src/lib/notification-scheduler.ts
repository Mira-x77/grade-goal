import { DayOfWeek, WeeklySchedule, ReminderSettings } from "@/types/schedule";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Capacitor } from "@capacitor/core";
import { t } from "@/lib/i18n";
import { loadScheduleState } from "@/lib/schedule-storage";

/** Android channel that carries the custom timetable alarm. */
export const REMINDER_CHANNEL_ID = "study-reminders-v1";
export const REMINDER_SOUND = "timetable_alarm.mp3";

/**
 * Android 8+ takes the sound from the notification channel, not from the
 * notification itself. Channels are immutable after creation, so a new
 * version gets a new channel id whenever the sound changes.
 */
async function ensureReminderChannel(): Promise<void> {
  if (Capacitor.getPlatform() !== "android") return;
  try {
    const { channels } = await LocalNotifications.listChannels();
    if (channels.some((channel) => channel.id === REMINDER_CHANNEL_ID)) return;

    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: t("reminderChannelName"),
      description: t("reminderChannelDesc"),
      sound: REMINDER_SOUND,
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch (error) {
    console.warn("Failed to create reminder channel:", error);
  }
}

const DAY_MAP: Record<number, DayOfWeek> = {
  1: "monday",
  2: "tuesday",
  3: "wednesday",
  4: "thursday",
  5: "friday",
};

const DAY_LABEL_KEYS: Record<DayOfWeek, keyof typeof import("@/lib/i18n").translations.en> = {
  monday: "monday",
  tuesday: "tuesday",
  wednesday: "wednesday",
  thursday: "thursday",
  friday: "friday",
};

function dayLabel(day: DayOfWeek): string {
  return t(DAY_LABEL_KEYS[day]);
}

function fillTemplate(template: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce(
    (text, [key, value]) => text.replace(new RegExp(`\\{${key}\\}`, "g"), value),
    template
  );
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    const result = await LocalNotifications.requestPermissions();
    return result.display === "granted";
  } catch (error) {
    console.error("Failed to request notification permission:", error);
    return false;
  }
}

export async function scheduleAllReminders(
  schedule: WeeklySchedule,
  settings: ReminderSettings
) {
  try {
    // Cancel all existing notifications first
    try {
      const pending = await LocalNotifications.getPending();
      if (pending.notifications.length > 0) {
        await LocalNotifications.cancel({
          notifications: pending.notifications.map((n) => ({ id: n.id })),
        });
      }
    } catch (cancelError) {
      console.error("Error cancelling notifications:", cancelError);
    }

    const notifications: Array<{
      id: number;
      title: string;
      body: string;
      schedule: { at: Date };
      sound?: string;
      channelId?: string;
    }> = [];
    let notificationId = 1000;

    await ensureReminderChannel();

    for (let weekOffset = 0; weekOffset < 4; weekOffset++) {
      for (let dayNum = 1; dayNum <= 5; dayNum++) {
        const day = DAY_MAP[dayNum];
        const subjects = schedule[day];

        if (!subjects || subjects.length === 0) continue;

        const subjectList = subjects.join(", ");
        const dayName = dayLabel(day);

        if (settings.eveningEnabled) {
          try {
            const eveningDayNum = dayNum === 1 ? 0 : dayNum - 1;
            const eveningDate = getNextOccurrence(eveningDayNum, settings.eveningTime);
            eveningDate.setDate(eveningDate.getDate() + weekOffset * 7);

            notifications.push({
              id: notificationId++,
              title: t("notifEveningTitle"),
              body: fillTemplate(t("notifEveningBody"), { day: dayName, subjects: subjectList }),
              schedule: { at: eveningDate },
              sound: REMINDER_SOUND,
              channelId: REMINDER_CHANNEL_ID,
            });
          } catch (err) {
            console.error(`Error creating evening notification for ${day}:`, err);
          }
        }

        if (settings.morningEnabled) {
          try {
            const morningDate = getNextOccurrence(dayNum, settings.morningTime);
            morningDate.setDate(morningDate.getDate() + weekOffset * 7);

            notifications.push({
              id: notificationId++,
              title: t("notifMorningTitle"),
              body: fillTemplate(t("notifMorningBody"), { day: dayName, subjects: subjectList }),
              schedule: { at: morningDate },
              sound: REMINDER_SOUND,
              channelId: REMINDER_CHANNEL_ID,
            });
          } catch (err) {
            console.error(`Error creating morning notification for ${day}:`, err);
          }
        }
      }
    }

    if (notifications.length === 0) return true;

    await LocalNotifications.schedule({ notifications });
    return true;
  } catch (error) {
    console.error("FATAL ERROR in scheduleAllReminders:", error);
    return false;
  }
}

/** Re-schedule reminders on app open so the rolling 4-week window stays fresh. */
export async function refreshRemindersIfNeeded(): Promise<void> {
  const state = loadScheduleState();
  if (!state.setupCompleted) return;

  const hasSubjects = Object.values(state.schedule).some((s) => s.length > 0);
  if (!hasSubjects) return;
  if (!state.reminderSettings.morningEnabled && !state.reminderSettings.eveningEnabled) return;

  const granted = await requestNotificationPermission();
  if (!granted) return;

  await scheduleAllReminders(state.schedule, state.reminderSettings);
}

function getNextOccurrence(dayOfWeek: number, time: string): Date {
  if (!time || !time.includes(":")) {
    throw new Error(`Invalid time format: ${time}`);
  }

  const timeParts = time.split(":");
  const hours = parseInt(timeParts[0], 10);
  const minutes = parseInt(timeParts[1], 10);

  if (isNaN(hours) || isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new Error(`Invalid time values: hours=${hours}, minutes=${minutes}`);
  }

  const now = new Date();
  const currentDay = now.getDay();

  let daysUntil = dayOfWeek - currentDay;

  if (daysUntil < 0) {
    daysUntil += 7;
  } else if (daysUntil === 0) {
    const targetTime = new Date(now);
    targetTime.setHours(hours, minutes, 0, 0);

    if (targetTime <= now) {
      daysUntil = 7;
    }
  }

  const targetDate = new Date(now);
  targetDate.setDate(now.getDate() + daysUntil);
  targetDate.setHours(hours, minutes, 0, 0);

  return targetDate;
}

export async function cancelAllReminders() {
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }
  } catch (error) {
    console.error("Failed to cancel notifications:", error);
  }
}

export async function getScheduledNotificationsCount(): Promise<number> {
  try {
    const pending = await LocalNotifications.getPending();
    return pending.notifications.length;
  } catch (error) {
    console.error("Failed to get pending notifications:", error);
    return 0;
  }
}
