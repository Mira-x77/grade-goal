/** A single audio lesson published in the podcast catalogue. */
export interface PodcastEpisode {
  id: string;
  title: string;
  description: string;
  subject: string;
  author: string;
  system: string;
  class_level: string | null;
  class_levels: string[];
  audio_url: string;
  file_name: string;
  file_size: number;
  file_size_formatted: string;
  duration_seconds: number;
  cover_url: string | null;
  tags: string[];
  language: string;
  episode_number: number | null;
  downloads: number;
  published_at: string;
  created_at: string;
}

/** Raw row shape used by catalog/podcasts.json on R2. */
export type RawPodcastRow = PodcastEpisode;

export interface PodcastFilterCriteria {
  subject?: string;
  classLevel?: string;
  system?: string;
}

/** Metadata saved when an episode is stored on the device for offline listening. */
export interface DownloadedPodcast {
  id: string;
  episodeId: string;
  episode: PodcastEpisode;
  audioUrl: string;
  /** Cache key on web (audio URL) or relative path in the native data directory. */
  localPath: string;
  fileSize: number;
  downloadedAt: string;
}

export interface PodcastProgress {
  episodeId: string;
  position: number;
  duration: number;
  updatedAt: string;
  completed: boolean;
}

export interface PodcastDownloadProgress {
  episodeId: string;
  progress: number;
  bytesDownloaded: number;
  totalBytes: number;
  status: "downloading" | "completed" | "failed" | "cancelled";
}
