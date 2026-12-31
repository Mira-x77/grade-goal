import { storageAdapter } from '../lib/storage-adapter';
import {
  fetchCatalogue,
  fetchCataloguePapers,
  fetchCatalogueSummary,
  fetchCataloguePodcasts,
  mutateCatalogueRows,
  type RawPaper,
  type RawBook,
  type RawPodcast,
  type LibraryBook,
} from '../lib/r2-catalog';
import {
  OFFICIAL_CLASS_LEVELS,
  OFFICIAL_EXAM_TYPES,
  canonicalSubject,
  parseMentionedClassLevels,
} from '@app/lib/library-filters';
import {
  ExamPaper,
  StorageAnalytics,
  DownloadAnalytics,
  BandwidthAnalytics,
} from '../types';
import { formatBytes } from '../lib/integrity';

/** Where the library rows shown in the admin come from. */
export type ContentSource = 'r2-catalogue' | 'none';

export interface NewExamPaper {
  title: string;
  subject: string;
  classLevel: string;
  classLevels?: string[];
  subjects?: string[];
  year: number;
  examType: string;
  session: string;
  system: string;
  fileUrl: string;
  fileName: string;
  fileSize: number;
  contentHash: string;
  tags: string[];
  description?: string;
  previewUrl?: string;
}

export interface NewLibraryBook {
  title: string;
  author?: string | null;
  subject: string;
  subjects?: string[];
  category: string;
  system: string;
  classLevel?: string | null;
  classLevels?: string[];
  description?: string | null;
  coverUrl?: string | null;
  fileUrl: string;
  fileName: string;
  fileSize: number;
  contentHash: string;
  tags: string[];
  publishedYear?: number | null;
}

export interface NewPodcastEpisode {
  title: string;
  description: string;
  subject: string;
  author?: string;
  system: string;
  classLevel: string;
  classLevels?: string[];
  audioUrl: string;
  fileName: string;
  fileSize: number;
  durationSeconds: number;
  coverUrl?: string | null;
  tags?: string[];
  language?: string;
}

export interface PaperUpdates {
  title?: string;
  subject?: string;
  subjects?: string[];
  classLevel?: string;
  classLevels?: string[];
  year?: number;
  examType?: string;
  session?: string;
  system?: string;
  tags?: string[];
  description?: string;
}

const CLASS_SET = new Set<string>([...OFFICIAL_CLASS_LEVELS, 'All']);
const CLASS_SPLIT = /\s*(?:,|\/|;|\||&|\bet\b)\s*/i;
const SUBJECT_SPLIT = /\s*(?:,|;|\||&|\bet\b)\s*/i;
const BOOK_CATEGORIES = [
  'Textbook',
  'Study Guide',
  'Reference',
  'Practice Book',
  'Programme',
  'Novel',
  'Other',
];

/**
 * Bare tags that are regenerated from the row metadata. Custom admin tags
 * survive, while old class/type/category tags are replaced when a row is edited.
 */
const REGENERATED_BARE_TAGS = new Set<string>([
  'All',
  'Autre',
  ...OFFICIAL_CLASS_LEVELS,
  ...OFFICIAL_EXAM_TYPES,
  ...BOOK_CATEGORIES,
  'Baccalaureat',
  'Practice',
  'Revision',
]);

function normalizeClassToken(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const lower = value.toLowerCase();
  if (
    lower === 'all' ||
    lower === 'toutes' ||
    lower === 'tous' ||
    lower === 'toutes les classes' ||
    lower === 'toutes classes' ||
    lower === 'toutes series'
  ) {
    return 'All';
  }
  return CLASS_SET.has(value) ? value : null;
}

function resolveClassLevels(
  values: Array<string | string[] | null | undefined>,
): string[] {
  const out: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const items = Array.isArray(value) ? value : [value];
    for (const item of items) {
      for (const part of String(item).split(CLASS_SPLIT)) {
        const level = normalizeClassToken(part);
        if (level && !out.includes(level)) out.push(level);
      }
    }
  }
  return out.length ? out : ['All'];
}

function resolveSubjects(
  values: Array<string | string[] | null | undefined>,
): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const subject = canonicalSubject(trimmed) ?? trimmed;
    if (!out.includes(subject)) out.push(subject);
  };
  for (const value of values) {
    if (!value) continue;
    const items = Array.isArray(value) ? value : [value];
    for (const item of items) {
      for (const part of String(item).split(SUBJECT_SPLIT)) add(part);
    }
  }
  return out.length ? out : ['Général'];
}

/** Classes already stored on a catalogue row (arrays, scalar or cls: tags). */
function existingClasses(row: RawPaper | RawBook): string[] {
  const out: string[] = [];
  const add = (value: string) => {
    if (value && !out.includes(value)) out.push(value);
  };
  for (const value of row.class_levels ?? []) {
    const level = normalizeClassToken(value);
    if (level) add(level);
  }
  if (row.class_level) {
    for (const part of row.class_level.split(CLASS_SPLIT)) {
      const level = normalizeClassToken(part);
      if (level) add(level);
    }
  }
  for (const tag of row.tags ?? []) {
    if (typeof tag === 'string' && tag.startsWith('cls:')) {
      const level = normalizeClassToken(tag.slice(4));
      if (level) add(level);
    }
  }
  return out.length ? out : ['All'];
}

/** Subjects already stored on a catalogue row (arrays, scalar or subj: tags). */
function existingSubjects(row: RawPaper | RawBook): string[] {
  const out: string[] = [];
  const add = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const subject = canonicalSubject(trimmed) ?? trimmed;
    if (!out.includes(subject)) out.push(subject);
  };
  for (const value of row.subjects ?? []) add(value);
  if (row.subject) {
    for (const part of row.subject.split(SUBJECT_SPLIT)) add(part);
  }
  for (const tag of row.tags ?? []) {
    if (typeof tag === 'string' && tag.startsWith('subj:')) add(tag.slice(5));
  }
  return out.length ? out : ['Général'];
}

/**
 * Rebuild paper/book tags in the catalogue convention:
 * `[source, type-or-category, primary-class, ...custom, cls:<level>..., subj:<subject>...]`.
 */
function composeTags(
  existing: string[] | null | undefined,
  kindLabel: string,
  classes: string[],
  subjects: string[],
): string[] {
  const base = (existing ?? []).filter(
    (tag): tag is string =>
      typeof tag === 'string' &&
      tag.length > 0 &&
      !tag.startsWith('cls:') &&
      !tag.startsWith('subj:') &&
      !REGENERATED_BARE_TAGS.has(tag),
  );
  const primaryClass = classes[0] ?? 'All';
  const tags: string[] = ['edusocial', kindLabel, primaryClass];
  for (const tag of base) {
    if (!tags.includes(tag)) tags.push(tag);
  }
  for (const level of classes) {
    if (level !== 'All' && !tags.includes(`cls:${level}`)) tags.push(`cls:${level}`);
  }
  for (const subject of subjects) {
    if (!tags.includes(`subj:${subject}`)) tags.push(`subj:${subject}`);
  }
  return tags;
}

function paperClassScalar(classes: string[]): string {
  return classes.length ? classes.join(', ') : 'All';
}

function bookClassScalar(classes: string[]): string | null {
  if (classes.length === 1 && classes[0] === 'All') return null;
  return classes.length ? classes.join(', ') : null;
}

function nextCatalogueId(rows: Array<{ id: string }>, prefix: string): string {
  let max = 0;
  for (const row of rows) {
    const match = /^edu-[pb]-(\d+)$/.exec(row.id || '');
    if (match) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value > max) max = value;
    }
  }
  return `${prefix}${max + 1}`;
}

/**
 * Validation helper for PDF files
 */
export function validatePDFFile(file: File): { valid: boolean; error?: string } {
  // Check file type
  if (file.type !== 'application/pdf') {
    return { valid: false, error: 'File must be a PDF' };
  }

  // Check file size (max 50MB)
  const maxSize = 50 * 1024 * 1024;
  if (file.size > maxSize) {
    return { valid: false, error: 'File size must be less than 50MB' };
  }

  return { valid: true };
}

class AdminService {
  private paperSource: ContentSource = 'none';
  private bookSource: ContentSource = 'none';

  /** Where the papers shown in the admin came from. */
  getPaperSource(): ContentSource {
    return this.paperSource;
  }

  /** Where the books shown in the admin came from. */
  getBookSource(): ContentSource {
    return this.bookSource;
  }

  /**
   * Upload a PDF to Cloudflare R2.
   * Returns the public storage URL.
   */
  async uploadPDF(
    file: File,
    metadata: {
      title: string;
      subject: string;
      classLevel: string;
      year: number;
      examType: string;
      session: string;
      tags: string[];
      description?: string;
      contentHash: string;
    },
  ): Promise<string> {
    const fileValidation = validatePDFFile(file);
    if (!fileValidation.valid) {
      throw new Error(fileValidation.error);
    }

    // Storage path: {classLevel}/{subject}/{year}/{fileName}
    const sanitizedClassLevel = metadata.classLevel.replace(/\s+/g, '-');
    const sanitizedSubject = metadata.subject.replace(/\s+/g, '-');
    const sanitizedFileName = file.name.replace(/\s+/g, '-');

    const storagePath = `${sanitizedClassLevel}/${sanitizedSubject}/${metadata.year}/${sanitizedFileName}`;

    console.log(`📤 Uploading PDF to ${storageAdapter.providerLabel}:`, storagePath);
    const downloadURL = await storageAdapter.uploadFile(storagePath, file, {
      contentType: 'application/pdf',
    });
    console.log('✅ PDF uploaded successfully:', downloadURL);
    return downloadURL;
  }

  /**
   * Append a paper row to the R2 catalogue. The category file is read with a
   * signed GET (fresh copy), updated, and written back with `no-store`.
   */
  async createPaper(paper: NewExamPaper): Promise<string> {
    console.log(`📝 Creating paper in R2 catalogue: ${paper.title}`);

    const blob = [paper.title, paper.fileName, paper.description].filter(Boolean).join(' ');
    const classes = resolveClassLevels([
      paper.classLevels,
      paper.classLevel,
      parseMentionedClassLevels(blob),
    ]);
    const subjects = resolveSubjects([paper.subjects, paper.subject]);
    const tags = composeTags(paper.tags, paper.examType, classes, subjects);
    const now = new Date().toISOString();

    const paperId = await mutateCatalogueRows('papers', (rows) => {
      const id = nextCatalogueId(rows, 'edu-p-');
      const row: RawPaper = {
        id,
        title: paper.title.trim(),
        subject: subjects.join(', '),
        subjects,
        class_level: paperClassScalar(classes),
        class_levels: classes,
        year: paper.year,
        exam_type: paper.examType,
        session: paper.session,
        system: paper.system || 'apc',
        file_url: paper.fileUrl,
        file_name: paper.fileName,
        file_size: paper.fileSize,
        file_size_formatted: formatBytes(paper.fileSize),
        content_hash: paper.contentHash,
        preview_url: paper.previewUrl ?? null,
        tags,
        description: paper.description?.trim() || undefined,
        downloads: 0,
        created_at: now,
      };
      rows.push(row);
      return id;
    });

    console.log('✅ Paper added to R2 catalogue with ID:', paperId);
    return paperId;
  }

  /**
   * Update paper metadata in the R2 catalogue. Multi-value class/subject arrays
   * from the existing row are preserved when their scalar field is unchanged.
   */
  async updatePaper(paperId: string, updates: PaperUpdates): Promise<void> {
    console.log('📝 Updating paper in R2 catalogue:', paperId);

    await mutateCatalogueRows('papers', (rows) => {
      const row = rows.find((item) => item.id === paperId);
      if (!row) throw new Error('Paper not found');

      const currentClasses = existingClasses(row);
      const currentSubjects = existingSubjects(row);

      const title = updates.title !== undefined ? updates.title.trim() : row.title;
      const examType = updates.examType !== undefined ? updates.examType : row.exam_type;
      const session = updates.session !== undefined ? updates.session : row.session;

      let classes = currentClasses;
      if (updates.classLevels !== undefined) {
        classes = resolveClassLevels([updates.classLevels, updates.classLevel]);
      } else if (updates.classLevel !== undefined && updates.classLevel !== row.class_level) {
        classes = resolveClassLevels([updates.classLevel]);
      }

      let subjects = currentSubjects;
      if (updates.subjects !== undefined) {
        subjects = resolveSubjects([updates.subjects, updates.subject]);
      } else if (updates.subject !== undefined && updates.subject !== row.subject) {
        subjects = resolveSubjects([updates.subject]);
      }

      row.title = title || row.title;
      row.exam_type = examType;
      row.session = session;
      if (updates.year !== undefined) row.year = updates.year;
      if (updates.system !== undefined) row.system = updates.system || 'apc';
      if (updates.description !== undefined) {
        row.description = updates.description.trim() || undefined;
      }
      row.class_level = paperClassScalar(classes);
      row.class_levels = classes;
      row.subject = subjects.join(', ') || row.subject;
      row.subjects = subjects;
      row.tags = composeTags(updates.tags ?? row.tags, examType, classes, subjects);
    });

    console.log('✅ Paper updated in R2 catalogue');
  }

  /** Remove a paper from the R2 catalogue, then clean up its R2 objects. */
  async deletePaper(paperId: string): Promise<void> {
    console.log('🗑️ Deleting paper from R2 catalogue:', paperId);

    const removed = await mutateCatalogueRows('papers', (rows) => {
      const index = rows.findIndex((item) => item.id === paperId);
      if (index === -1) throw new Error('Paper not found');
      return rows.splice(index, 1)[0];
    });

    await this.cleanupStoredObjects([
      { label: 'paper PDF', url: removed.file_url },
      { label: 'paper preview', url: removed.preview_url },
    ]);

    console.log('✅ Paper deleted from R2 catalogue');
  }

  /** Append a book row to the R2 catalogue. */
  async createBook(book: NewLibraryBook): Promise<string> {
    console.log(`📝 Creating book in R2 catalogue: ${book.title}`);

    const classes = resolveClassLevels([book.classLevels, book.classLevel]);
    const subjects = resolveSubjects([book.subjects, book.subject]);
    const tags = composeTags(book.tags, book.category, classes, subjects);
    const now = new Date().toISOString();

    const bookId = await mutateCatalogueRows('books', (rows) => {
      const id = nextCatalogueId(rows, 'edu-b-');
      const row: RawBook = {
        id,
        title: book.title.trim(),
        author: book.author?.trim() || null,
        subject: subjects.join(', '),
        subjects,
        category: book.category,
        system: book.system || 'apc',
        class_level: bookClassScalar(classes),
        class_levels: classes,
        description: book.description?.trim() || null,
        cover_url: book.coverUrl ?? null,
        file_url: book.fileUrl,
        file_name: book.fileName,
        file_size: book.fileSize,
        file_size_formatted: formatBytes(book.fileSize),
        content_hash: book.contentHash,
        tags,
        downloads: 0,
        published_year: book.publishedYear ?? null,
        created_at: now,
      };
      rows.push(row);
      return id;
    });

    console.log('✅ Book added to R2 catalogue with ID:', bookId);
    return bookId;
  }

  /** Remove a book from the R2 catalogue, then clean up its R2 objects. */
  async deleteBook(bookId: string): Promise<void> {
    console.log('🗑️ Deleting book from R2 catalogue:', bookId);

    const removed = await mutateCatalogueRows('books', (rows) => {
      const index = rows.findIndex((item) => item.id === bookId);
      if (index === -1) throw new Error('Book not found');
      return rows.splice(index, 1)[0];
    });

    await this.cleanupStoredObjects([
      { label: 'book PDF', url: removed.file_url },
      { label: 'book cover', url: removed.cover_url },
    ]);

    console.log('✅ Book deleted from R2 catalogue');
  }

  /** Delete R2 objects after the catalogue write. A failed cleanup is logged. */
  private async cleanupStoredObjects(
    objects: Array<{ label: string; url: string | null | undefined }>,
  ): Promise<void> {
    for (const object of objects) {
      if (!object.url) continue;
      try {
        await storageAdapter.deleteFile(object.url);
      } catch (error) {
        console.warn(`⚠️ Could not delete ${object.label} from R2 (${object.url}):`, error);
      }
    }
  }

  /** Storage totals computed from the R2 catalogue. */
  async getStorageAnalytics(): Promise<StorageAnalytics> {
    const summary = await fetchCatalogueSummary();
    return {
      id: 'storage',
      totalFiles: summary.files,
      totalSizeBytes: summary.totalBytes,
      lastUpdated: summary.generatedAt ?? new Date(),
    };
  }

  /** Download analytics computed from the R2 catalogue rows. */
  async getDownloadAnalytics(): Promise<DownloadAnalytics> {
    const catalogue = await fetchCatalogue();
    const papers = catalogue.papers;

    const totalDownloads = papers.reduce((sum, paper) => sum + (paper.downloads || 0), 0);
    const downloadsBySubject: Record<string, number> = {};
    for (const paper of papers) {
      if (!paper.subject) continue;
      downloadsBySubject[paper.subject] =
        (downloadsBySubject[paper.subject] || 0) + (paper.downloads || 0);
    }
    const topPapers = [...papers]
      .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
      .slice(0, 10)
      .map((paper) => ({
        paperId: paper.id,
        title: paper.title,
        downloads: paper.downloads || 0,
      }));

    return {
      id: 'downloads',
      totalDownloads,
      downloadsBySubject,
      topPapers,
      lastUpdated: catalogue.generatedAt ?? new Date(),
    };
  }

  /** Bandwidth analytics are not tracked yet. */
  async getBandwidthUsage(date: string): Promise<BandwidthAnalytics> {
    return {
      id: `bandwidth-${date}`,
      date,
      bytesTransferred: 0,
      downloadCount: 0,
    };
  }

  /** All podcast episodes from the R2 catalogue. */
  async getAllPodcasts(): Promise<RawPodcast[]> {
    const podcasts = await fetchCataloguePodcasts();
    console.info(`?? Admin: R2 catalogue - ${podcasts.length} podcasts`);
    return podcasts;
  }

  /** Append a podcast episode to catalog/podcasts.json. */
  async createPodcast(episode: NewPodcastEpisode): Promise<string> {
    console.log(`?? Creating podcast in R2 catalogue: ${episode.title}`);

    const classes = resolveClassLevels([episode.classLevels, episode.classLevel]);
    const now = new Date().toISOString();
    const id = `pod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const description = episode.description.trim().slice(0, 600);

    await mutateCatalogueRows('podcasts', (rows) => {
      const nextNumber =
        rows.reduce((max, row) => Math.max(max, row.episode_number ?? 0), 0) + 1;
      const row: RawPodcast = {
        id,
        title: episode.title.trim(),
        description,
        subject: episode.subject.trim(),
        author: episode.author?.trim() || 'Go Study',
        system: episode.system || 'apc',
        class_level: bookClassScalar(classes),
        class_levels: classes,
        audio_url: episode.audioUrl,
        file_name: episode.fileName,
        file_size: episode.fileSize,
        file_size_formatted: formatBytes(episode.fileSize),
        duration_seconds: Math.max(0, Math.round(episode.durationSeconds * 10) / 10),
        cover_url: episode.coverUrl ?? null,
        tags: (episode.tags ?? []).filter(Boolean),
        language: episode.language || 'fr',
        episode_number: nextNumber,
        downloads: 0,
        published_at: now,
        created_at: now,
      };
      rows.push(row);
      return id;
    });

    return id;
  }

  /** Remove a podcast episode from the R2 catalogue and clean up its objects. */
  async deletePodcast(episodeId: string): Promise<void> {
    const removed = await mutateCatalogueRows('podcasts', (rows) => {
      const index = rows.findIndex((item) => item.id === episodeId);
      if (index === -1) throw new Error('Podcast episode not found');
      return rows.splice(index, 1)[0];
    });

    await this.cleanupStoredObjects([
      { label: 'podcast audio', url: removed.audio_url },
      { label: 'podcast cover', url: removed.cover_url },
    ]);
  }

  /** Get a single paper by catalogue ID. */
  async getPaper(paperId: string): Promise<ExamPaper | null> {
    const papers = await fetchCataloguePapers();
    return papers.find((paper) => paper.id === paperId) ?? null;
  }

  /** All papers from the R2 catalogue. */
  async getAllPapers(): Promise<ExamPaper[]> {
    console.log('📥 Admin: Fetching all papers from R2 catalogue...');
    const cataloguePapers = await fetchCataloguePapers();
    this.paperSource = cataloguePapers.length > 0 ? 'r2-catalogue' : 'none';
    console.info(`📚 Admin: R2 catalogue — ${cataloguePapers.length} papers`);
    return cataloguePapers;
  }

  /** All books from the R2 catalogue. */
  async getAllBooks(): Promise<LibraryBook[]> {
    console.log('📥 Admin: Fetching all books from R2 catalogue...');
    const catalogueBooks = (await fetchCatalogue()).books;
    this.bookSource = catalogueBooks.length > 0 ? 'r2-catalogue' : 'none';
    console.info(`📚 Admin: R2 catalogue — ${catalogueBooks.length} books`);
    return catalogueBooks;
  }
}

export const adminService = new AdminService();
