import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  GraduationCap,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Trash2,
  User,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import CollapsiblePageHeader from "@/components/CollapsiblePageHeader";
import TaskBar from "@/components/TaskBar";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAudioPlayer, PLAYBACK_SPEEDS } from "@/contexts/AudioPlayerContext";
import { usePremium } from "@/contexts/AppConfigContext";
import { useDownloadQuota } from "@/hooks/useDownloadQuota";
import { subscriptionService } from "@/services/subscriptionService";
import { podcastService } from "@/services/podcastService";
import { podcastDownloadService } from "@/services/podcastDownloadService";
import type { PodcastDownloadProgress, PodcastEpisode } from "@/types/podcast";
import {
  formatPodcastDuration,
  podcastProgressPercent,
  podcastSubjectLabel,
  podcastSubjectTheme,
} from "@/lib/podcast-utils";

export default function PodcastDetail() {
  const { episodeId } = useParams<{ episodeId: string }>();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { isPremium, openDownloadLimitGate } = usePremium();
  const { canDownload, refreshQuota } = useDownloadQuota();
  const {
    currentEpisode,
    isPlaying,
    isLoading: audioLoading,
    currentTime,
    duration,
    playbackRate,
    error: audioError,
    progress: savedProgress,
    playEpisode,
    togglePlay,
    seek,
    skip,
    setPlaybackRate,
  } = useAudioPlayer();

  const [episode, setEpisode] = useState<PodcastEpisode | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadProgress, setDownloadProgress] =
    useState<PodcastDownloadProgress | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  const refreshDownloadState = useCallback(() => {
    if (!episodeId) return;
    setDownloaded(podcastDownloadService.isDownloaded(episodeId));
  }, [episodeId]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!episodeId) return;
      try {
        setLoading(true);
        const result = await podcastService.getPodcast(episodeId);
        if (active) setEpisode(result);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    refreshDownloadState();
    const unsubscribe = podcastDownloadService.subscribe(refreshDownloadState);
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [episodeId, refreshDownloadState]);

  const isCurrent = Boolean(episode && currentEpisode?.id === episode.id);
  const theme = useMemo(
    () => podcastSubjectTheme(episode?.subject ?? "Podcast"),
    [episode?.subject],
  );
  const saved = episode ? savedProgress[episode.id] : undefined;
  const totalDuration = isCurrent
    ? duration || episode?.duration_seconds || 0
    : episode?.duration_seconds || 0;
  const displayTime = isCurrent
    ? currentTime
    : saved && !saved.completed
      ? saved.position
      : 0;
  const percent = podcastProgressPercent(displayTime, totalDuration);
  const isDownloading = downloadProgress?.status === "downloading";

  const handlePlayToggle = () => {
    if (!episode) return;
    if (isCurrent) togglePlay();
    else void playEpisode(episode);
  };

  const handleDownload = async () => {
    if (!episode) return;
    const paidNow = isPremium || (await subscriptionService.getStatus()).hasPremiumAccess;
    if (!paidNow && !canDownload) {
      openDownloadLimitGate(() => {
        void handleDownload();
      });
      return;
    }
    try {
      setDownloadProgress({
        episodeId: episode.id,
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: episode.file_size,
        status: "downloading",
      });
      await podcastDownloadService.download(episode, (progress) => {
        setDownloadProgress(progress);
        if (progress.status === "completed") {
          setDownloaded(true);
          setDownloadProgress(null);
          void refreshQuota();
          toast.success(t("podcastsSavedToDownloads"));
        }
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setDownloadProgress(null);
      if (message.toLowerCase().includes("limit reached")) {
        openDownloadLimitGate(() => {
          void handleDownload();
        });
      } else if (!message.toLowerCase().includes("cancelled")) {
        toast.error(t("podcastsDownloadFailed"));
      }
    }
  };

  const handleCancelDownload = () => {
    if (!episode) return;
    podcastDownloadService.cancelDownload(episode.id);
    setDownloadProgress(null);
  };

  const handleDeleteDownload = async () => {
    if (!episode) return;
    try {
      setDeleting(true);
      await podcastDownloadService.deleteDownload(episode.id);
      setDownloaded(false);
      toast.success(t("podcastsDownloadRemoved"));
    } catch {
      toast.error(t("podcastsDownloadRemoveFailed"));
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  if (!episode) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
        <AlertCircle className="h-10 w-10 text-muted-foreground" />
        <div>
          <p className="text-lg font-black text-foreground">{t("podcastsNotFound")}</p>
          <p className="mt-1 text-xs font-semibold text-muted-foreground">
            {t("podcastsEmptyHint")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/library/podcasts")}
          className="rounded-xl border-2 border-foreground bg-primary px-5 py-2.5 text-sm font-black text-primary-foreground active:scale-95 transition-transform"
        >
          {t("podcastsBackToLibrary")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-background pb-36">
      <CollapsiblePageHeader
        title={episode.title}
        onBack={() => navigate(-1)}
        backLabel={t("goBack")}
        expandLabel={t("showDetails")}
        collapseLabel={t("hideDetails")}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-x-3 gap-y-2 text-xs sm:text-sm">
          <div className="text-muted-foreground">{t("subject")}</div>
          <div className="text-right font-bold text-foreground">{episode.subject}</div>
          <div className="text-muted-foreground">{t("classLevel")}</div>
          <div className="text-right font-bold text-foreground">
            {episode.class_level || "All"}
          </div>
          <div className="text-muted-foreground">{t("podcastsDuration")}</div>
          <div className="text-right font-bold text-foreground">
            {formatPodcastDuration(episode.duration_seconds)}
          </div>
          <div className="text-muted-foreground">{t("podcastsAuthor")}</div>
          <div className="text-right font-bold text-foreground">{episode.author}</div>
        </div>
      </CollapsiblePageHeader>

      <div className="content-col px-3 pt-3">
        {/* Hero */}
        <div
          className="relative overflow-hidden rounded-3xl border-2 border-foreground p-5 card-shadow"
          style={{ background: theme.bg, color: theme.ink }}
        >
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-foreground bg-card text-foreground">
              <Headphones className="h-8 w-8" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center rounded-full border border-foreground/30 bg-card/70 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-foreground">
                {podcastSubjectLabel(episode.subject)}
              </span>
              <h2 className="mt-2 text-xl font-black leading-tight text-foreground">
                {episode.title}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-foreground/75">
                <span className="inline-flex items-center gap-1">
                  <User className="h-3 w-3" />
                  {episode.author}
                </span>
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="h-3 w-3" />
                  {episode.class_level || "All"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatPodcastDuration(episode.duration_seconds)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Player */}
        <div className="mt-4 rounded-2xl border-2 border-foreground bg-card p-4 card-shadow">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-secondary/40 px-2.5 py-1 text-[10px] font-black text-foreground">
              {t("podcastsFreeStreaming")}
            </span>
            {downloaded && (
              <span className="inline-flex items-center gap-1 rounded-full border border-foreground/15 bg-primary/15 px-2.5 py-1 text-[10px] font-black text-foreground">
                <CheckCircle2 className="h-3 w-3" />
                {t("podcastsDownloaded")}
              </span>
            )}
          </div>

          <div className="mt-4">
            <input
              type="range"
              min={0}
              max={Math.max(1, totalDuration)}
              step={0.1}
              value={Math.min(displayTime, Math.max(1, totalDuration))}
              onChange={(event) => {
                if (!isCurrent) return;
                seek(Number(event.target.value));
              }}
              disabled={!isCurrent}
              aria-label={t("podcastsSeek")}
              className="w-full accent-primary disabled:opacity-60"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-muted-foreground">
              <span>{formatPodcastDuration(displayTime)}</span>
              <span>{formatPodcastDuration(totalDuration)}</span>
            </div>
            {!isCurrent && percent > 0 && !saved?.completed && (
              <p className="mt-1 text-[10px] font-bold text-muted-foreground">
                {t("podcastsResumeAt")} {formatPodcastDuration(displayTime)}
              </p>
            )}
          </div>

          <div className="mt-4 flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => skip(-15)}
              disabled={!isCurrent}
              aria-label={t("podcastsBack15")}
              className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-foreground bg-card text-foreground active:scale-95 transition-transform disabled:opacity-40"
            >
              <RotateCcw className="h-5 w-5" />
              <span className="absolute text-[8px] font-black">15</span>
            </button>

            <button
              type="button"
              onClick={handlePlayToggle}
              aria-label={isCurrent && isPlaying ? t("podcastsPause") : t("podcastsPlay")}
              className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-foreground bg-primary text-primary-foreground card-shadow active:scale-95 transition-transform"
            >
              {audioLoading && isCurrent ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : isCurrent && isPlaying ? (
                <Pause className="h-7 w-7 fill-current" />
              ) : (
                <Play className="ml-1 h-7 w-7 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={() => skip(15)}
              disabled={!isCurrent}
              aria-label={t("podcastsForward15")}
              className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-foreground bg-card text-foreground active:scale-95 transition-transform disabled:opacity-40"
            >
              <RotateCw className="h-5 w-5" />
              <span className="absolute text-[8px] font-black">15</span>
            </button>
          </div>

          {isCurrent && audioError && (
            <p className="mt-3 flex items-start justify-center gap-1.5 text-center text-[11px] font-bold text-destructive">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {t("podcastsPlaybackError")}
            </p>
          )}

          <div className="mt-5 border-t border-border pt-3">
            <p className="mb-2 text-center text-[10px] font-black uppercase tracking-widest text-muted-foreground">
              {t("podcastsSpeed")}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {PLAYBACK_SPEEDS.map((speed) => (
                <button
                  key={speed}
                  type="button"
                  onClick={() => setPlaybackRate(speed)}
                  className={`rounded-full border-2 px-3 py-1 text-xs font-black transition-all active:scale-95 ${
                    Math.abs(playbackRate - speed) < 0.01
                      ? "border-foreground bg-foreground text-background"
                      : "border-foreground/25 bg-card text-foreground"
                  }`}
                >
                  {speed}x
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Offline download */}
        <div className="mt-4 rounded-2xl border-2 border-foreground bg-card p-4 card-shadow">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-black text-foreground">
                {t("podcastsOfflineTitle")}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">
                {isOffline && !downloaded
                  ? t("podcastsOfflineHint")
                  : t("podcastsOfflineBody")}
              </p>
            </div>
            {downloaded ? (
              <button
                type="button"
                onClick={() => void handleDeleteDownload()}
                disabled={deleting}
                aria-label={t("podcastsRemoveDownload")}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-destructive/30 bg-destructive/10 text-destructive active:scale-95 transition-transform disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
              </button>
            ) : isDownloading ? (
              <button
                type="button"
                onClick={handleCancelDownload}
                className="shrink-0 rounded-xl border-2 border-foreground/25 bg-muted px-3 py-2 text-[11px] font-black text-foreground active:scale-95 transition-transform"
              >
                {t("cancel")}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={isOffline}
                className="shrink-0 rounded-xl border-2 border-foreground bg-primary px-3 py-2 text-xs font-black text-primary-foreground active:scale-95 transition-transform disabled:opacity-40"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Download className="h-3.5 w-3.5" />
                  {t("podcastsDownloadOffline")}
                </span>
              </button>
            )}
          </div>

          {isDownloading && downloadProgress && (
            <div className="mt-3">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${Math.max(4, downloadProgress.progress)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] font-bold text-muted-foreground">
                {t("podcastsDownloading")}… {Math.round(downloadProgress.progress)}%
              </p>
            </div>
          )}

          {isDownloading && (
            <p className="mt-2 flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground">
              <WifiOff className="h-3 w-3" />
              {t("podcastsDownloadCountsQuota")}
            </p>
          )}
        </div>

        {/* Description */}
        {episode.description && (
          <div className="mt-4 rounded-2xl border-2 border-foreground/20 bg-card/70 p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
              {t("description")}
            </p>
            <p className="mt-2 text-sm font-semibold leading-relaxed text-foreground">
              {episode.description}
            </p>
          </div>
        )}

        {episode.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {episode.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-foreground/20 bg-muted px-2.5 py-1 text-[10px] font-bold text-muted-foreground"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <TaskBar showBack />
    </div>
  );
}
