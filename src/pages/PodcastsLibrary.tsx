import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Headphones,
  Pause,
  Play,
  RefreshCw,
  Search,
  WifiOff,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import TaskBar from "@/components/TaskBar";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAudioPlayer } from "@/contexts/AudioPlayerContext";
import { podcastService } from "@/services/podcastService";
import { podcastDownloadService } from "@/services/podcastDownloadService";
import { resetStaticCatalog } from "@/services/staticCatalog";
import type { PodcastEpisode } from "@/types/podcast";
import {
  filterPodcastEpisodes,
  formatPodcastDuration,
  orderedPodcastSubjects,
  podcastSubjectLabel,
  podcastSubjectTheme,
  podcastProgressPercent,
} from "@/lib/podcast-utils";
import { isEpisodeInProgress } from "@/lib/podcast-progress";
import { toast } from "sonner";

export default function PodcastsLibrary() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { currentEpisode, isPlaying, playEpisode, togglePlay, progress } =
    useAudioPlayer();

  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [headerExpanded, setHeaderExpanded] = useState(true);
  const [headerHeight, setHeaderHeight] = useState(170);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const headerRef = useRef<HTMLDivElement>(null);

  const refreshDownloaded = useCallback(() => {
    setDownloadedIds(
      new Set(podcastDownloadService.getDownloadedPodcasts().map((d) => d.episodeId)),
    );
  }, []);

  const loadPodcasts = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const list = await podcastService.fetchPodcasts();
      setEpisodes(list);
    } catch (err) {
      console.error("Failed to load podcasts:", err);
      setError(t("podcastsLoadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadPodcasts();
    refreshDownloaded();
    const unsubscribe = podcastDownloadService.subscribe(refreshDownloaded);
    const handleOnline = () => {
      setIsOffline(false);
      void loadPodcasts();
    };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      unsubscribe();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [loadPodcasts, refreshDownloaded]);

  useEffect(() => {
    if (!headerRef.current) return;
    const observer = new ResizeObserver(() => {
      setHeaderHeight(headerRef.current?.clientHeight ?? 0);
    });
    observer.observe(headerRef.current);
    setHeaderHeight(headerRef.current.clientHeight);
    return () => observer.disconnect();
  }, []);

  const subjects = useMemo(() => orderedPodcastSubjects(episodes), [episodes]);
  const classLevels = useMemo(() => {
    const values = new Set<string>();
    episodes.forEach((episode) => {
      (episode.class_levels?.length
        ? episode.class_levels
        : episode.class_level
          ? [episode.class_level]
          : []
      ).forEach((level) => {
        if (level && level.toLowerCase() !== "all") values.add(level);
      });
    });
    return Array.from(values).sort((a, b) => a.localeCompare(b, "fr"));
  }, [episodes]);

  const filtered = useMemo(
    () =>
      filterPodcastEpisodes(episodes, {
        search,
        subject: subjectFilter,
        classLevel: classFilter,
      }),
    [episodes, search, subjectFilter, classFilter],
  );

  const inProgress = useMemo(
    () =>
      episodes
        .filter((episode) => isEpisodeInProgress(progress[episode.id]))
        .sort((a, b) =>
          (progress[b.id]?.updatedAt ?? "").localeCompare(
            progress[a.id]?.updatedAt ?? "",
          ),
        ),
    [episodes, progress],
  );

  const handleRefresh = async () => {
    resetStaticCatalog();
    await loadPodcasts();
    toast.success(t("podcastsRefreshed"));
  };

  const renderEpisodeCard = (episode: PodcastEpisode) => {
    const theme = podcastSubjectTheme(episode.subject);
    const isCurrent = currentEpisode?.id === episode.id;
    const playing = isCurrent && isPlaying;
    const saved = progress[episode.id];
    const percent = saved
      ? podcastProgressPercent(saved.position, saved.duration || episode.duration_seconds)
      : 0;
    const downloaded = downloadedIds.has(episode.id);

    return (
      <div
        key={episode.id}
        role="button"
        tabIndex={0}
        onClick={() => navigate(`/library/podcasts/${episode.id}`)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            navigate(`/library/podcasts/${episode.id}`);
          }
        }}
        className={`relative overflow-hidden rounded-2xl border-2 bg-card p-3.5 text-left card-shadow transition-all active:scale-[0.99] cursor-pointer ${
          isCurrent ? "border-primary ring-2 ring-primary/25" : "border-foreground"
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-foreground"
            style={{ background: theme.bg, color: theme.ink }}
          >
            <Headphones className="h-6 w-6" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="rounded-full border border-foreground/20 px-2 py-0.5 text-[10px] font-black"
                style={{ background: theme.bg, color: theme.ink }}
              >
                {podcastSubjectLabel(episode.subject)}
              </span>
              {episode.class_level && (
                <span className="rounded-full border border-foreground/20 bg-muted px-2 py-0.5 text-[10px] font-black text-muted-foreground">
                  {episode.class_level}
                </span>
              )}
              {downloaded && (
                <span className="inline-flex items-center gap-1 rounded-full border border-foreground/20 bg-secondary/40 px-2 py-0.5 text-[10px] font-black text-foreground">
                  <CheckCircle2 className="h-3 w-3" />
                  {t("podcastsDownloaded")}
                </span>
              )}
              {saved?.completed && (
                <span className="rounded-full border border-foreground/20 bg-primary/15 px-2 py-0.5 text-[10px] font-black text-foreground">
                  {t("podcastsCompleted")}
                </span>
              )}
            </div>

            <h3 className="mt-1.5 line-clamp-2 text-sm font-black leading-tight text-foreground">
              {episode.title}
            </h3>
            <p className="mt-1 line-clamp-2 text-xs font-semibold leading-snug text-muted-foreground">
              {episode.description}
            </p>

            <div className="mt-2 flex items-center gap-2 text-[10px] font-bold text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Play className="h-3 w-3" />
                {formatPodcastDuration(episode.duration_seconds)}
              </span>
              <span>·</span>
              <span>{episode.author}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              if (isCurrent) togglePlay();
              else void playEpisode(episode);
            }}
            aria-label={playing ? t("podcastsPause") : t("podcastsPlay")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-foreground bg-primary text-primary-foreground active:scale-95 transition-transform"
          >
            {playing ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" />
            )}
          </button>
        </div>

        {percent > 0 && !saved?.completed && (
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 bg-background min-h-screen pb-28">
      <div
        ref={headerRef}
        className="fixed top-0 left-0 right-0 z-20 bg-background/90 backdrop-blur-lg border-b border-border pb-3 safe-area-top"
      >
        <div className="header-inner">
          <div className="flex items-center gap-3 mt-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label={t("goBack")}
              className="h-9 w-9 shrink-0 flex items-center justify-center rounded-xl bg-muted active:scale-95 transition-transform"
            >
              <ArrowLeft className="h-4 w-4 text-foreground" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-black text-foreground">
                {t("podcastsTitle")}
              </h1>
              <p className="text-xs font-semibold text-muted-foreground">
                {t("podcastsSubtitle")}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              title={t("podcastsRefreshTitle")}
              aria-label={t("podcastsRefreshTitle")}
              className="h-9 w-9 shrink-0 flex items-center justify-center rounded-xl bg-card border-2 border-foreground active:scale-95 transition-transform disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 text-foreground ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => setHeaderExpanded((open) => !open)}
              aria-expanded={headerExpanded}
              aria-controls="podcasts-header-filters"
              aria-label={headerExpanded ? t("hideFilters") : t("showFilters")}
              className="h-9 w-9 shrink-0 flex items-center justify-center rounded-full bg-card border-2 border-foreground card-shadow active:scale-95 transition-transform"
            >
              {headerExpanded ? (
                <ChevronDown className="h-4 w-4 text-foreground" />
              ) : (
                <ChevronUp className="h-4 w-4 text-foreground" />
              )}
            </button>
          </div>

          <AnimatePresence initial={false}>
            {headerExpanded && (
              <motion.div
                key="podcasts-header-filters"
                id="podcasts-header-filters"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                {episodes.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                      <input
                        type="text"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder={t("podcastsSearchPlaceholder")}
                        className="w-full bg-card border-2 border-foreground rounded-2xl py-2.5 pl-9 pr-10 text-sm font-semibold placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-secondary"
                      />
                      {search && (
                        <button
                          type="button"
                          onClick={() => setSearch("")}
                          aria-label={t("clear")}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {subjects.length > 0 && (
                      <div className="flex gap-2 overflow-x-auto hide-scrollbar pb-0.5">
                        <button
                          type="button"
                          onClick={() => setSubjectFilter("")}
                          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-black border-2 transition-all active:scale-95 ${
                            !subjectFilter
                              ? "bg-foreground text-background border-foreground"
                              : "bg-card text-foreground border-foreground/30"
                          }`}
                        >
                          {t("podcastsAllSubjects")}
                        </button>
                        {subjects.map((subject) => {
                          const theme = podcastSubjectTheme(subject);
                          const active = subjectFilter === subject;
                          return (
                            <button
                              key={subject}
                              type="button"
                              onClick={() =>
                                setSubjectFilter((prev) => (prev === subject ? "" : subject))
                              }
                              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-black border-2 transition-all active:scale-95 ${
                                active
                                  ? "border-foreground"
                                  : "bg-card text-foreground border-foreground/30"
                              }`}
                              style={active ? { background: theme.bg, color: theme.ink } : undefined}
                            >
                              {podcastSubjectLabel(subject)}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {classLevels.length > 0 && (
                      <div className="flex gap-2 overflow-x-auto hide-scrollbar pb-0.5">
                        <button
                          type="button"
                          onClick={() => setClassFilter("")}
                          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-black border-2 transition-all active:scale-95 ${
                            !classFilter
                              ? "bg-secondary text-secondary-foreground border-secondary"
                              : "bg-card text-foreground border-foreground/30"
                          }`}
                        >
                          {t("podcastsAllClasses")}
                        </button>
                        {classLevels.map((level) => (
                          <button
                            key={level}
                            type="button"
                            onClick={() =>
                              setClassFilter((prev) => (prev === level ? "" : level))
                            }
                            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-black border-2 transition-all active:scale-95 ${
                              classFilter === level
                                ? "bg-secondary text-secondary-foreground border-secondary"
                                : "bg-card text-foreground border-foreground/30"
                            }`}
                          >
                            {level}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="content-col pb-36" style={{ paddingTop: headerHeight + 12 }}>
        {isOffline && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl border-2 border-foreground/20 bg-muted/60 px-4 py-3">
            <WifiOff className="h-4 w-4 shrink-0 text-muted-foreground" />
            <p className="text-xs font-bold text-muted-foreground">
              {t("podcastsOffline")}
            </p>
          </div>
        )}

        {loading && episodes.length === 0 && (
          <div className="space-y-3 py-3">
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="h-28 animate-pulse rounded-2xl border-2 border-foreground/15 bg-card"
              />
            ))}
          </div>
        )}

        {error && episodes.length === 0 && !loading && (
          <div className="py-2">
            <div className="rounded-2xl border-2 border-foreground bg-card p-6 text-center card-shadow">
              <p className="text-base font-black text-foreground">
                {t("podcastsLoadError")}
              </p>
              <p className="mt-1 text-xs font-semibold text-muted-foreground">{error}</p>
              <button
                type="button"
                onClick={() => void loadPodcasts()}
                className="mt-4 rounded-xl border-2 border-foreground bg-primary px-4 py-2 text-xs font-black text-primary-foreground active:scale-95 transition-transform"
              >
                {t("retry")}
              </button>
            </div>
          </div>
        )}

        {!loading && !error && episodes.length === 0 && (
          <div className="py-16 text-center">
            <Headphones className="mx-auto mb-3 h-12 w-12 text-muted-foreground/50" />
            <p className="text-base font-black text-foreground">{t("podcastsEmpty")}</p>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">
              {t("podcastsEmptyHint")}
            </p>
          </div>
        )}

        {episodes.length > 0 && (
          <div className="space-y-5">
            {inProgress.length > 0 && !search && !subjectFilter && !classFilter && (
              <section>
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/15">
                    <Play className="h-3.5 w-3.5 fill-current text-foreground" />
                  </span>
                  <h2 className="text-sm font-black text-foreground">
                    {t("podcastsContinue")}
                  </h2>
                </div>
                <div className="space-y-3">
                  {inProgress.slice(0, 3).map(renderEpisodeCard)}
                </div>
              </section>
            )}

            <section>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-sm font-black text-foreground">
                  {search || subjectFilter || classFilter
                    ? t("podcastsResults")
                    : t("podcastsAllEpisodes")}
                </h2>
                <span className="text-[11px] font-bold text-muted-foreground">
                  {filtered.length} {filtered.length === 1 ? t("podcastsEpisodeSingular") : t("podcastsEpisodePlural")}
                </span>
              </div>

              {filtered.length === 0 ? (
                <div className="rounded-2xl border-2 border-dashed border-foreground/25 bg-card/60 p-8 text-center">
                  <p className="text-sm font-black text-foreground">
                    {t("podcastsNoResults")}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setSubjectFilter("");
                      setClassFilter("");
                    }}
                    className="mt-3 rounded-xl border-2 border-foreground bg-card px-4 py-2 text-xs font-black text-foreground active:scale-95 transition-transform"
                  >
                    {t("podcastsClearFilters")}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">{filtered.map(renderEpisodeCard)}</div>
              )}
            </section>
          </div>
        )}

        {downloadedIds.size > 0 && (
          <div className="mt-6 flex items-center justify-center gap-2 text-[11px] font-bold text-muted-foreground">
            <Download className="h-3.5 w-3.5" />
            {downloadedIds.size} {t("podcastsDownloadedCount")}
          </div>
        )}
      </div>

      <TaskBar
        showBack
        action={
          <button
            type="button"
            onClick={() => navigate("/my-downloads")}
            aria-label={t("downloads")}
            className="h-12 w-12 rounded-full bg-primary border-2 border-foreground card-shadow flex items-center justify-center active:scale-95 transition-transform"
          >
            <Download className="h-4 w-4 text-primary-foreground" />
          </button>
        }
      />
    </div>
  );
}
