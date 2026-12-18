import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { adminService } from '../services/adminService';
import { ExamPaper } from '../types';
import type { LibraryBook } from '../lib/r2-catalog';
import PapersTable from '../components/PapersTable';
import BooksTable from '../components/BooksTable';
import EditForm from '../components/EditForm';
import { BookOpen, FileText, Loader2 } from 'lucide-react';

type Tab = 'papers' | 'books';

export default function Papers() {
  const [papers, setPapers] = useState<ExamPaper[]>([]);
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('papers');
  const [editingPaper, setEditingPaper] = useState<ExamPaper | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingBookId, setDeletingBookId] = useState<string | null>(null);

  useEffect(() => {
    loadLibrary();
  }, []);

  const loadLibrary = async () => {
    try {
      setLoading(true);
      const [fetchedPapers, fetchedBooks] = await Promise.all([
        adminService.getAllPapers(),
        adminService.getAllBooks(),
      ]);
      setPapers(fetchedPapers);
      setBooks(fetchedBooks);
    } catch (error) {
      console.error('Failed to load library:', error);
      toast.error('Failed to load library');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (paper: ExamPaper) => {
    setEditingPaper(paper);
  };

  const handleEditSuccess = () => {
    setEditingPaper(null);
    loadLibrary();
  };

  const handleEditCancel = () => {
    setEditingPaper(null);
  };

  const handleDelete = async (paper: ExamPaper) => {
    if (!confirm(`Are you sure you want to delete "${paper.title}"?`)) {
      return;
    }

    setDeletingId(paper.id);
    try {
      await adminService.deletePaper(paper.id);
      toast.success('Paper deleted successfully');
      loadLibrary();
    } catch (error) {
      console.error('Failed to delete paper:', error);
      toast.error('Failed to delete paper');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteBook = async (book: LibraryBook) => {
    if (!confirm(`Are you sure you want to delete "${book.title}"?`)) {
      return;
    }

    setDeletingBookId(book.id);
    try {
      await adminService.deleteBook(book.id);
      toast.success('Book deleted successfully');
      loadLibrary();
    } catch (error) {
      console.error('Failed to delete book:', error);
      toast.error('Failed to delete book');
    } finally {
      setDeletingBookId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Manage Library</h1>
        <p className="text-gray-400 mt-1">
          {papers.length} papers · {books.length} books
        </p>
      </div>

      <div className="mb-6 flex items-start gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-emerald-100">
        <div className="text-sm">
          <p className="font-semibold text-emerald-200">R2 catalogue</p>
          <p className="mt-1 text-emerald-100/90">
            Showing the same rows the app serves. Edits and deletes write{' '}
            <code className="rounded bg-black/30 px-1">catalog/papers.json</code> or{' '}
            <code className="rounded bg-black/30 px-1">catalog/books.json</code> in R2 and remove the stored R2 objects.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setTab('papers')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            tab === 'papers'
              ? 'bg-indigo-600 text-white'
              : 'bg-[#1a1d2e] text-gray-300 border border-gray-800 hover:bg-[#22252f]'
          }`}
        >
          <FileText className="h-4 w-4" />
          Papers
          <span className="text-xs opacity-80">({papers.length})</span>
        </button>
        <button
          onClick={() => setTab('books')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            tab === 'books'
              ? 'bg-emerald-600 text-white'
              : 'bg-[#1a1d2e] text-gray-300 border border-gray-800 hover:bg-[#22252f]'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          Books
          <span className="text-xs opacity-80">({books.length})</span>
        </button>
      </div>

      {tab === 'papers' ? (
        <PapersTable
          papers={papers}
          onEdit={handleEdit}
          onDelete={handleDelete}
          deletingId={deletingId}
        />
      ) : (
        <BooksTable
          books={books}
          onDelete={handleDeleteBook}
          deletingId={deletingBookId}
        />
      )}

      {/* Edit Modal */}
      {editingPaper && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#1a1d2e] border border-gray-800 rounded-xl p-6 max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <h2 className="text-2xl font-bold text-white mb-6">Edit Paper</h2>
            <EditForm
              paper={editingPaper}
              onSuccess={handleEditSuccess}
              onCancel={handleEditCancel}
            />
          </div>
        </div>
      )}
    </div>
  );
}
