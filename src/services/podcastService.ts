import type { PodcastEpisode } from "@/types/podcast";
import { STARTER_PODCASTS } from "@/data/starter-podcasts";
import { fetchStaticPodcastRows } from "./staticCatalog";

const CATALOG_CACHE_KEY = "gostudy_podcasts_catalog_v1";

function normalizeEpisode(row: Partial<PodcastEpisode>): PodcastEpisode | null {
  if (!row || !row.id || !row.title || !row.audio_url) return null;
  const source = row as Partial<PodcastEpisode>;
  return {
    id: String(source.id),
    title: String(source.title).trim(),
    description: String(source.description ?? "").trim(),
    subject: String(source.subject ?? "Podcast").trim(),
    author: String(source.author ?? "Go Study").trim(),
    system: String(source.system ?? "apc").trim() || "apc",
    class_level: source.class_level ? String(source.class_level) : null,
    class_levels: Array.isArray(source.class_levels)
      ? source.class_levels.map(String)
      : source.class_level
        ? [String(source.class_level)]
        : [],
    audio_url: String(source.audio_url),
    file_name: String(source.file_name ?? `${source.id}.mp3`),
    file_size: Number(source.file_size ?? 0) || 0,
    file_size_formatted: String(source.file_size_formatted ?? ""),
    duration_seconds: Number(source.duration_seconds ?? 0) || 0,
    cover_url: source.cover_url ? String(source.cover_url) : null,
    tags: Array.isArray(source.tags) ? source.tags.map(String) : [],
    language: String(source.language ?? "fr"),
    episode_number:
      source.episode_number === null || source.episode_number === undefined
        ? null
        : Number(source.episode_number),
    downloads: Number(source.downloads ?? 0) || 0,
    published_at: String(source.published_at ?? source.created_at ?? new Date().toISOString()),
    created_at: String(source.created_at ?? source.published_at ?? new Date().toISOString()),
  };
}

function sortEpisodes(episodes: PodcastEpisode[]): PodcastEpisode[] {
  return [...episodes].sort((a, b) => {
    const na = a.episode_number ?? Number.MAX_SAFE_INTEGER;
    const nb = b.episode_number ?? Number.MAX_SAFE_INTEGER;
    if (na !== nb) return na - nb;
    return b.published_at.localeCompare(a.published_at);
  });
}

function readCachedCatalog(): PodcastEpisode[] {
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.podcasts) ? parsed.podcasts : [];
    return rows
      .map((row: Partial<PodcastEpisode>) => normalizeEpisode(row))
      .filter((row: PodcastEpisode | null): row is PodcastEpisode => Boolean(row));
  } catch {
    return [];
  }
}

function writeCachedCatalog(episodes: PodcastEpisode[]): void {
  try {
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(episodes));
  } catch {
    /* storage unavailable — catalogue still works while online */
  }
}

class PodcastService {
  /**
   * Fetch the podcast catalogue, in order of preference:
   * R2 `catalog/podcasts.json` → localStorage cache → bundled starter episodes.
   */
  async fetchPodcasts(): Promise<PodcastEpisode[]> {
    const rows = await fetchStaticPodcastRows();
    const episodes = rows
      .map((row) => normalizeEpisode(row))
      .filter((row): row is PodcastEpisode => Boolean(row));

    if (episodes.length > 0) {
      const sorted = sortEpisodes(episodes);
      writeCachedCatalog(sorted);
      return sorted;
    }

    const cached = readCachedCatalog();
    if (cached.length > 0) {
      return sortEpisodes(cached);
    }

    return sortEpisodes(
      STARTER_PODCASTS.map((row) => normalizeEpisode(row)).filter(
        (row): row is PodcastEpisode => Boolean(row),
      ),
    );
  }

  async getPodcast(episodeId: string): Promise<PodcastEpisode | null> {
    const episodes = await this.fetchPodcasts();
    return episodes.find((episode) => episode.id === episodeId) ?? null;
  }
}

export const podcastService = new PodcastService();
