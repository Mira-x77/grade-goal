import { describe, expect, it } from "vitest";
import type { PodcastEpisode } from "@/types/podcast";
import {
  canonicalPodcastSubject,
  filterPodcastEpisodes,
  formatPodcastDuration,
  orderedPodcastSubjects,
  podcastProgressPercent,
  podcastSubjectLabel,
  podcastSubjectTheme,
} from "./podcast-utils";
import { isEpisodeInProgress, sortInProgress } from "./podcast-progress";

function episode(overrides: Partial<PodcastEpisode>): PodcastEpisode {
  return {
    id: "ep-1",
    title: "La traite atlantique",
    description: "Cours d'histoire",
    subject: "Histoire",
    author: "Go Study",
    system: "apc",
    class_level: "Tle",
    class_levels: ["Tle"],
    audio_url: "https://example.com/ep-1.mp3",
    file_name: "ep-1.mp3",
    file_size: 1000,
    file_size_formatted: "1 KB",
    duration_seconds: 120,
    cover_url: null,
    tags: ["Histoire"],
    language: "fr",
    episode_number: 1,
    downloads: 0,
    published_at: "2026-12-31T00:00:00Z",
    created_at: "2026-12-31T00:00:00Z",
    ...overrides,
  };
}

describe("podcast utils", () => {
  it("formats durations", () => {
    expect(formatPodcastDuration(0)).toBe("0:00");
    expect(formatPodcastDuration(62)).toBe("1:02");
    expect(formatPodcastDuration(3725)).toBe("1:02:05");
  });

  it("canonicalises subject names and aliases", () => {
    expect(canonicalPodcastSubject("francais")).toBe("Français");
    expect(canonicalPodcastSubject("Geographie")).toBe("Géographie");
    expect(canonicalPodcastSubject("ECM")).toBe("ECM");
    expect(canonicalPodcastSubject("Mathématiques")).toBe("Mathématiques");
    expect(canonicalPodcastSubject("maths")).toBe("Mathématiques");
    expect(canonicalPodcastSubject("Physique-Chimie")).toBe("PCT");
    expect(canonicalPodcastSubject("economie")).toBe("Économie");
    expect(canonicalPodcastSubject("Inconnu")).toBeNull();
    expect(podcastSubjectLabel("english")).toBe("Anglais");
    expect(podcastSubjectTheme("philosophie").bg).toBe("#E4D9FF");
    expect(podcastSubjectTheme("Inconnu").bg).toBe("#EFEAE4");
  });

  it("orders subjects canonically then alphabetically", () => {
    const episodes = [
      episode({ id: "1", subject: "Allemand" }),
      episode({ id: "2", subject: "ECM" }),
      episode({ id: "3", subject: "Histoire" }),
      episode({ id: "4", subject: "Mathématiques" }),
    ];
    expect(orderedPodcastSubjects(episodes)).toEqual([
      "Histoire",
      "ECM",
      "Allemand",
      "Mathématiques",
    ]);
    expect(orderedPodcastSubjects([episode({ subject: "Informatique" })])).toEqual([
      "Informatique",
    ]);
  });

  it("filters by subject, class, system and search text", () => {
    const episodes = [
      episode({ id: "1", title: "La traite atlantique", subject: "Histoire", class_level: "Tle" }),
      episode({ id: "2", title: "Ser et estar", subject: "Espagnol", class_level: "2nde", system: "all" }),
      episode({ id: "3", title: "Urbanisation", subject: "Géographie", class_level: "1ère" }),
    ];
    expect(filterPodcastEpisodes(episodes, { subject: "Histoire" }).map((e) => e.id)).toEqual(["1"]);
    expect(filterPodcastEpisodes(episodes, { classLevel: "2nde" }).map((e) => e.id)).toEqual(["2"]);
    expect(filterPodcastEpisodes(episodes, { search: "estar" }).map((e) => e.id)).toEqual(["2"]);
    expect(filterPodcastEpisodes(episodes, { system: "apc" }).map((e) => e.id)).toEqual(["1", "2", "3"]);
  });

  it("computes progress percentages safely", () => {
    expect(podcastProgressPercent(30, 120)).toBe(25);
    expect(podcastProgressPercent(200, 120)).toBe(100);
    expect(podcastProgressPercent(10, 0)).toBe(0);
  });

  it("detects and sorts in-progress episodes", () => {
    const map = {
      a: { episodeId: "a", position: 30, duration: 120, updatedAt: "2026-12-30T10:00:00Z", completed: false },
      b: { episodeId: "b", position: 60, duration: 120, updatedAt: "2026-12-31T10:00:00Z", completed: false },
      c: { episodeId: "c", position: 118, duration: 120, updatedAt: "2026-12-31T11:00:00Z", completed: false },
      d: { episodeId: "d", position: 0, duration: 120, updatedAt: "2026-12-31T12:00:00Z", completed: false },
    };
    expect(isEpisodeInProgress(map.a)).toBe(true);
    expect(isEpisodeInProgress(map.c)).toBe(false);
    expect(isEpisodeInProgress(map.d)).toBe(false);
    const ids = sortInProgress([{ id: "a" }, { id: "b" }, { id: "c" }], map).map((e) => e.id);
    expect(ids).toEqual(["b", "a"]);
  });
});
