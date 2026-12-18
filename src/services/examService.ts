import { ExamPaper, FilterCriteria, CachedPaper } from '@/types/exam-library';
import { cacheService } from './cacheService';
import { fetchStaticPaperRows, type SupabasePaperRow } from './staticCatalog';
import {
  collectPaperSubjects,
  paperMatchesClassFilter,
  paperMatchesSubjectFilter,
  uniqueSubjectsFromPapers,
} from '@/lib/library-filters';

const SAMPLE_PAPERS: ExamPaper[] = [
  {
    id: "sample-math-tle-c-2024",
    title: "Baccalauréat Mathématiques Terminale C 2024",
    subject: "Mathématiques",
    classLevel: "Terminale",
    year: 2024,
    examType: "Baccalauréat",
    session: "Annuel",
    system: "apc",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    fileName: "Math_TleC_Bac_2024.pdf",
    fileSize: 2450000,
    fileSizeFormatted: "2.45 MB",
    contentHash: "hash_math_2024",
    uploadDate: { seconds: Math.floor(Date.now()/1000), nanoseconds: 0, toDate: () => new Date() } as any,
    downloads: 142,
    tags: ["Maths", "Bac", "Tle C"],
    description: "Épreuve officielle de Mathématiques de la session 2024 pour la série C."
  },
  {
    id: "sample-pc-1ere-d-2023",
    title: "Probatoire Physique-Chimie Première D 2023",
    subject: "Physique",
    classLevel: "1ère",
    year: 2023,
    examType: "Probatoire",
    session: "1er Trimestre",
    system: "apc",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    fileName: "Physique_1ereD_Prob_2023.pdf",
    fileSize: 1890000,
    fileSizeFormatted: "1.89 MB",
    contentHash: "hash_pc_2023",
    uploadDate: { seconds: Math.floor(Date.now()/1000), nanoseconds: 0, toDate: () => new Date() } as any,
    downloads: 98,
    tags: ["Physique", "Probatoire"],
    description: "Sujet de révision Physique-Chimie Première D."
  },
  {
    id: "sample-svt-tle-d-2024",
    title: "Baccalauréat SVT Terminale D 2024",
    subject: "SVT",
    classLevel: "Terminale",
    year: 2024,
    examType: "Baccalauréat",
    session: "Annuel",
    system: "apc",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    fileName: "SVT_TleD_Bac_2024.pdf",
    fileSize: 3100000,
    fileSizeFormatted: "3.10 MB",
    contentHash: "hash_svt_2024",
    uploadDate: { seconds: Math.floor(Date.now()/1000), nanoseconds: 0, toDate: () => new Date() } as any,
    downloads: 215,
    tags: ["SVT", "Bac", "Tle D"],
    description: "Épreuve complète des Sciences de la Vie et de la Terre."
  },
  {
    id: "sample-info-3eme-2024",
    title: "BEPC Informatique 3ème 2024",
    subject: "Informatique",
    classLevel: "3ème",
    year: 2024,
    examType: "BEPC",
    session: "2ème Trimestre",
    system: "apc",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    fileName: "Informatique_3eme_BEPC_2024.pdf",
    fileSize: 1200000,
    fileSizeFormatted: "1.20 MB",
    contentHash: "hash_info_2024",
    uploadDate: { seconds: Math.floor(Date.now()/1000), nanoseconds: 0, toDate: () => new Date() } as any,
    downloads: 74,
    tags: ["Informatique", "BEPC"],
    description: "Sujet BEPC Informatique théorique et pratique."
  },
  {
    id: "sample-philo-tle-a-2024",
    title: "Baccalauréat Philosophie Terminale A 2024",
    subject: "Philosophie",
    classLevel: "Terminale",
    year: 2024,
    examType: "Baccalauréat",
    session: "Annuel",
    system: "apc",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    fileName: "Philo_TleA_Bac_2024.pdf",
    fileSize: 1450000,
    fileSizeFormatted: "1.45 MB",
    contentHash: "hash_philo_2024",
    uploadDate: { seconds: Math.floor(Date.now()/1000), nanoseconds: 0, toDate: () => new Date() } as any,
    downloads: 160,
    tags: ["Philosophie", "Bac", "Tle A"],
    description: "Sujets de dissertation et étude de texte Philosophie."
  },
  {
    id: "sample-gst-101-2024",
    title: "GST 101: Use of English & Communication Skills 2024",
    subject: "English",
    classLevel: "100",
    year: 2024,
    examType: "Semester Exam",
    session: "First Semester",
    system: "nigerian_university",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    fileName: "GST101_Past_Questions_2024.pdf",
    fileSize: 1500000,
    fileSizeFormatted: "1.50 MB",
    contentHash: "hash_gst101",
    uploadDate: { seconds: Math.floor(Date.now()/1000), nanoseconds: 0, toDate: () => new Date() } as any,
    downloads: 410,
    tags: ["GST101", "100 Level", "Nigerian Uni"],
    description: "General Studies 101 past exam questions and answers."
  },
  {
    id: "sample-mat-101-2024",
    title: "MAT 101: General Mathematics I (Algebra & Trigonometry)",
    subject: "Mathematics",
    classLevel: "100",
    year: 2024,
    examType: "Semester Exam",
    session: "First Semester",
    system: "nigerian_university",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    fileName: "MAT101_Past_Questions_2024.pdf",
    fileSize: 2200000,
    fileSizeFormatted: "2.20 MB",
    contentHash: "hash_mat101",
    uploadDate: { seconds: Math.floor(Date.now()/1000), nanoseconds: 0, toDate: () => new Date() } as any,
    downloads: 480,
    tags: ["MAT101", "100 Level"],
    description: "MAT 101 university semester past paper."
  }
];

class ExamService {
  /**
   * Convert a catalogue paper row to the shape used by the screens.
   */
  private convertToExamPaper(paper: SupabasePaperRow): ExamPaper {
    return {
      id: paper.id,
      title: paper.title,
      subject: paper.subject,
      classLevel: paper.class_level as any,
      year: paper.year,
      examType: paper.exam_type as any,
      session: paper.session as any,
      system: paper.system || 'apc',
      fileUrl: paper.file_url,
      fileName: paper.file_name,
      fileSize: paper.file_size,
      fileSizeFormatted: paper.file_size_formatted,
      contentHash: paper.content_hash,
      uploadDate: {
        seconds: Math.floor(new Date(paper.created_at).getTime() / 1000),
        nanoseconds: 0,
        toDate: () => new Date(paper.created_at)
      } as any,
      downloads: paper.downloads,
      tags: paper.tags,
      description: paper.description,
      preview_url: paper.preview_url ?? undefined,
      classLevels: paper.class_levels as any,
      subjects: paper.subjects,
    };
  }

  /**
   * Fetch all exam papers.
   *
   * The R2 catalogue (`catalog/papers.json`) is the only network source: it
   * ships next to the PDFs and already carries the final file URLs. When it is
   * unreachable we keep working from the IndexedDB cache, and only use the
   * bundled samples as a last resort.
   */
  async fetchPapers(): Promise<ExamPaper[]> {
    const staticRows = await fetchStaticPaperRows();
    if (staticRows.length > 0) {
      const papers = staticRows
        .map((p) => this.convertToExamPaper(p))
        .sort((a, b) => b.year - a.year);
      try {
        await cacheService.cachePapers(papers);
      } catch (cacheError) {
        console.warn('⚠️ ExamService: Failed to cache catalogue papers:', cacheError);
      }
      return papers;
    }

    const cachedPapers = await this.getCachedPapers();
    if (cachedPapers.length > 0) {
      console.log(`📦 ExamService: Using ${cachedPapers.length} cached papers`);
      return cachedPapers.map(this.convertCachedToExamPaper);
    }

    console.log('ℹ️ ExamService: Returning fallback sample papers');
    return SAMPLE_PAPERS;
  }

  /**
   * Fetch papers with filters applied (client-side, multi-value aware).
   */
  async fetchPapersWithFilters(filters: FilterCriteria): Promise<ExamPaper[]> {
    const papers = await this.fetchPapers();
    return papers.filter((paper) => this.matchesFilters(paper, filters));
  }

  private matchesFilters(paper: ExamPaper, filters: FilterCriteria): boolean {
    if (filters.classLevel && !paperMatchesClassFilter(paper, filters.classLevel)) return false;
    if (filters.subject && !paperMatchesSubjectFilter(paper, filters.subject)) return false;
    if (filters.year && paper.year !== filters.year) return false;
    if (filters.examType && paper.examType !== filters.examType) return false;
    return true;
  }

  /**
   * Convert CachedPaper to ExamPaper format
   */
  private convertCachedToExamPaper(cached: CachedPaper): ExamPaper {
    return {
      id: cached.id,
      title: cached.title,
      subject: cached.subject,
      classLevel: cached.classLevel,
      year: cached.year,
      examType: cached.examType,
      session: cached.session,
      fileUrl: cached.fileUrl ?? '',
      fileName: cached.fileName ?? '',
      fileSize: cached.fileSize,
      fileSizeFormatted: cached.fileSizeFormatted,
      contentHash: cached.contentHash ?? '',
      uploadDate: {
        seconds: new Date(cached.uploadDate).getTime() / 1000,
        nanoseconds: 0,
        toDate: () => new Date(cached.uploadDate)
      } as any,
      downloads: cached.downloads,
      tags: cached.tags,
      description: cached.description,
      preview_url: cached.preview_url,
      classLevels: cached.classLevels,
      subjects: cached.subjects,
    };
  }

  /**
   * Search papers by title or subject.
   */
  async searchPapers(searchQuery: string): Promise<ExamPaper[]> {
    const allPapers = await this.fetchPapers();
    const searchLower = searchQuery.trim().toLowerCase();
    if (!searchLower) return allPapers;
    return allPapers.filter((paper) =>
      paper.title.toLowerCase().includes(searchLower) ||
      paper.subject.toLowerCase().includes(searchLower) ||
      collectPaperSubjects(paper).some((subject) => subject.toLowerCase().includes(searchLower))
    );
  }

  /**
   * Get single paper by ID.
   */
  async getPaper(paperId: string): Promise<ExamPaper | null> {
    const staticRows = await fetchStaticPaperRows();
    const staticMatch = staticRows.find((p) => p.id === paperId);
    if (staticMatch) return this.convertToExamPaper(staticMatch);

    const cachedPapers = await this.getCachedPapers();
    const cachedMatch = cachedPapers.find((p) => p.id === paperId);
    if (cachedMatch) return this.convertCachedToExamPaper(cachedMatch);

    return SAMPLE_PAPERS.find((p) => p.id === paperId) ?? null;
  }

  /**
   * Get cached papers from IndexedDB (offline mode)
   */
  async getCachedPapers(): Promise<CachedPaper[]> {
    return cacheService.getCachedPapers();
  }

  /**
   * Download counts are analytics only. The catalogue is read-only, so there
   * is nothing to increment remotely; local analytics keep working.
   */
  async incrementDownloadCount(paperId: string): Promise<void> {
    console.debug(`📊 Download counted locally for ${paperId}`);
  }

  /**
   * Get unique subjects from all papers
   */
  async getUniqueSubjects(): Promise<string[]> {
    const papers = await this.fetchPapers();
    return uniqueSubjectsFromPapers(papers);
  }

  /**
   * Get unique years from all papers
   */
  async getUniqueYears(): Promise<number[]> {
    const papers = await this.fetchPapers();
    const years = new Set(papers.map(p => p.year));
    return Array.from(years).sort((a, b) => b - a);
  }
}

export const examService = new ExamService();
