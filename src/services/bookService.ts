import { LibraryBook, BookFilterCriteria, CachedBook } from '@/types/exam-library';
import { cacheService } from './cacheService';
import { fetchStaticBookRows, type SupabaseBookRow } from './staticCatalog';
import {
  paperMatchesClassFilter,
  paperMatchesSubjectFilter,
} from '@/lib/library-filters';

const SAMPLE_BOOKS: LibraryBook[] = [
  {
    id: "sample-book-math-tle",
    title: "Guide Pédagogique Mathématiques Terminale C & D",
    author: "Collection CIAM / EDICEF",
    subject: "Mathématiques",
    category: "Manuel Scolaire",
    system: "apc",
    class_level: "Terminale",
    description: "Manuel officiel CIAM complet couvrant l'analyse, l'algèbre et la géométrie vectorielle.",
    cover_url: null,
    file_url: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    file_name: "CIAM_Maths_Terminale.pdf",
    file_size: 4500000,
    file_size_formatted: "4.50 MB",
    tags: ["Maths", "CIAM", "Tle"],
    downloads: 320,
    published_year: 2023,
    created_at: new Date().toISOString()
  },
  {
    id: "sample-book-pc-1ere",
    title: "Physique Chimie Collection Eurin-Gié 1ère",
    author: "Eurin-Gié",
    subject: "Physique",
    category: "Manuel Scolaire",
    system: "apc",
    class_level: "1ère",
    description: "Mécanique, électricité, optique et chimie organique avec exercices corrigés.",
    cover_url: null,
    file_url: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    file_name: "Eurin_Gie_Physique_1ere.pdf",
    file_size: 3800000,
    file_size_formatted: "3.80 MB",
    tags: ["Physique", "Chimie", "1ère"],
    downloads: 210,
    published_year: 2022,
    created_at: new Date().toISOString()
  }
];

/** A book belongs to a system when it matches, or when it is universal ("all"). */
function bookMatchesSystem(book: LibraryBook, system: string | undefined): boolean {
  if (!system) return true;
  const value = (book.system || '').toLowerCase();
  return value === system.toLowerCase() || value === 'all';
}

class BookService {
  /**
   * Convert a catalogue book row to the shape used by the screens.
   */
  private convertToLibraryBook(book: SupabaseBookRow): LibraryBook {
    return {
      id: book.id,
      title: book.title,
      author: book.author,
      subject: book.subject,
      subjects: book.subjects,
      category: book.category,
      system: book.system,
      class_level: book.class_level,
      class_levels: book.class_levels,
      description: book.description,
      cover_url: book.cover_url,
      file_url: book.file_url,
      file_name: book.file_name,
      file_size: book.file_size,
      file_size_formatted: book.file_size_formatted,
      tags: book.tags,
      downloads: book.downloads,
      published_year: book.published_year,
      created_at: book.created_at,
    };
  }

  /**
   * Fetch all books.
   *
   * The R2 catalogue (`catalog/books.json`) is the only network source. When it
   * is unreachable we use the IndexedDB cache, then the bundled samples.
   */
  async fetchBooks(): Promise<LibraryBook[]> {
    const staticRows = await fetchStaticBookRows();
    if (staticRows.length > 0) {
      const books = staticRows
        .map((b) => this.convertToLibraryBook(b))
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      try {
        await cacheService.cacheBooks(books);
      } catch (cacheError) {
        console.warn('⚠️ Failed to cache catalogue books:', cacheError);
      }
      return books;
    }

    const cachedBooks = await this.getCachedBooks();
    if (cachedBooks.length > 0) {
      console.log(`📦 Using ${cachedBooks.length} cached books`);
      return cachedBooks.map(this.convertCachedToLibraryBook);
    }

    console.log('ℹ️ Returning fallback sample books');
    return SAMPLE_BOOKS;
  }

  /**
   * Fetch books with filters applied (client-side, multi-value aware).
   */
  async getBooks(filters?: BookFilterCriteria): Promise<LibraryBook[]> {
    const books = await this.fetchBooks();
    if (!filters) return books;
    return books.filter((book) => this.matchesFilters(book, filters));
  }

  private matchesFilters(book: LibraryBook, filters: BookFilterCriteria): boolean {
    if (filters.category && book.category !== filters.category) return false;
    if (filters.subject && !paperMatchesSubjectFilter(book, filters.subject)) return false;
    if (!bookMatchesSystem(book, filters.system)) return false;
    if (filters.classLevel && !paperMatchesClassFilter(book, filters.classLevel)) return false;
    return true;
  }

  /**
   * Client-side filtering helper
   */
  private filterBooksClientSide(books: CachedBook[], filters?: BookFilterCriteria): LibraryBook[] {
    const mapped = books.map(this.convertCachedToLibraryBook);
    if (!filters) return mapped;
    return mapped.filter((book) => this.matchesFilters(book, filters));
  }

  /**
   * Convert CachedBook to LibraryBook format
   */
  private convertCachedToLibraryBook(cached: CachedBook): LibraryBook {
    return {
      id: cached.id,
      title: cached.title,
      author: cached.author,
      subject: cached.subject,
      subjects: cached.subjects,
      category: cached.category,
      system: cached.system ?? '', // Not available in older cached rows
      class_level: cached.classLevel ?? null,
      class_levels: cached.classLevels,
      description: cached.description ?? null,
      cover_url: cached.coverUrl ?? null,
      file_url: cached.fileUrl ?? '',
      file_name: cached.fileName ?? '',
      file_size: cached.fileSize,
      file_size_formatted: cached.fileSizeFormatted,
      tags: cached.tags,
      downloads: cached.downloads,
      published_year: cached.publishedYear,
      created_at: cached.lastFetched
    };
  }

  /**
   * Search books by title, author, or subject
   */
  async searchBooks(searchQuery: string): Promise<LibraryBook[]> {
    const allBooks = await this.fetchBooks();
    const searchLower = searchQuery.trim().toLowerCase();
    if (!searchLower) return allBooks;
    return allBooks.filter(book =>
      book.title.toLowerCase().includes(searchLower) ||
      (book.author && book.author.toLowerCase().includes(searchLower)) ||
      book.subject.toLowerCase().includes(searchLower)
    );
  }

  /**
   * Get single book by ID
   */
  async getBook(bookId: string): Promise<LibraryBook | null> {
    const staticRows = await fetchStaticBookRows();
    const staticMatch = staticRows.find((b) => b.id === bookId);
    if (staticMatch) return this.convertToLibraryBook(staticMatch);

    const cachedBooks = await cacheService.getCachedBooks();
    const cachedBook = cachedBooks.find(b => b.id === bookId);
    if (cachedBook) {
      return this.convertCachedToLibraryBook(cachedBook);
    }

    return SAMPLE_BOOKS.find((b) => b.id === bookId) ?? null;
  }

  /**
   * Get cached books from IndexedDB (offline mode)
   */
  async getCachedBooks(): Promise<CachedBook[]> {
    return cacheService.getCachedBooks();
  }

  /**
   * Download counts are analytics only. The catalogue is read-only, so there
   * is nothing to increment remotely.
   */
  async incrementDownloadCount(bookId: string): Promise<void> {
    console.debug(`📊 Download counted locally for book ${bookId}`);
  }

  /**
   * Get unique categories from all books
   */
  async getUniqueCategories(): Promise<string[]> {
    const books = await this.fetchBooks();
    const categories = new Set(books.map(b => b.category));
    return Array.from(categories).sort();
  }

  /**
   * Get unique subjects from all books
   */
  async getUniqueSubjects(): Promise<string[]> {
    const books = await this.fetchBooks();
    const subjects = new Set(books.map(b => b.subject));
    return Array.from(subjects).sort();
  }

  /**
   * Get books by system (for filtering by grading system)
   */
  async getBooksBySystem(system: string): Promise<LibraryBook[]> {
    return this.getBooks({ system });
  }

  /**
   * Get books by category
   */
  async getBooksByCategory(category: string): Promise<LibraryBook[]> {
    return this.getBooks({ category });
  }

  /**
   * Get books by subject
   */
  async getBooksBySubject(subject: string): Promise<LibraryBook[]> {
    return this.getBooks({ subject });
  }
}

export const bookService = new BookService();
