import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Headphones,
  Image as ImageIcon,
  Loader2,
  Play,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { storageAdapter } from '../lib/storage-adapter';
import { adminService } from '../services/adminService';
import type { RawPodcast } from '../lib/r2-catalog';
import { OFFICIAL_CLASS_LEVELS } from '@app/lib/library-filters';

const PODCAST_SUBJECTS = [
  'Histoire',
  'Géographie',
  'ECM',
  'Français',
  'Philosophie',
  'Anglais',
  'Espagnol',
  'Allemand',
  'Mathématiques',
  'SVT',
  'PCT',
  'Économie',
  'Informatique',
  'Autre',
];

const SYSTEMS = [
  { value: 'apc', label: 'APC (Togo)' },
  { value: 'french', label: 'French' },
  { value: 'english', label: 'English / Nigerian' },
  { value: 'all', label: 'All systems' },
];

interface FormData {
  title: string;
  description: string;
  subject: string;
  author: string;
  system: string;
  classLevel: string;
  language: string;
  tags: string;
}

const emptyForm: FormData = {
  title: '',
  description: '',
  subject: '',
  author: 'Go Study',
  system: 'apc',
  classLevel: 'All',
  language: 'fr',
  tags: '',
};

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function readAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const cleanup = () => URL.revokeObjectURL(url);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      cleanup();
      resolve(duration);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = url;
  });
}

export default function PodcastUploadForm() {
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [duration, setDuration] = useState(0);
  const [formData, setFormData] = useState<FormData>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [episodes, setEpisodes] = useState<RawPodcast[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadEpisodes = useCallback(async () => {
    try {
      setLoadingList(true);
      setEpisodes(await adminService.getAllPodcasts());
    } catch (error) {
      console.error('Failed to load podcasts:', error);
      toast.error('Could not load podcast episodes');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadEpisodes();
  }, [loadEpisodes]);

  const handleAudioChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      setErrors((prev) => ({ ...prev, audio: 'Must be an audio file (MP3 recommended)' }));
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setErrors((prev) => ({ ...prev, audio: 'Max file size is 100MB' }));
      return;
    }
    const nextErrors = { ...errors };
    delete nextErrors.audio;
    setErrors(nextErrors);
    setAudioFile(file);
    const seconds = await readAudioDuration(file);
    setDuration(seconds);
    if (!formData.title.trim()) {
      setFormData((prev) => ({
        ...prev,
        title: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim(),
      }));
    }
  };

  const handleCoverChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrors((prev) => ({ ...prev, cover: 'Must be an image file' }));
      return;
    }
    setCoverFile(file);
    const nextErrors = { ...errors };
    delete nextErrors.cover;
    setErrors(nextErrors);
  };

  const handleChange = (
    event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      const nextErrors = { ...errors };
      delete nextErrors[name];
      setErrors(nextErrors);
    }
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!audioFile) nextErrors.audio = 'Audio file is required';
    if (!formData.title.trim() || formData.title.trim().length < 2) {
      nextErrors.title = 'Title is required (min 2 chars)';
    }
    if (!formData.description.trim()) nextErrors.description = 'Description is required';
    if (!formData.subject) nextErrors.subject = 'Subject is required';
    if (!formData.system) nextErrors.system = 'System is required';
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const reset = () => {
    setAudioFile(null);
    setCoverFile(null);
    setDuration(0);
    setFormData(emptyForm);
    setErrors({});
    setProgress(0);
    const audioInput = document.getElementById('podcast-audio') as HTMLInputElement | null;
    const coverInput = document.getElementById('podcast-cover') as HTMLInputElement | null;
    if (audioInput) audioInput.value = '';
    if (coverInput) coverInput.value = '';
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate() || !audioFile) return;

    setUploading(true);
    setProgress(0);

    let uploadedAudioUrl: string | null = null;
    let uploadedCoverUrl: string | null = null;
    let rowCreated = false;

    try {
      setProgress(10);
      const safeName = audioFile.name.replace(/\s+/g, '-');
      const fileName = `podcasts/audio/${Date.now()}_${safeName}`;
      const audioUrl = await storageAdapter.uploadFile(fileName, audioFile, {
        contentType: audioFile.type || 'audio/mpeg',
      });
      uploadedAudioUrl = audioUrl;
      setProgress(55);

      let coverUrl: string | null = null;
      if (coverFile) {
        try {
          const coverName = `podcast-covers/${Date.now()}_${coverFile.name.replace(/\s+/g, '-')}`;
          coverUrl = await storageAdapter.uploadFile(coverName, coverFile);
          uploadedCoverUrl = coverUrl;
        } catch {
          /* cover is optional */
        }
      }
      setProgress(80);

      const classLevel = formData.classLevel.trim() || 'All';
      const tags = formData.tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean);

      await adminService.createPodcast({
        title: formData.title.trim(),
        description: formData.description.trim(),
        subject: formData.subject,
        author: formData.author.trim() || 'Go Study',
        system: formData.system,
        classLevel,
        classLevels: [classLevel],
        audioUrl,
        fileName: audioFile.name,
        fileSize: audioFile.size,
        durationSeconds: duration,
        coverUrl,
        tags,
        language: formData.language,
      });
      rowCreated = true;
      setProgress(100);
      toast.success('Podcast episode uploaded!');
      await loadEpisodes();
      setTimeout(() => {
        reset();
        setUploading(false);
      }, 700);
    } catch (error) {
      console.error('Podcast upload error:', error);
      if (!rowCreated) {
        for (const url of [uploadedCoverUrl, uploadedAudioUrl]) {
          if (!url) continue;
          await storageAdapter.deleteFile(url).catch(() => {
            /* best-effort rollback */
          });
        }
      }
      toast.error(error instanceof Error ? error.message : 'Upload failed');
      setUploading(false);
      setProgress(0);
    }
  };

  const handleDelete = async (episode: RawPodcast) => {
    if (!window.confirm(`Delete "${episode.title}"? This removes the episode and its audio file.`)) {
      return;
    }
    setDeletingId(episode.id);
    try {
      await adminService.deletePodcast(episode.id);
      toast.success('Podcast episode deleted');
      await loadEpisodes();
    } catch (error) {
      console.error('Failed to delete podcast:', error);
      toast.error(error instanceof Error ? error.message : 'Delete failed');
    } finally {
      setDeletingId(null);
    }
  };

  const inputClass =
    'w-full px-3 py-2 border border-gray-700 bg-[#0f1117] text-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none text-sm';
  const labelClass = 'block text-sm font-medium text-gray-300 mb-2';

  return (
    <div className="space-y-8">
      <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-6">
        {/* Audio file */}
        <div className="bg-[#1a1d2e] rounded-lg border border-gray-800 p-6">
          <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Headphones className="h-5 w-5" /> Podcast Audio
          </h2>
          <div className="space-y-4">
            <div>
              <label htmlFor="podcast-audio" className={labelClass}>
                Audio File * <span className="text-gray-500">(MP3 recommended, max 100MB)</span>
              </label>
              <input
                id="podcast-audio"
                type="file"
                accept="audio/*"
                onChange={handleAudioChange}
                disabled={uploading}
                className="block w-full text-sm text-gray-300 border border-gray-700 rounded-lg cursor-pointer bg-[#0f1117] focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
              />
              {errors.audio && (
                <p className="mt-1 text-sm text-red-500 flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" />
                  {errors.audio}
                </p>
              )}
              {audioFile && (
                <p className="mt-2 text-xs text-gray-400">
                  {audioFile.name} — {formatBytes(audioFile.size)}
                  {duration > 0 ? ` — ${formatDuration(duration)}` : ''}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="podcast-cover" className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <ImageIcon className="h-4 w-4" /> Cover Image{' '}
                  <span className="text-gray-500">(optional)</span>
                </span>
              </label>
              <input
                id="podcast-cover"
                type="file"
                accept="image/*"
                onChange={handleCoverChange}
                disabled={uploading}
                className="block w-full text-sm text-gray-300 border border-gray-700 rounded-lg cursor-pointer bg-[#0f1117] focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
              />
              {errors.cover && (
                <p className="mt-1 text-sm text-red-500 flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" />
                  {errors.cover}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Metadata */}
        <div className="bg-[#1a1d2e] rounded-lg border border-gray-800 p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Episode Details</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className={labelClass}>Title *</label>
              <input
                name="title"
                type="text"
                value={formData.title}
                onChange={handleChange}
                disabled={uploading}
                className={inputClass}
              />
              {errors.title && (
                <p className="mt-1 text-sm text-red-500 flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" />
                  {errors.title}
                </p>
              )}
            </div>

            <div className="md:col-span-2">
              <label className={labelClass}>Description *</label>
              <textarea
                name="description"
                rows={3}
                value={formData.description}
                onChange={handleChange}
                disabled={uploading}
                className={inputClass}
              />
              {errors.description && (
                <p className="mt-1 text-sm text-red-500 flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" />
                  {errors.description}
                </p>
              )}
            </div>

            <div>
              <label className={labelClass}>Subject *</label>
              <select
                name="subject"
                value={formData.subject}
                onChange={handleChange}
                disabled={uploading}
                className={inputClass}
              >
                <option value="">Select subject</option>
                {PODCAST_SUBJECTS.map((subject) => (
                  <option key={subject} value={subject}>
                    {subject}
                  </option>
                ))}
              </select>
              {errors.subject && (
                <p className="mt-1 text-sm text-red-500 flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" />
                  {errors.subject}
                </p>
              )}
            </div>

            <div>
              <label className={labelClass}>System *</label>
              <select
                name="system"
                value={formData.system}
                onChange={handleChange}
                disabled={uploading}
                className={inputClass}
              >
                {SYSTEMS.map((system) => (
                  <option key={system.value} value={system.value}>
                    {system.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Class Level</label>
              <select
                name="classLevel"
                value={formData.classLevel}
                onChange={handleChange}
                disabled={uploading}
                className={inputClass}
              >
                {['All', ...OFFICIAL_CLASS_LEVELS].map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Author</label>
              <input
                name="author"
                type="text"
                value={formData.author}
                onChange={handleChange}
                disabled={uploading}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Audio Language</label>
              <select
                name="language"
                value={formData.language}
                onChange={handleChange}
                disabled={uploading}
                className={inputClass}
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className={labelClass}>Tags (comma-separated)</label>
              <input
                name="tags"
                type="text"
                value={formData.tags}
                onChange={handleChange}
                disabled={uploading}
                placeholder="Histoire, Traite atlantique, Afrique de l'Ouest"
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {uploading && (
          <div className="bg-[#1a1d2e] rounded-lg border border-gray-800 p-3">
            <div className="w-full bg-gray-800 rounded-full h-2">
              <div
                className="bg-indigo-600 h-2 rounded-full transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-gray-400 mt-2">{progress}%</p>
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={uploading}
            className="flex-1 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-medium py-2.5 px-4 rounded-lg transition-colors"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Uploading...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" /> Upload Episode
              </>
            )}
          </button>
          <button
            type="button"
            onClick={reset}
            disabled={uploading}
            className="px-4 py-2.5 border border-gray-700 text-gray-300 rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
          >
            Reset
          </button>
        </div>
      </form>

      {/* Published episodes */}
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Play className="h-5 w-5" /> Published Episodes ({episodes.length})
          </h2>
          <button
            type="button"
            onClick={() => void loadEpisodes()}
            disabled={loadingList}
            className="text-sm text-indigo-400 hover:underline disabled:opacity-50"
          >
            Refresh
          </button>
        </div>

        {loadingList ? (
          <div className="flex items-center justify-center py-10 text-gray-500 gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading catalogue...
          </div>
        ) : episodes.length === 0 ? (
          <div className="bg-[#1a1d2e] border border-gray-800 rounded-xl p-8 text-center text-gray-500">
            No podcast episodes published yet.
          </div>
        ) : (
          <div className="space-y-3">
            {episodes.map((episode) => (
              <div
                key={episode.id}
                className="bg-[#1a1d2e] border border-gray-800 rounded-xl p-4 flex items-start gap-3"
              >
                <div className="h-10 w-10 shrink-0 rounded-lg bg-indigo-500/15 text-indigo-300 flex items-center justify-center">
                  <Headphones className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-white text-sm line-clamp-2">
                    {episode.title}
                  </h3>
                  <p className="text-xs text-gray-400 mt-1 line-clamp-2">
                    {episode.description}
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-semibold">
                      {episode.subject}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-gray-800 text-gray-400 font-semibold">
                      {episode.class_level || 'All'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-gray-800 text-gray-400 font-semibold">
                      {episode.system}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-gray-800 text-gray-400 font-semibold">
                      {formatDuration(episode.duration_seconds)} · {episode.file_size_formatted || formatBytes(episode.file_size)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(episode)}
                  disabled={deletingId === episode.id}
                  className="p-2 rounded-lg text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                  title="Delete episode"
                >
                  {deletingId === episode.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
