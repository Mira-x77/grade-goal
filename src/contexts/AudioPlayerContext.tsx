import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { PodcastEpisode } from "@/types/podcast";
import { podcastDownloadService } from "@/services/podcastDownloadService";
import {
  readPodcastProgress,
  writePodcastProgress,
  type PodcastProgressMap,
} from "@/lib/podcast-progress";

export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

interface AudioPlayerContextValue {
  currentEpisode: PodcastEpisode | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  error: string | null;
  progress: PodcastProgressMap;
  playEpisode: (episode: PodcastEpisode, options?: { restart?: boolean }) => Promise<void>;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  skip: (deltaSeconds: number) => void;
  setPlaybackRate: (rate: number) => void;
  stop: () => void;
  dismiss: () => void;
  getProgressFor: (episodeId: string) => number;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export function AudioPlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadTokenRef = useRef(0);
  const lastSaveRef = useRef(0);
  const [currentEpisode, setCurrentEpisode] = useState<PodcastEpisode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<PodcastProgressMap>(() => readPodcastProgress());

  // Restore persisted speed.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("gostudy_podcast_speed");
      const saved = raw ? Number(raw) : 1;
      if (Number.isFinite(saved) && saved >= 0.5 && saved <= 3) {
        setPlaybackRateState(saved);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const saveProgress = useCallback(
    (episodeId: string, position: number, total: number, completed: boolean) => {
      setProgress((prev) => {
        const next: PodcastProgressMap = {
          ...prev,
          [episodeId]: {
            episodeId,
            position: Math.max(0, position),
            duration: total > 0 ? total : prev[episodeId]?.duration ?? 0,
            updatedAt: new Date().toISOString(),
            completed,
          },
        };
        writePodcastProgress(next);
        return next;
      });
    },
    [],
  );

  // Create the single persistent <audio> element.
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "metadata";
    audioRef.current = audio;

    const handleTime = () => {
      setCurrentTime(audio.currentTime);
      const id = audio.dataset.episodeId;
      if (id) {
        const now = Date.now();
        if (now - lastSaveRef.current > 2500) {
          lastSaveRef.current = now;
          saveProgress(id, audio.currentTime, audio.duration, false);
        }
      }
    };
    const handleLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      setError(null);
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => {
      setIsPlaying(false);
      const id = audio.dataset.episodeId;
      if (id) saveProgress(id, audio.currentTime, audio.duration, false);
    };
    const handleWaiting = () => setIsLoading(true);
    const handleCanPlay = () => setIsLoading(false);
    const handleEnded = () => {
      setIsPlaying(false);
      setIsLoading(false);
      const id = audio.dataset.episodeId;
      if (id) {
        saveProgress(id, audio.duration || 0, audio.duration || 0, true);
      }
    };
    const handleError = () => {
      setIsLoading(false);
      setIsPlaying(false);
      if (audio.dataset.episodeId) {
        setError("playback");
      }
    };

    audio.addEventListener("timeupdate", handleTime);
    audio.addEventListener("loadedmetadata", handleLoaded);
    audio.addEventListener("durationchange", handleLoaded);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("waiting", handleWaiting);
    audio.addEventListener("playing", handleCanPlay);
    audio.addEventListener("canplay", handleCanPlay);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);

    return () => {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audio.removeEventListener("timeupdate", handleTime);
      audio.removeEventListener("loadedmetadata", handleLoaded);
      audio.removeEventListener("durationchange", handleLoaded);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("waiting", handleWaiting);
      audio.removeEventListener("playing", handleCanPlay);
      audio.removeEventListener("canplay", handleCanPlay);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      audioRef.current = null;
    };
  }, [saveProgress]);

  const playEpisode = useCallback(
    async (episode: PodcastEpisode, options?: { restart?: boolean }) => {
      const audio = audioRef.current;
      if (!audio) return;

      const token = ++loadTokenRef.current;
      setError(null);

      if (currentEpisode?.id === episode.id && audio.dataset.episodeId === episode.id && !options?.restart) {
        try {
          if (audio.paused) {
            await audio.play();
          } else {
            audio.pause();
          }
        } catch {
          setError("playback");
        }
        return;
      }

      // Persist the outgoing episode before switching.
      if (currentEpisode && audio.dataset.episodeId === currentEpisode.id) {
        saveProgress(
          currentEpisode.id,
          audio.currentTime,
          audio.duration,
          false,
        );
      }

      audio.pause();
      setIsPlaying(false);
      setIsLoading(true);
      setCurrentTime(0);
      setDuration(episode.duration_seconds || 0);
      setCurrentEpisode(episode);

      try {
        const url = await podcastDownloadService.resolvePlaybackUrl(episode);
        if (token !== loadTokenRef.current) return;

        audio.dataset.episodeId = episode.id;
        audio.src = url;
        audio.playbackRate = playbackRate;
        audio.currentTime = 0;
        audio.load();

        if (!options?.restart) {
          const saved = readPodcastProgress()[episode.id];
          const resumeAt =
            saved && !saved.completed && saved.position > 3 ? saved.position : 0;
          if (resumeAt > 0) {
            const applyResume = () => {
              try {
                const limit =
                  Number.isFinite(audio.duration) && audio.duration > 0
                    ? audio.duration
                    : episode.duration_seconds || resumeAt;
                audio.currentTime = Math.min(resumeAt, Math.max(0, limit - 1));
                setCurrentTime(audio.currentTime);
              } catch {
                /* ignore seek before metadata */
              }
            };
            audio.addEventListener("loadedmetadata", applyResume, { once: true });
          }
        }

        await audio.play();
      } catch {
        if (token !== loadTokenRef.current) return;
        setIsLoading(false);
        setIsPlaying(false);
        setError("playback");
      }
    },
    [currentEpisode, playbackRate, saveProgress],
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentEpisode) return;
    if (audio.paused) {
      audio.play().catch(() => setError("playback"));
    } else {
      audio.pause();
    }
  }, [currentEpisode]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Math.max(0, Math.min(seconds, audio.duration || seconds));
    try {
      audio.currentTime = target;
      setCurrentTime(target);
      const id = audio.dataset.episodeId;
      if (id) saveProgress(id, target, audio.duration, false);
    } catch {
      /* ignore */
    }
  }, [saveProgress]);

  const skip = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      seek((audio.currentTime || 0) + deltaSeconds);
    },
    [seek],
  );

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(3, rate));
    setPlaybackRateState(clamped);
    if (audioRef.current) audioRef.current.playbackRate = clamped;
    try {
      localStorage.setItem("gostudy_podcast_speed", String(clamped));
    } catch {
      /* ignore */
    }
  }, []);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    delete audio.dataset.episodeId;
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  const dismiss = useCallback(() => {
    stop();
    setCurrentEpisode(null);
    setError(null);
  }, [stop]);

  const getProgressFor = useCallback(
    (episodeId: string) => {
      const saved = progress[episodeId];
      if (!saved) return 0;
      return saved.completed ? 0 : saved.position;
    },
    [progress],
  );

  // Media Session metadata and controls.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    if (!currentEpisode) {
      session.metadata = null;
      session.playbackState = "none";
      return;
    }

    try {
      session.metadata = new MediaMetadata({
        title: currentEpisode.title,
        artist: currentEpisode.author || "Go Study",
        album: currentEpisode.subject,
        artwork: currentEpisode.cover_url
          ? [{ src: currentEpisode.cover_url }]
          : [],
      });
      session.playbackState = isPlaying ? "playing" : "paused";
      session.setActionHandler("play", () => togglePlay());
      session.setActionHandler("pause", () => togglePlay());
      session.setActionHandler("seekbackward", () => skip(-15));
      session.setActionHandler("seekforward", () => skip(15));
      session.setActionHandler("seekto", (details) => {
        if (typeof details.seekTime === "number") seek(details.seekTime);
      });
      session.setActionHandler("stop", () => dismiss());
    } catch {
      /* Media Session may be partially supported */
    }
  }, [currentEpisode, isPlaying, togglePlay, skip, seek, dismiss]);

  // Persist progress when the tab is hidden/closed.
  useEffect(() => {
    const persist = () => {
      const audio = audioRef.current;
      const id = audio?.dataset.episodeId;
      if (audio && id) {
        saveProgress(id, audio.currentTime, audio.duration, false);
      }
    };
    window.addEventListener("pagehide", persist);
    document.addEventListener("visibilitychange", persist);
    return () => {
      persist();
      window.removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", persist);
    };
  }, [saveProgress]);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      currentEpisode,
      isPlaying,
      isLoading,
      currentTime,
      duration,
      playbackRate,
      error,
      progress,
      playEpisode,
      togglePlay,
      seek,
      skip,
      setPlaybackRate,
      stop,
      dismiss,
      getProgressFor,
    }),
    [
      currentEpisode,
      isPlaying,
      isLoading,
      currentTime,
      duration,
      playbackRate,
      error,
      progress,
      playEpisode,
      togglePlay,
      seek,
      skip,
      setPlaybackRate,
      stop,
      dismiss,
      getProgressFor,
    ],
  );

  return (
    <AudioPlayerContext.Provider value={value}>
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error("useAudioPlayer must be used inside AudioPlayerProvider");
  }
  return ctx;
}
