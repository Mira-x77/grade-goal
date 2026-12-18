import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchStaticPaperRows: vi.fn(),
  fetchStaticBookRows: vi.fn(),
  cachePapers: vi.fn(),
  cacheBooks: vi.fn(),
  getCachedPapers: vi.fn(),
  getCachedBooks: vi.fn(),
}));

vi.mock("./staticCatalog", () => ({
  fetchStaticPaperRows: mocks.fetchStaticPaperRows,
  fetchStaticBookRows: mocks.fetchStaticBookRows,
}));

vi.mock("./cacheService", () => ({
  cacheService: {
    cachePapers: mocks.cachePapers,
    cacheBooks: mocks.cacheBooks,
    getCachedPapers: mocks.getCachedPapers,
    getCachedBooks: mocks.getCachedBooks,
  },
}));

import { examService } from "./examService";
import { bookService } from "./bookService";
import type { SupabaseBookRow, SupabasePaperRow } from "./staticCatalog";

function paperRow(overrides: Partial<SupabasePaperRow>): SupabasePaperRow {
  return {
    id: "edu-p-0",
    title: "Paper",
    subject: "Mathématiques",
    subjects: ["Mathématiques"],
    class_level: "3ème",
    class_levels: ["3ème"],
    year: 2025,
    exam_type: "Devoir",
    session: "1er Trimestre",
    file_url: "https://r2.example/paper.pdf",
    file_name: "paper.pdf",
    file_size: 1000,
    file_size_formatted: "1 KB",
    content_hash: "hash",
    tags: [],
    downloads: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    system: "apc",
    ...overrides,
  };
}

function bookRow(overrides: Partial<SupabaseBookRow>): SupabaseBookRow {
  return {
    id: "edu-b-0",
    title: "Book",
    author: null,
    subject: "Mathématiques",
    subjects: ["Mathématiques"],
    category: "Textbook",
    system: "apc",
    class_level: "3ème",
    class_levels: ["3ème"],
    description: null,
    cover_url: null,
    file_url: "https://r2.example/book.pdf",
    file_name: "book.pdf",
    file_size: 1000,
    file_size_formatted: "1 KB",
    tags: [],
    downloads: 0,
    published_year: 2024,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const PAPER_ROWS: SupabasePaperRow[] = [
  paperRow({
    id: "edu-p-range",
    title: "COMPO 3E TRIMESTRE MATHS 2026 6E EN 3E",
    class_level: "6ème, 5ème, 4ème, 3ème",
    class_levels: ["6ème", "5ème", "4ème", "3ème"],
    tags: ["cls:6ème", "cls:5ème", "cls:4ème", "cls:3ème", "subj:Mathématiques"],
  }),
  paperRow({
    id: "edu-p-4eme",
    title: "Composition Mathématiques 4ème 2022",
    class_level: "4ème",
    class_levels: ["4ème"],
    year: 2022,
    exam_type: "Composition",
    session: "Annuel",
  }),
  paperRow({
    id: "edu-p-3eme",
    title: "Devoir Mathématiques 3ème 2022",
    class_level: "3ème",
    class_levels: ["3ème"],
    year: 2022,
  }),
  paperRow({
    id: "edu-p-tle",
    title: "BAC BLANC UEMOA 2026 SUJET CORRIGÉ H-G",
    subject: "Histoire, Géographie",
    subjects: ["Histoire", "Géographie"],
    class_level: "Tle A4, Tle C, Tle D",
    class_levels: ["Tle A4", "Tle C", "Tle D"],
    year: 2026,
    exam_type: "Baccalauréat",
    session: "Annuel",
    tags: ["cls:Tle A4", "cls:Tle C", "cls:Tle D", "subj:Histoire", "subj:Géographie"],
  }),
];

const BOOK_ROWS: SupabaseBookRow[] = [
  bookRow({
    id: "edu-b-allemand",
    title: "Menschen A2.1",
    subject: "Allemand",
    subjects: ["Allemand"],
    class_level: null,
    class_levels: ["All"],
    category: "Practice Book",
    tags: ["cls:All", "subj:Allemand"],
  }),
  bookRow({
    id: "edu-b-4eme",
    title: "Manuel Mathématiques 4ème",
    subject: "Mathématiques",
    subjects: ["Mathématiques"],
    class_level: "4ème",
    class_levels: ["4ème"],
  }),
  bookRow({
    id: "edu-b-3eme",
    title: "Manuel PCT 3ème",
    subject: "PCT",
    subjects: ["PCT"],
    class_level: "3ème",
    class_levels: ["3ème"],
  }),
];

describe("examService with the R2 catalogue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cachePapers.mockResolvedValue(undefined);
    mocks.cacheBooks.mockResolvedValue(undefined);
    mocks.getCachedPapers.mockResolvedValue([]);
    mocks.getCachedBooks.mockResolvedValue([]);
    mocks.fetchStaticPaperRows.mockResolvedValue(PAPER_ROWS);
    mocks.fetchStaticBookRows.mockResolvedValue(BOOK_ROWS);
  });

  it("filters 4ème with the merged multi-class rows", async () => {
    const papers = await examService.fetchPapersWithFilters({ classLevel: "4ème" as any });
    expect(papers.map((p) => p.id).sort()).toEqual(["edu-p-4eme", "edu-p-range"]);
  });

  it("filters subjects and multi-series papers", async () => {
    const tle = await examService.fetchPapersWithFilters({ classLevel: "Tle C" as any });
    expect(tle.map((p) => p.id)).toEqual(["edu-p-tle"]);

    const histoire = await examService.fetchPapersWithFilters({ subject: "Histoire" });
    expect(histoire.map((p) => p.id)).toEqual(["edu-p-tle"]);
  });

  it("searches papers without a database", async () => {
    const hits = await examService.searchPapers("4ème");
    expect(hits.map((p) => p.id)).toEqual(["edu-p-4eme"]);
  });

  it("returns papers sorted newest first", async () => {
    const papers = await examService.fetchPapers();
    expect(papers.map((p) => p.year)).toEqual([2026, 2025, 2022, 2022]);
    expect(mocks.cachePapers).toHaveBeenCalledTimes(1);
  });
});

describe("bookService with the R2 catalogue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cacheBooks.mockResolvedValue(undefined);
    mocks.getCachedBooks.mockResolvedValue([]);
    mocks.fetchStaticBookRows.mockResolvedValue(BOOK_ROWS);
  });

  it("filters books by class, treating All as universal", async () => {
    const books = await bookService.getBooks({ classLevel: "4ème" });
    expect(books.map((b) => b.id).sort()).toEqual(["edu-b-4eme", "edu-b-allemand"]);
  });

  it("filters books by canonical subject and never leaks into Général", async () => {
    const allemand = await bookService.getBooks({ subject: "Allemand" });
    expect(allemand.map((b) => b.id)).toEqual(["edu-b-allemand"]);
    expect(await bookService.getBooks({ subject: "Général" })).toEqual([]);
  });

  it("filters books by system and falls back cleanly", async () => {
    expect(await bookService.getBooks({ system: "apc" })).toHaveLength(3);
    expect(await bookService.getBooks({ system: "english" })).toEqual([]);
  });
});
