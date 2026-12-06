import { AppState, Subject } from "@/types/exam";
import { supabase } from "@/integrations/supabase/client";
import {
  saveAppState as saveAppStateToCloud,
  saveHistoryEntryToCloud,
  saveStreakToCloud,
} from "@/services/hybridSyncService";
import { ensureNigerianAssessments } from "@/lib/nigerian-defaults";
import { localDayKey, withEffectiveStreak } from "@/lib/streak";
import { playNotificationSound } from "@/lib/sound";
import { mirrorToNative } from "@/lib/nativeStorage";

const STORAGE_KEY = "scoretarget_state";
const HISTORY_KEY = "scoretarget_history";
const STREAK_KEY  = "scoretarget_streak";

export interface HistoryEntry {
  id: string;
  date: string;
  subjectName: string;
  markType: "interro" | "dev" | "compo";
  value: number;
}

export interface StreakData {
  currentStreak: number;
  lastEntryDate: string | null;
  totalEntries: number;
  bestStreak: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getCurrentUserId(): string | null {
  // Synchronous read from the persisted session in localStorage
  try {
    const raw = localStorage.getItem(
      `sb-${import.meta.env.VITE_SUPABASE_PROJECT_ID}-auth-token`
    );
    if (raw) {
      const parsed = JSON.parse(raw);
      return parsed?.user?.id ?? null;
    }
  } catch {}
  return null;
}

// ─── App State ────────────────────────────────────────────────────────────────

let cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;

export function saveState(state: AppState) {
  const json = JSON.stringify(state);
  localStorage.setItem(STORAGE_KEY, json);
  void mirrorToNative(STORAGE_KEY, json);

  // Debounced cloud write (400ms) to eliminate slider/typing network lag
  if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    const userId = getCurrentUserId();
    if (userId) {
      saveAppStateToCloud(userId, state).catch((err) =>
        console.warn("Cloud state sync failed:", err)
      );
    }
  }, 400);
}

export function loadState(): AppState | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AppState;
    let migrated = false;

    // Migration: old class level names → short APC names
    const CLASS_MAPPINGS: Record<string, string> = {
      "6ème": "6ème", "5ème": "5ème", "4ème": "4ème", "3ème": "3ème",
      "Sixième": "6ème", "Cinquième": "5ème", "Quatrième": "4ème", "Troisième": "3ème",
      "Seconde": "2nde", "Première": "1ère", "Terminale": "Tle",
    };
    if (parsed.classLevel && CLASS_MAPPINGS[parsed.classLevel]) {
      parsed.classLevel = CLASS_MAPPINGS[parsed.classLevel];
      migrated = true;
    }
    // Migration: normalize old "results" / "done" step
    if ((parsed.step as string) === "results" || (parsed.step as string) === "done") {
      parsed.step = "marks";
      migrated = true;
    }
    // Migration: French/AEFE grading is no longer supported → APC
    const rawSystem = String(parsed.settings?.gradingSystem ?? "");
    if (rawSystem === "french" || rawSystem === "aefe") {
      parsed.settings = { ...parsed.settings, gradingSystem: "apc" };
      migrated = true;
    }
    // Migration: drop per-subject French class data (class average/min/max, appreciation)
    if (parsed.subjects?.some((subject) => "french" in subject)) {
      parsed.subjects = parsed.subjects.map(({ french: _french, ...rest }) => rest);
      migrated = true;
    }
    // Migration: targetMin from old targetAverage
    if (parsed.targetMin === undefined || parsed.targetMin === null) {
      parsed.targetMin = parsed.targetAverage ?? 16;
      migrated = true;
    }
    // Safety: reset malformed nigerianState
    if (parsed.nigerianState !== undefined) {
      const ns = parsed.nigerianState;
      if (!ns || !Array.isArray(ns.semesters)) {
        parsed.nigerianState = {
          semesters: [],
          cgpa: 0,
          classOfDegree: "Fail",
          targetCGPA: null,
          remainingCreditUnits: 0,
        };
        migrated = true;
      }
    }
    // Safety: ensure Nigerian subjects have customAssessments
    if (parsed.settings?.gradingSystem === "nigerian_university" && parsed.subjects) {
      const fixed = parsed.subjects.map(ensureNigerianAssessments);
      if (JSON.stringify(fixed) !== JSON.stringify(parsed.subjects)) {
        parsed.subjects = fixed;
        migrated = true;
      }
    }
    // Sync accent color from AppState to localStorage so ThemeContext picks it up
    if (parsed.settings?.accentColor) {
      localStorage.setItem("gostudy_accent", parsed.settings.accentColor);
    }

    // Only write back if something actually changed
    if (migrated) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    }

    return parsed;
  } catch (error) {
    console.error("loadState error:", error);
    return null;
  }
}

// ─── History ──────────────────────────────────────────────────────────────────

export function addHistoryEntry(entry: Omit<HistoryEntry, "id">) {
  const full: HistoryEntry = { ...entry, id: crypto.randomUUID() };
  const history = getHistory();
  history.push(full);
  const historyJson = JSON.stringify(history);
  localStorage.setItem(HISTORY_KEY, historyJson);
  void mirrorToNative(HISTORY_KEY, historyJson);
  updateStreak();
  playNotificationSound();

  // Fire-and-forget cloud write
  const userId = getCurrentUserId();
  if (userId) {
    saveHistoryEntryToCloud(userId, full).catch((err) =>
      console.warn("Cloud history sync failed:", err)
    );
  }
}

export function getHistory(): HistoryEntry[] {
  const raw = localStorage.getItem(HISTORY_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as HistoryEntry[];
  } catch {
    return [];
  }
}

// ─── Streak ───────────────────────────────────────────────────────────────────

function updateStreak() {
  const streak = getStreak();
  const today = localDayKey();

  if (streak.lastEntryDate === today) return;

  const yesterday = localDayKey(new Date(Date.now() - 86400000));

  if (streak.lastEntryDate === yesterday) {
    streak.currentStreak += 1;
  } else if (streak.lastEntryDate !== today) {
    streak.currentStreak = 1;
  }

  streak.lastEntryDate = today;
  streak.totalEntries += 1;
  streak.bestStreak = Math.max(streak.bestStreak, streak.currentStreak);

  const streakJson = JSON.stringify(streak);
  localStorage.setItem(STREAK_KEY, streakJson);
  void mirrorToNative(STREAK_KEY, streakJson);

  // Fire-and-forget cloud write — the local copy above is the source of truth.
  const userId = getCurrentUserId();
  if (userId) {
    saveStreakToCloud(userId, streak).catch((err) =>
      console.warn("Cloud streak sync failed:", err)
    );
  }
}

export function getStreak(): StreakData {
  const raw = localStorage.getItem(STREAK_KEY);
  if (!raw)
    return withEffectiveStreak({
      currentStreak: 0,
      lastEntryDate: null,
      totalEntries: 0,
      bestStreak: 0,
    });
  try {
    return withEffectiveStreak(JSON.parse(raw) as StreakData);
  } catch {
    return {
      currentStreak: 0,
      lastEntryDate: null,
      totalEntries: 0,
      bestStreak: 0,
    };
  }
}
