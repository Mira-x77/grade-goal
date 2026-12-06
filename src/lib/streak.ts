/**
 * Local-first streak helpers.
 *
 * A study streak means "a day where at least one mark was recorded".
 * Everything here is pure and runs on the device — no server required.
 */

export interface StreakLike {
  currentStreak: number;
  lastEntryDate: string | null;
  totalEntries: number;
  bestStreak: number;
}

const DAY_MS = 86_400_000;

/** Local calendar day key (YYYY-MM-DD), not UTC. */
export function localDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** A streak survives until a full day is skipped. */
export function isStreakAlive(streak: StreakLike, now: Date = new Date()): boolean {
  if (!streak.lastEntryDate) return false;
  const today = localDayKey(now);
  const yesterday = localDayKey(new Date(now.getTime() - DAY_MS));
  return streak.lastEntryDate === today || streak.lastEntryDate === yesterday;
}

/** Show 0 once a day has been skipped, without rewriting storage. */
export function withEffectiveStreak<T extends StreakLike>(
  streak: T,
  now: Date = new Date(),
): T {
  return isStreakAlive(streak, now) ? streak : { ...streak, currentStreak: 0 };
}

/**
 * Reconcile the device copy with a cloud copy.
 * The most recent day wins; best streak and total days keep the higher value.
 */
export function mergeStreaks<T extends StreakLike>(local: T, cloud: T): T {
  const localDay = local.lastEntryDate;
  const cloudDay = cloud.lastEntryDate;

  let winner = local;
  if (!localDay) {
    winner = cloud;
  } else if (cloudDay && cloudDay > localDay) {
    winner = cloud;
  } else if (cloudDay && cloudDay === localDay && cloud.currentStreak > local.currentStreak) {
    winner = cloud;
  }

  return {
    ...winner,
    currentStreak: winner.currentStreak,
    lastEntryDate: winner.lastEntryDate,
    totalEntries: Math.max(local.totalEntries || 0, cloud.totalEntries || 0),
    bestStreak: Math.max(
      local.bestStreak || 0,
      cloud.bestStreak || 0,
      winner.currentStreak,
    ),
  };
}
