import type { PodcastProgress } from "@/types/podcast";

export const PODCAST_PROGRESS_KEY = "gostudy_podcast_progress_v1";

export type PodcastProgressMap = Record<string, PodcastProgress>;

export function readPodcastProgress(): PodcastProgressMap {
  try {
    const raw = localStorage.getItem(PODCAST_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PodcastProgressMap;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    return {};
  }
}

export function writePodcastProgress(map: PodcastProgressMap): void {
  try {
    localStorage.setItem(PODCAST_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable or full — progress just won't persist */
  }
}

export function isEpisodeInProgress(
  progress: PodcastProgress | undefined,
): progress is PodcastProgress {
  if (!progress || progress.completed) return false;
  if (progress.position < 3) return false;
  if (progress.duration > 0 && progress.position >= progress.duration - 4) {
    return false;
  }
  return true;
}

export function sortInProgress(
  episodes: { id: string }[],
  map: PodcastProgressMap,
): { id: string }[] {
  return episodes
    .filter((episode) => isEpisodeInProgress(map[episode.id]))
    .sort((a, b) => {
      const ta = map[a.id]?.updatedAt ?? "";
      const tb = map[b.id]?.updatedAt ?? "";
      return tb.localeCompare(ta);
    });
}
