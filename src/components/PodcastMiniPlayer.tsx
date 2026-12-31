import { useNavigate } from "react-router-dom";
import { Headphones, Pause, Play, X } from "lucide-react";
import { useAudioPlayer } from "@/contexts/AudioPlayerContext";
import { podcastSubjectTheme } from "@/lib/podcast-utils";
import { useLanguage } from "@/contexts/LanguageContext";

export default function PodcastMiniPlayer() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const {
    currentEpisode,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    togglePlay,
    dismiss,
  } = useAudioPlayer();

  if (!currentEpisode) return null;

  const theme = podcastSubjectTheme(currentEpisode.subject);
  const total = duration || currentEpisode.duration_seconds || 0;
  const percent = total > 0 ? Math.min(100, (currentTime / total) * 100) : 0;

  return (
    <div
      className="fixed left-0 right-0 z-40 px-3 pointer-events-none"
      style={{
        bottom: "calc(max(1.5rem, env(safe-area-inset-bottom)) + 78px)",
      }}
    >
      <div className="mx-auto w-full max-w-md pointer-events-auto">
        <div className="relative overflow-hidden rounded-2xl border-2 border-foreground bg-card card-shadow">
          <div
            className="absolute left-0 top-0 h-full w-1"
            style={{ background: theme.bg }}
          />
          <div className="flex items-center gap-2.5 p-2.5 pl-3.5">
            <button
              type="button"
              onClick={() => navigate(`/library/podcasts/${currentEpisode.id}`)}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              aria-label={currentEpisode.title}
            >
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-foreground"
                style={{ background: theme.bg, color: theme.ink }}
              >
                <Headphones className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-black text-foreground leading-tight">
                  {currentEpisode.title}
                </p>
                <p className="truncate text-[10px] font-bold text-muted-foreground mt-0.5">
                  {theme.label} · {isPlaying ? t("podcastsPlaying") : t("podcastsPaused")}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? t("podcastsPause") : t("podcastsPlay")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-foreground bg-primary text-primary-foreground active:scale-95 transition-transform"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={dismiss}
              aria-label={t("podcastsClosePlayer")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground active:scale-95 transition-transform"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="h-1 w-full bg-muted">
            <div
              className="h-full transition-[width] duration-300"
              style={{
                width: `${isLoading ? Math.max(percent, 4) : percent}%`,
                background: theme.ink,
                opacity: isLoading ? 0.4 : 0.9,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
