import type { PodcastEpisode } from "@/types/podcast";

/** Canonical subject order shown in the podcast library. */
export const PODCAST_SUBJECTS = [
  "Histoire",
  "Géographie",
  "ECM",
  "Français",
  "Philosophie",
  "Anglais",
  "Espagnol",
  "Allemand",
  "Mathématiques",
  "SVT",
  "PCT",
  "Économie",
  "Informatique",
] as const;

export type PodcastSubject = (typeof PODCAST_SUBJECTS)[number];

const SUBJECT_ALIASES: Record<string, PodcastSubject> = {
  histoire: "Histoire",
  history: "Histoire",
  "histoire-geographie": "Histoire",
  géographie: "Géographie",
  geographie: "Géographie",
  geography: "Géographie",
  geo: "Géographie",
  ecm: "ECM",
  "éducation civique et morale": "ECM",
  "education civique et morale": "ECM",
  "education civique": "ECM",
  "civic education": "ECM",
  français: "Français",
  francais: "Français",
  french: "Français",
  philosophie: "Philosophie",
  philosophy: "Philosophie",
  philo: "Philosophie",
  anglais: "Anglais",
  english: "Anglais",
  espagnol: "Espagnol",
  spanish: "Espagnol",
  allemand: "Allemand",
  german: "Allemand",
  mathématiques: "Mathématiques",
  mathematiques: "Mathématiques",
  maths: "Mathématiques",
  math: "Mathématiques",
  mathematics: "Mathématiques",
  svt: "SVT",
  "sciences de la vie et de la terre": "SVT",
  biologie: "SVT",
  biology: "SVT",
  pct: "PCT",
  "physique-chimie": "PCT",
  "physique chimie": "PCT",
  physique: "PCT",
  chimie: "PCT",
  physics: "PCT",
  chemistry: "PCT",
  économie: "Économie",
  economie: "Économie",
  economics: "Économie",
  eco: "Économie",
  informatique: "Informatique",
  computer: "Informatique",
  "computer science": "Informatique",
  info: "Informatique",
};

export interface PodcastSubjectTheme {
  key: string;
  label: string;
  bg: string;
  ink: string;
}

const THEMES: Record<PodcastSubject, { bg: string; ink: string }> = {
  Histoire: { bg: "#F5C842", ink: "#161616" },
  Géographie: { bg: "#A3DDF6", ink: "#161616" },
  ECM: { bg: "#D8F3DC", ink: "#161616" },
  Français: { bg: "#FFE8B3", ink: "#161616" },
  Philosophie: { bg: "#E4D9FF", ink: "#161616" },
  Anglais: { bg: "#D7E8FF", ink: "#161616" },
  Espagnol: { bg: "#FFD6D0", ink: "#161616" },
  Allemand: { bg: "#E6F0C2", ink: "#161616" },
  Mathématiques: { bg: "#FFD9A8", ink: "#161616" },
  SVT: { bg: "#C8F2D4", ink: "#161616" },
  PCT: { bg: "#C9E7FF", ink: "#161616" },
  Économie: { bg: "#F6E2A8", ink: "#161616" },
  Informatique: { bg: "#DDD6FF", ink: "#161616" },
};

export function canonicalPodcastSubject(subject: string): PodcastSubject | null {
  const raw = (subject || "").trim();
  if (!raw) return null;
  if ((PODCAST_SUBJECTS as readonly string[]).includes(raw)) {
    return raw as PodcastSubject;
  }
  const normalized = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return (
    SUBJECT_ALIASES[raw.toLowerCase()] ||
    SUBJECT_ALIASES[normalized] ||
    (PODCAST_SUBJECTS.find(
      (item) =>
        item
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "") === normalized,
    ) as PodcastSubject | undefined) ||
    null
  );
}

export function podcastSubjectLabel(subject: string): string {
  return canonicalPodcastSubject(subject) || (subject || "Podcast").trim();
}

export function podcastSubjectTheme(subject: string): PodcastSubjectTheme {
  const canonical = canonicalPodcastSubject(subject);
  if (canonical) {
    return {
      key: canonical,
      label: canonical,
      ...THEMES[canonical],
    };
  }
  return {
    key: "Autre",
    label: (subject || "Podcast").trim(),
    bg: "#EFEAE4",
    ink: "#161616",
  };
}

/** Subjects in canonical order first, then any extra catalogue subjects. */
export function orderedPodcastSubjects(episodes: PodcastEpisode[]): string[] {
  const present = new Set(
    episodes.map((episode) => podcastSubjectLabel(episode.subject)),
  );
  const ordered = PODCAST_SUBJECTS.filter((subject) => present.has(subject));
  const extras = [...present]
    .filter((subject) => !(PODCAST_SUBJECTS as readonly string[]).includes(subject))
    .sort((a, b) => a.localeCompare(b, "fr"));
  return [...ordered, ...extras];
}

export function formatPodcastDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const seconds = Math.floor(totalSeconds % 60);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function podcastMatchesClassLevel(
  classLevel: string | null | undefined,
  wanted: string,
): boolean {
  if (!wanted) return true;
  if (!classLevel) return wanted === "All";
  if (classLevel === "All") return true;
  if (classLevel.toLowerCase() === wanted.toLowerCase()) return true;
  const tokens = classLevel.split(/\s*[,/;]\s*/).map((part) => part.trim().toLowerCase());
  return tokens.includes(wanted.toLowerCase());
}

export function filterPodcastEpisodes(
  episodes: PodcastEpisode[],
  filters: {
    search?: string;
    subject?: string;
    classLevel?: string;
    system?: string;
  },
): PodcastEpisode[] {
  const query = (filters.search || "").trim().toLowerCase();
  const wantedSubject = filters.subject
    ? podcastSubjectLabel(filters.subject)
    : "";
  const wantedClass = (filters.classLevel || "").trim();
  const wantedSystem = (filters.system || "").trim().toLowerCase();

  return episodes.filter((episode) => {
    if (wantedSubject && podcastSubjectLabel(episode.subject) !== wantedSubject) {
      return false;
    }
    if (wantedClass && !podcastMatchesClassLevel(episode.class_level, wantedClass)) {
      return false;
    }
    if (wantedSystem) {
      const system = (episode.system || "").toLowerCase();
      if (system !== wantedSystem && system !== "all") return false;
    }
    if (!query) return true;
    const haystack = [
      episode.title,
      episode.description,
      episode.author,
      episode.subject,
      ...(episode.tags || []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

export function podcastProgressPercent(position: number, duration: number): number {
  if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, (position / duration) * 100));
}
