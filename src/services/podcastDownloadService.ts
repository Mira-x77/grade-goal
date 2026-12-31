import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import type {
  DownloadedPodcast,
  PodcastDownloadProgress,
  PodcastEpisode,
} from "@/types/podcast";
import { downloadService } from "./downloadService";

const META_KEY = "gostudy_podcast_downloads_v1";
const AUDIO_CACHE = "gostudy-podcast-audio-v1";
const PODCASTS_DIR = "podcasts";
const UPDATED_EVENT = "gostudy-podcasts-updated";

const objectUrls = new Map<string, string>();
const activeControllers = new Map<string, AbortController>();

function readAll(): DownloadedPodcast[] {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DownloadedPodcast[]) : [];
  } catch {
    return [];
  }
}

function writeAll(items: DownloadedPodcast[]): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(items));
  } catch {
    /* storage unavailable */
  }
  try {
    window.dispatchEvent(new Event(UPDATED_EVENT));
  } catch {
    /* non-browser environment */
  }
}

function notifyUpdated(): void {
  try {
    window.dispatchEvent(new Event(UPDATED_EVENT));
  } catch {
    /* non-browser environment */
  }
}

function localAudioPath(episodeId: string): string {
  return `${PODCASTS_DIR}/${episodeId}.mp3`;
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      if (!result || !result.includes(",")) {
        reject(new Error("Invalid audio encoding"));
        return;
      }
      resolve(result.split(",")[1]);
    };
    reader.onerror = () => reject(new Error("Could not read audio file"));
    reader.readAsDataURL(blob);
  });
}

async function fetchWithProgress(
  url: string,
  expectedBytes: number,
  onProgress: (progress: PodcastDownloadProgress) => void,
  episodeId: string,
  signal: AbortSignal,
): Promise<Blob> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Download failed: HTTP ${response.status}`);
  }
  const total = Number(response.headers.get("content-length")) || expectedBytes || 0;
  if (!response.body || typeof response.body.getReader !== "function") {
    const blob = await response.blob();
    onProgress({
      episodeId,
      progress: 100,
      bytesDownloaded: blob.size,
      totalBytes: blob.size,
      status: "downloading",
    });
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      const ratio = total > 0 ? received / total : 0;
      onProgress({
        episodeId,
        progress: Math.min(95, Math.round(ratio * 95)),
        bytesDownloaded: received,
        totalBytes: total || expectedBytes,
        status: "downloading",
      });
    }
  }
  return new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
}

class PodcastDownloadService {
  getDownloadedPodcasts(): DownloadedPodcast[] {
    return readAll();
  }

  isDownloaded(episodeId: string): boolean {
    return readAll().some((item) => item.episodeId === episodeId);
  }

  getDownloadInfo(episodeId: string): DownloadedPodcast | null {
    return readAll().find((item) => item.episodeId === episodeId) ?? null;
  }

  subscribe(listener: () => void): () => void {
    window.addEventListener(UPDATED_EVENT, listener);
    return () => window.removeEventListener(UPDATED_EVENT, listener);
  }

  async download(
    episode: PodcastEpisode,
    onProgress: (progress: PodcastDownloadProgress) => void,
  ): Promise<DownloadedPodcast> {
    if (this.isDownloaded(episode.id)) {
      const existing = this.getDownloadInfo(episode.id);
      if (existing) return existing;
    }

    const quota = await downloadService.checkDownloadQuota();
    if (!quota.canDownload) {
      onProgress({
        episodeId: episode.id,
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: episode.file_size,
        status: "failed",
      });
      throw new Error(quota.message || "Download limit reached");
    }

    const hasSpace = await downloadService.checkStorageAvailable(
      episode.file_size || 0,
    );
    if (!hasSpace) {
      throw new Error("Insufficient storage on device");
    }

    const controller = new AbortController();
    activeControllers.set(episode.id, controller);

    onProgress({
      episodeId: episode.id,
      progress: 2,
      bytesDownloaded: 0,
      totalBytes: episode.file_size,
      status: "downloading",
    });

    try {
      // Offline playback needs the audio bytes; free streaming still uses audio_url.
      const blob = await fetchWithProgress(
        episode.audio_url,
        episode.file_size,
        onProgress,
        episode.id,
        controller.signal,
      );

      let localPath = episode.audio_url;
      const isWeb = Capacitor.getPlatform() === "web";

      if (isWeb) {
        if (typeof caches === "undefined") {
          throw new Error("Offline audio storage is not supported in this browser");
        }
        const cache = await caches.open(AUDIO_CACHE);
        await cache.put(
          new Request(episode.audio_url),
          new Response(blob, {
            status: 200,
            headers: {
              "Content-Type": blob.type || "audio/mpeg",
              "Content-Length": String(blob.size),
            },
          }),
        );
        localPath = episode.audio_url;
      } else {
        const base64 = await blobToBase64(blob);
        const path = localAudioPath(episode.id);
        await Filesystem.writeFile({
          path,
          data: base64,
          directory: Directory.Data,
          recursive: true,
        });
        localPath = path;
      }

      const item: DownloadedPodcast = {
        id: `${episode.id}-${Date.now()}`,
        episodeId: episode.id,
        episode,
        audioUrl: episode.audio_url,
        localPath,
        fileSize: blob.size || episode.file_size,
        downloadedAt: new Date().toISOString(),
      };
      const items = readAll().filter((entry) => entry.episodeId !== episode.id);
      items.push(item);
      writeAll(items);

      // Offline audio uses the same monthly download quota as PDFs.
      try {
        await downloadService.incrementDownloadCount(undefined, undefined);
      } catch (quotaError) {
        console.warn("Podcast download quota sync failed:", quotaError);
      }

      onProgress({
        episodeId: episode.id,
        progress: 100,
        bytesDownloaded: blob.size,
        totalBytes: blob.size,
        status: "completed",
      });
      return item;
    } catch (error) {
      const cancelled = controller.signal.aborted;
      onProgress({
        episodeId: episode.id,
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: episode.file_size,
        status: cancelled ? "cancelled" : "failed",
      });
      if (cancelled) throw new Error("Download cancelled");
      throw error;
    } finally {
      activeControllers.delete(episode.id);
    }
  }

  cancelDownload(episodeId: string): void {
    const controller = activeControllers.get(episodeId);
    if (controller) controller.abort();
  }

  async deleteDownload(episodeId: string): Promise<void> {
    const item = this.getDownloadInfo(episodeId);
    if (!item) return;

    const cached = objectUrls.get(episodeId);
    if (cached) {
      URL.revokeObjectURL(cached);
      objectUrls.delete(episodeId);
    }

    if (Capacitor.getPlatform() === "web") {
      try {
        if (typeof caches !== "undefined") {
          const cache = await caches.open(AUDIO_CACHE);
          await cache.delete(new Request(item.audioUrl));
        }
      } catch (error) {
        console.warn("Could not remove cached podcast audio:", error);
      }
    } else {
      try {
        await Filesystem.deleteFile({
          path: item.localPath,
          directory: Directory.Data,
        });
      } catch (error) {
        console.warn("Could not remove podcast audio file:", error);
      }
    }

    writeAll(readAll().filter((entry) => entry.episodeId !== episodeId));
  }

  /** Local URI when downloaded, otherwise the streamed R2 URL. */
  async resolvePlaybackUrl(episode: PodcastEpisode): Promise<string> {
    const item = this.getDownloadInfo(episode.id);
    if (!item) return episode.audio_url;

    if (Capacitor.getPlatform() === "web") {
      const existing = objectUrls.get(episode.id);
      if (existing) return existing;
      try {
        const cache = await caches.open(AUDIO_CACHE);
        const response = await cache.match(new Request(item.audioUrl));
        if (!response) return episode.audio_url;
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        objectUrls.set(episode.id, url);
        return url;
      } catch (error) {
        console.warn("Could not open cached podcast audio:", error);
        return episode.audio_url;
      }
    }

    try {
      const { uri } = await Filesystem.getUri({
        path: item.localPath,
        directory: Directory.Data,
      });
      return Capacitor.convertFileSrc(uri);
    } catch (error) {
      console.warn("Could not open local podcast audio:", error);
      return episode.audio_url;
    }
  }

  /** Called by the player when an episode finishes so cached object URLs can be reused safely. */
  peekObjectUrl(episodeId: string): string | null {
    return objectUrls.get(episodeId) ?? null;
  }
}

export const podcastDownloadService = new PodcastDownloadService();
