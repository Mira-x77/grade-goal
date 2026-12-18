/**
 * Generate preview_url thumbnails for exam papers / library books.
 *
 *   node scripts/backfill-paper-previews.mjs                      # dry-run, missing only
 *   node scripts/backfill-paper-previews.mjs --execute            # upload + update DB, missing only
 *   node scripts/backfill-paper-previews.mjs --execute --all      # regenerate EVERY paper/book
 *   node scripts/backfill-paper-previews.mjs --execute --all --concurrency=4
 *   node scripts/backfill-paper-previews.mjs --execute --system=apc
 *   node scripts/backfill-paper-previews.mjs --execute --all --papers-only
 *
 * Each PDF is rendered to a watermarked first-page JPEG (same renderer as the
 * admin panel) and written to `previews/preview_<slug>.jpg` (papers) or
 * `book-covers/preview_<slug>.jpg` (books). `--all` scans and corrects every
 * existing thumbnail (legacy PNGs, oversized files, mismatched screenshots).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { generatePdfPreviewJpeg } from './lib/pdf-preview-node.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.join(ROOT, 'exam-library-admin', '.env'));
loadEnvFile(path.join(ROOT, '.env'));

const EXECUTE = process.argv.includes('--execute');
const ALL = process.argv.includes('--all');
const FRESH = process.argv.includes('--fresh');
const PAPERS_ONLY = process.argv.includes('--papers-only');
const BOOKS_ONLY = process.argv.includes('--books-only');
const STATE_FILE = path.join(__dirname, '.preview-scan-state.json');

function loadDoneState() {
  if (FRESH) return new Set();
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return new Set(Array.isArray(parsed.done) ? parsed.done : []);
  } catch {
    return new Set();
  }
}

const DONE_IDS = EXECUTE ? loadDoneState() : new Set();

function saveDoneState() {
  if (!EXECUTE) return;
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), done: [...DONE_IDS] }));
  } catch {
    /* best effort */
  }
}
const CONCURRENCY = Math.max(
  1,
  Number(process.argv.find((a) => a.startsWith('--concurrency='))?.split('=')[1] || 3),
);
const SYSTEM = process.argv.find((a) => a.startsWith('--system='))?.split('=')[1];
const LIMIT = Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1] || 0);
const BUCKET = process.env.VITE_SUPABASE_BUCKET || 'exam-papers';

const URL = process.env.VITE_SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

if (!URL || !KEY) {
  console.error('Missing VITE_SUPABASE_URL or service role key');
  process.exit(1);
}

const supabase = createClient(URL, KEY);

async function fetchPapersNeedingPreview() {
  const pageSize = 1000;
  const all = [];
  for (let from = 0; ; from += pageSize) {
    let query = supabase
      .from('exam_papers')
      .select('id, title, file_url, file_name, content_hash, preview_url, system')
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);

    if (SYSTEM) query = query.eq('system', SYSTEM);

    const { data, error } = await query;
    if (error) throw error;
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < pageSize) break;
  }

  const selected = all.filter((p) => ALL || !p.preview_url).filter((p) => !DONE_IDS.has(p.id));
  return LIMIT > 0 ? selected.slice(0, LIMIT) : selected;
}

async function fetchBooksNeedingCover() {
  const { data, error } = await supabase
    .from('library_books')
    .select('id, title, file_url, content_hash, cover_url')
    .order('created_at', { ascending: false })
    .limit(10000);
  if (error) throw error;
  const selected = (data ?? []).filter((b) => ALL || !b.cover_url).filter((b) => !DONE_IDS.has(b.id));
  return LIMIT > 0 ? selected.slice(0, LIMIT) : selected;
}

function slugFor(item) {
  const slug = (item.content_hash || item.id).slice(0, 24).replace(/[^a-zA-Z0-9]/g, '');
  return slug || String(item.id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
}

async function fetchPdf(fileUrl) {
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(fileUrl);
      if (!res.ok) throw new Error(`PDF fetch ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastError = e;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw lastError;
}

async function withRetry(fn, label) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw new Error(`${label}: ${lastError.message}`);
}

async function backfillPaper(paper) {
  const pdfBuffer = await fetchPdf(paper.file_url);
  const jpeg = await generatePdfPreviewJpeg(pdfBuffer);
  const previewPath = `previews/preview_${slugFor(paper)}.jpg`;

  if (!EXECUTE) {
    return { status: 'dry-run', previewPath, bytes: jpeg.length };
  }

  await withRetry(async () => {
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(previewPath, jpeg, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (upErr) throw new Error(`Storage: ${upErr.message}`);
  }, 'Storage');

  const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(previewPath);

  await withRetry(async () => {
    const { error: dbErr } = await supabase
      .from('exam_papers')
      .update({ preview_url: pub.publicUrl })
      .eq('id', paper.id);
    if (dbErr) throw new Error(`DB: ${dbErr.message}`);
  }, 'DB');

  return { status: 'ok', previewPath, bytes: jpeg.length };
}

async function backfillBook(book) {
  const pdfBuffer = await fetchPdf(book.file_url);
  const jpeg = await generatePdfPreviewJpeg(pdfBuffer);
  const previewPath = `book-covers/preview_${slugFor(book)}.jpg`;

  if (!EXECUTE) {
    return { status: 'dry-run', previewPath, bytes: jpeg.length };
  }

  await withRetry(async () => {
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(previewPath, jpeg, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (upErr) throw new Error(`Storage: ${upErr.message}`);
  }, 'Storage');

  const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(previewPath);

  await withRetry(async () => {
    const { error: dbErr } = await supabase
      .from('library_books')
      .update({ cover_url: pub.publicUrl })
      .eq('id', book.id);
    if (dbErr) throw new Error(`DB: ${dbErr.message}`);
  }, 'DB');

  return { status: 'ok', previewPath, bytes: jpeg.length };
}

async function runPool(items, concurrency, worker) {
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length || 1) }, async () => {
    while (next < items.length) {
      const index = next++;
      await worker(items[index], index);
    }
  });
  await Promise.all(workers);
}

async function main() {
  console.log(
    `Mode: ${EXECUTE ? 'EXECUTE' : 'DRY-RUN'} | scope: ${ALL ? 'ALL' : 'MISSING ONLY'} | concurrency: ${CONCURRENCY} | resume: ${DONE_IDS.size} already done${SYSTEM ? ` | system=${SYSTEM}` : ''}\n`,
  );

  let papers = [];
  if (!BOOKS_ONLY) {
    papers = await fetchPapersNeedingPreview();
    console.log(`Papers to render: ${papers.length}`);
  }

  let books = [];
  if (!PAPERS_ONLY) {
    try {
      books = await fetchBooksNeedingCover();
      console.log(`Books to render: ${books.length}`);
    } catch (e) {
      console.warn(`Skipping book covers: ${e.message}`);
    }
  }
  console.log('');

  const stats = { ok: 0, dry: 0, err: 0, done: 0 };
  const total = papers.length + books.length;
  const errors = [];
  const startedAt = Date.now();

  const report = (label, item) => {
    stats.done++;
    const pct = total ? Math.round((stats.done / total) * 100) : 100;
    const mins = ((Date.now() - startedAt) / 60000).toFixed(1);
    console.log(`[${stats.done}/${total} ${pct}% ${mins}m] ${label} ${item.title}`);
  };

  await runPool(papers, CONCURRENCY, async (paper) => {
    try {
      const res = await backfillPaper(paper);
      if (res.status === 'ok') {
        stats.ok++;
        DONE_IDS.add(paper.id);
        saveDoneState();
      } else {
        stats.dry++;
      }
      report(EXECUTE ? 'OK ' : 'DRY', paper);
    } catch (e) {
      stats.err++;
      errors.push({ type: 'paper', id: paper.id, title: paper.title, error: e.message });
      report('ERR', paper);
      console.error(`   ^ ${e.message}`);
    }
  });

  await runPool(books, CONCURRENCY, async (book) => {
    try {
      const res = await backfillBook(book);
      if (res.status === 'ok') {
        stats.ok++;
        DONE_IDS.add(book.id);
        saveDoneState();
      } else {
        stats.dry++;
      }
      report(EXECUTE ? 'OK book' : 'DRY book', book);
    } catch (e) {
      stats.err++;
      errors.push({ type: 'book', id: book.id, title: book.title, error: e.message });
      report('ERR book', book);
      console.error(`   ^ ${e.message}`);
    }
  });

  console.log('\n--- Summary ---');
  console.log(
    EXECUTE
      ? `Updated: ${stats.ok} | Errors: ${stats.err}`
      : `Ready: ${stats.dry} | Errors: ${stats.err}`,
  );

  if (errors.length) {
    const errFile = path.join(__dirname, '.preview-scan-errors.json');
    fs.writeFileSync(errFile, JSON.stringify(errors, null, 2));
    console.log(`Errors written to ${errFile}`);
  }
  if (!EXECUTE && stats.dry > 0) {
    console.log('\nRun: node scripts/backfill-paper-previews.mjs --execute --all');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
