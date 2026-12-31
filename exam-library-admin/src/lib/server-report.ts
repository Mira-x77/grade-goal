import type { SupabaseClient } from '@supabase/supabase-js';
import {
  fetchCatalogue,
  fetchCatalogueFeed,
  resetCatalogueCache,
} from './r2-catalog';
import {
  getR2Diagnostics,
  isR2Configured,
  r2KeyFromUrl,
  r2ListAllObjects,
} from './r2Client';
import { getSupabaseAdmin, hasServiceRoleKey } from './supabaseClient';

export const SUPABASE_FREE_STORAGE_BYTES = 1024 ** 3; // 1 GB
export const R2_FREE_STORAGE_BYTES = 10 * 1024 ** 3; // 10 GB

const SUPABASE_BUCKET_PAGE_SIZE = 1000;
const TABLE_PAGE_SIZE = 1000;
const R2_PUBLIC_BASE = (import.meta.env.VITE_R2_PUBLIC_URL || '')
  .replace(/\/+$/, '')
  .toLowerCase();

const TABLE_SPECS: Array<{ table: string; columns: string[] }> = [
  { table: 'exam_papers', columns: ['file_url', 'preview_url'] },
  { table: 'library_books', columns: ['file_url', 'cover_url'] },
  { table: 'course_posts', columns: ['image_url', 'link_url', 'image_urls'] },
  { table: 'admin_notifications', columns: ['image_url', 'action_url'] },
  { table: 'app_updates', columns: ['apk_file_path'] },
  { table: 'app_config', columns: ['key', 'value'] },
];

export type HealthStatus = 'pass' | 'warn' | 'fail';
export type ServerKey = 'supabase' | 'r2' | 'both';

export interface HealthCheck {
  id: string;
  server: ServerKey;
  label: string;
  status: HealthStatus;
  detail: string;
}

export interface BreakdownRow {
  label: string;
  objects: number;
  bytes: number;
}

export interface SupabaseBucketReport {
  name: string;
  public: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  fileSizeLimit: number | null;
  allowedMimeTypes: string[] | null;
  objects: number;
  bytes: number;
  prefixes: BreakdownRow[];
  extensions: BreakdownRow[];
  error: string | null;
}

export interface TableRefAudit {
  table: string;
  rows: number;
  r2Urls: number;
  supabaseUrls: number;
  rowsWithR2: number;
  rowsWithSupabase: number;
  error: string | null;
}

export type SupabaseRestStatus = 'ok' | 'restricted' | 'unavailable';

export interface SupabaseReport {
  serviceRoleKey: boolean;
  projectRef: string;
  projectUrl: string;
  restStatus: SupabaseRestStatus;
  restHttpStatus: number | null;
  restMessage: string | null;
  storageReachable: boolean;
  storageError: string | null;
  buckets: SupabaseBucketReport[];
  totalObjects: number;
  totalBytes: number;
  quotaBytes: number;
  tables: TableRefAudit[];
  tableAuditError: string | null;
  totalRows: number;
  totalSupabaseUrls: number;
  totalR2Urls: number;
  warnings: string[];
  collectedAt: string;
}

export interface R2LargestObject {
  key: string;
  bytes: number;
  lastModified: string | null;
}

export interface R2CatalogueReport {
  papers: number;
  books: number;
  feedPosts: number;
  files: number;
  bytes: number;
  generatedAt: string | null;
  referencedObjects: number;
  missingFromBucket: number;
  missingSamples: string[];
  unreferencedObjects: number;
  unreferencedPrefixes: BreakdownRow[];
}

export interface R2Report {
  ok: boolean;
  configured: boolean;
  bucket: string;
  accountId: string;
  publicUrl: string;
  error: string | null;
  totalObjects: number;
  totalBytes: number;
  quotaBytes: number;
  prefixes: BreakdownRow[];
  extensions: BreakdownRow[];
  kinds: BreakdownRow[];
  largest: R2LargestObject[];
  oldest: string | null;
  newest: string | null;
  pages: number;
  elapsedMs: number;
  catalogue: R2CatalogueReport | null;
  catalogueError: string | null;
  collectedAt: string;
}

export interface ServerReport {
  generatedAt: string;
  supabase: SupabaseReport;
  r2: R2Report;
  checks: HealthCheck[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function emptyAccumulator(): Map<string, { objects: number; bytes: number }> {
  return new Map();
}

function accumulate(
  map: Map<string, { objects: number; bytes: number }>,
  label: string,
  bytes: number,
): void {
  const current = map.get(label) ?? { objects: 0, bytes: 0 };
  current.objects += 1;
  current.bytes += bytes;
  map.set(label, current);
}

function toBreakdown(map: Map<string, { objects: number; bytes: number }>): BreakdownRow[] {
  return Array.from(map.entries())
    .map(([label, value]) => ({ label, objects: value.objects, bytes: value.bytes }))
    .sort((a, b) => b.bytes - a.bytes || b.objects - a.objects || a.label.localeCompare(b.label));
}

function topPrefix(key: string): string {
  const slash = key.indexOf('/');
  return slash === -1 ? '(root)' : key.slice(0, slash);
}

function extensionOf(key: string): string {
  const base = key.slice(key.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? '(none)' : base.slice(dot + 1).toLowerCase();
}

function objectKind(extension: string): string {
  if (extension === 'pdf') return 'PDF documents';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'jfif', 'svg'].includes(extension)) return 'Images';
  if (extension === 'json') return 'JSON / catalogue';
  if (extension === 'apk') return 'Android APK';
  return 'Other';
}

function stringsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).flatMap(stringsIn);
  }
  return [];
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

function countR2Urls(lowerText: string): number {
  let count = countOccurrences(lowerText, '.r2.dev/');
  if (R2_PUBLIC_BASE && !R2_PUBLIC_BASE.includes('.r2.dev')) {
    count += countOccurrences(lowerText, `${R2_PUBLIC_BASE}/`);
  }
  return count;
}

function projectRefFromUrl(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname;
    return host.split('.')[0] || host;
  } catch {
    return rawUrl;
  }
}

interface BucketScanResult {
  objects: number;
  bytes: number;
  prefixes: BreakdownRow[];
  extensions: BreakdownRow[];
}

async function scanBucketObjects(
  admin: SupabaseClient,
  bucket: string,
): Promise<BucketScanResult> {
  const prefixes = emptyAccumulator();
  const extensions = emptyAccumulator();
  let totalObjects = 0;
  let totalBytes = 0;

  let frontier: string[] = [''];
  while (frontier.length > 0) {
    const nextFrontier: string[] = [];

    // Supabase folders are listed one request per prefix. Eight at a time keeps
    // a large bucket fast without flooding the Storage API.
    for (let index = 0; index < frontier.length; index += 8) {
      const chunk = frontier.slice(index, index + 8);
      const pages = await Promise.all(
        chunk.map(async (prefix) => {
          const files: Array<{ key: string; size: number }> = [];
          const folders: string[] = [];
          let offset = 0;

          for (;;) {
            const { data, error } = await admin.storage
              .from(bucket)
              .list(prefix, {
                limit: SUPABASE_BUCKET_PAGE_SIZE,
                offset,
                sortBy: { column: 'name', order: 'asc' },
              });
            if (error) throw new Error(error.message);

            const page = data ?? [];
            for (const item of page) {
              const fullKey = prefix ? `${prefix}/${item.name}` : item.name;
              if (!item.id) {
                folders.push(fullKey);
              } else {
                const size = Number(
                  (item.metadata as { size?: number } | null)?.size ?? 0,
                );
                files.push({ key: fullKey, size: Number.isFinite(size) ? size : 0 });
              }
            }

            if (page.length < SUPABASE_BUCKET_PAGE_SIZE) break;
            offset += page.length;
          }

          return { files, folders };
        }),
      );

      for (const page of pages) {
        nextFrontier.push(...page.folders);
        for (const file of page.files) {
          totalObjects += 1;
          totalBytes += file.size;
          accumulate(prefixes, topPrefix(file.key), file.size);
          accumulate(extensions, extensionOf(file.key), file.size);
        }
      }
    }

    frontier = nextFrontier;
  }

  return {
    objects: totalObjects,
    bytes: totalBytes,
    prefixes: toBreakdown(prefixes),
    extensions: toBreakdown(extensions),
  };
}

async function auditTableReferences(
  admin: SupabaseClient,
  spec: { table: string; columns: string[] },
): Promise<TableRefAudit> {
  const result: TableRefAudit = {
    table: spec.table,
    rows: 0,
    r2Urls: 0,
    supabaseUrls: 0,
    rowsWithR2: 0,
    rowsWithSupabase: 0,
    error: null,
  };

  let from = 0;
  for (;;) {
    const { data, error } = await admin
      .from(spec.table)
      .select(spec.columns.join(','))
      .range(from, from + TABLE_PAGE_SIZE - 1);

    if (error) {
      result.error = error.message;
      return result;
    }

    const page = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const row of page) {
      const text = stringsIn(row).join('\n');
      const lower = text.toLowerCase();
      const supabaseCount = countOccurrences(lower, 'supabase.co/storage');
      const r2Count = countR2Urls(lower);
      result.rows += 1;
      result.supabaseUrls += supabaseCount;
      result.r2Urls += r2Count;
      if (supabaseCount > 0) result.rowsWithSupabase += 1;
      if (r2Count > 0) result.rowsWithR2 += 1;
    }

    if (page.length < TABLE_PAGE_SIZE) break;
    from += page.length;
  }

  return result;
}

export async function collectSupabaseReport(): Promise<SupabaseReport> {
  const projectUrl = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const report: SupabaseReport = {
    serviceRoleKey: hasServiceRoleKey(),
    projectRef: projectRefFromUrl(projectUrl),
    projectUrl,
    restStatus: 'unavailable',
    restHttpStatus: null,
    restMessage: null,
    storageReachable: false,
    storageError: null,
    buckets: [],
    totalObjects: 0,
    totalBytes: 0,
    quotaBytes: SUPABASE_FREE_STORAGE_BYTES,
    tables: [],
    tableAuditError: null,
    totalRows: 0,
    totalSupabaseUrls: 0,
    totalR2Urls: 0,
    warnings: [],
    collectedAt: new Date().toISOString(),
  };

  let admin: SupabaseClient;
  try {
    admin = getSupabaseAdmin();
  } catch (error) {
    report.restMessage = errorMessage(error);
    report.storageError = errorMessage(error);
    report.tableAuditError = errorMessage(error);
    return report;
  }

  // 1. REST / database reachability (distinguishes the 402 quota lock).
  try {
    const { error, status } = await admin
      .from('subscription_codes')
      .select('id', { head: true, count: 'exact' })
      .limit(1);

    report.restHttpStatus = typeof status === 'number' && status > 0 ? status : null;
    if (!error) {
      report.restStatus = 'ok';
    } else if (status === 402 || /exceed_storage_size_quota/i.test(error.message)) {
      report.restStatus = 'restricted';
      report.restMessage = error.message;
    } else {
      report.restStatus = 'unavailable';
      report.restMessage = error.message;
    }
  } catch (error) {
    report.restStatus = 'unavailable';
    report.restMessage = errorMessage(error);
  }

  // 2. Live Storage buckets + recursive object inventory.
  try {
    const { data: buckets, error } = await admin.storage.listBuckets();
    if (error) throw new Error(error.message);
    report.storageReachable = true;

    for (const bucket of buckets ?? []) {
      const entry: SupabaseBucketReport = {
        name: bucket.name || bucket.id,
        public: Boolean(bucket.public),
        createdAt: bucket.created_at ?? null,
        updatedAt: bucket.updated_at ?? null,
        fileSizeLimit: bucket.file_size_limit ?? null,
        allowedMimeTypes: bucket.allowed_mime_types ?? null,
        objects: 0,
        bytes: 0,
        prefixes: [],
        extensions: [],
        error: null,
      };

      try {
        const scan = await scanBucketObjects(admin, entry.name);
        entry.objects = scan.objects;
        entry.bytes = scan.bytes;
        entry.prefixes = scan.prefixes;
        entry.extensions = scan.extensions;
      } catch (error) {
        entry.error = errorMessage(error);
        report.warnings.push(`Could not list bucket ${entry.name}: ${entry.error}`);
      }

      report.buckets.push(entry);
      report.totalObjects += entry.objects;
      report.totalBytes += entry.bytes;
    }
  } catch (error) {
    report.storageError = errorMessage(error);
  }

  // 3. Database URL audit: which tables still point at Supabase Storage or R2?
  if (report.restStatus === 'ok') {
    const audits = await Promise.all(
      TABLE_SPECS.map((spec) => auditTableReferences(admin, spec)),
    );
    report.tables = audits;
    for (const audit of audits) {
      report.totalRows += audit.rows;
      report.totalSupabaseUrls += audit.supabaseUrls;
      report.totalR2Urls += audit.r2Urls;
    }
  } else {
    report.tableAuditError =
      report.restStatus === 'restricted'
        ? 'Database is restricted (HTTP 402 exceed_storage_size_quota); URL audit skipped.'
        : `Database is unavailable${report.restMessage ? `: ${report.restMessage}` : '.'}`;
  }

  report.collectedAt = new Date().toISOString();
  return report;
}

export async function collectR2Report(): Promise<R2Report> {
  const diagnostics = getR2Diagnostics();
  const configured = isR2Configured();
  const report: R2Report = {
    ok: false,
    configured,
    bucket: diagnostics.bucket,
    accountId: diagnostics.accountId,
    publicUrl: diagnostics.publicUrl,
    error: null,
    totalObjects: 0,
    totalBytes: 0,
    quotaBytes: R2_FREE_STORAGE_BYTES,
    prefixes: [],
    extensions: [],
    kinds: [],
    largest: [],
    oldest: null,
    newest: null,
    pages: 0,
    elapsedMs: 0,
    catalogue: null,
    catalogueError: null,
    collectedAt: new Date().toISOString(),
  };

  if (!configured) {
    report.error =
      'Cloudflare R2 is not configured. Add VITE_R2_ACCOUNT_ID, VITE_R2_ACCESS_KEY_ID, ' +
      'VITE_R2_SECRET_ACCESS_KEY and VITE_R2_PUBLIC_URL to exam-library-admin/.env.';
    return report;
  }

  const started = performance.now();
  let listed;
  try {
    listed = await r2ListAllObjects();
  } catch (error) {
    report.error = errorMessage(error);
    report.elapsedMs = Math.round(performance.now() - started);
    return report;
  }

  const prefixes = emptyAccumulator();
  const extensions = emptyAccumulator();
  const kinds = emptyAccumulator();
  const bucketKeys = new Set<string>();
  let oldest: string | null = null;
  let newest: string | null = null;

  for (const object of listed.objects) {
    bucketKeys.add(object.key);
    report.totalObjects += 1;
    report.totalBytes += object.size;

    const extension = extensionOf(object.key);
    accumulate(prefixes, topPrefix(object.key), object.size);
    accumulate(extensions, extension, object.size);
    accumulate(kinds, objectKind(extension), object.size);

    if (object.lastModified) {
      if (!oldest || object.lastModified < oldest) oldest = object.lastModified;
      if (!newest || object.lastModified > newest) newest = object.lastModified;
    }
  }

  report.ok = true;
  report.pages = listed.pages;
  report.elapsedMs = Math.round(performance.now() - started);
  report.prefixes = toBreakdown(prefixes);
  report.extensions = toBreakdown(extensions);
  report.kinds = toBreakdown(kinds);
  report.oldest = oldest;
  report.newest = newest;
  report.largest = [...listed.objects]
    .sort((a, b) => b.size - a.size)
    .slice(0, 10)
    .map((object) => ({
      key: object.key,
      bytes: object.size,
      lastModified: object.lastModified,
    }));

  // 4. Cross-check the R2 catalogue against the live bucket inventory.
  try {
    resetCatalogueCache();
    const [catalogue, feed] = await Promise.all([
      fetchCatalogue(),
      fetchCatalogueFeed().catch(() => []),
    ]);

    if (catalogue.papers.length === 0 && catalogue.books.length === 0) {
      report.catalogueError = 'The R2 catalogue returned no papers or books.';
    } else {
      const referenced = new Set<string>();
      const noteRef = (url: string | null | undefined) => {
        if (!url) return;
        const key = r2KeyFromUrl(url);
        if (key) referenced.add(key);
      };

      for (const paper of catalogue.papers) {
        noteRef(paper.fileUrl);
        noteRef(paper.previewUrl);
      }
      for (const book of catalogue.books) {
        noteRef(book.fileUrl);
        noteRef(book.coverUrl);
      }
      for (const post of feed) {
        noteRef(post.image_url);
        for (const imageUrl of post.image_urls ?? []) noteRef(imageUrl);
      }

      const missing = Array.from(referenced)
        .filter((key) => !bucketKeys.has(key))
        .sort();
      const unreferenced = Array.from(bucketKeys).filter((key) => !referenced.has(key));
      const unreferencedPrefixMap = emptyAccumulator();
      const sizes = new Map(listed.objects.map((object) => [object.key, object.size]));
      for (const key of unreferenced) {
        accumulate(unreferencedPrefixMap, topPrefix(key), sizes.get(key) ?? 0);
      }

      report.catalogue = {
        papers: catalogue.papers.length,
        books: catalogue.books.length,
        feedPosts: feed.length,
        files: catalogue.papers.length + catalogue.books.length,
        bytes:
          catalogue.papers.reduce((sum, paper) => sum + (paper.fileSize || 0), 0) +
          catalogue.books.reduce((sum, book) => sum + (book.fileSize || 0), 0),
        generatedAt: catalogue.generatedAt,
        referencedObjects: referenced.size,
        missingFromBucket: missing.length,
        missingSamples: missing.slice(0, 25),
        unreferencedObjects: unreferenced.length,
        unreferencedPrefixes: toBreakdown(unreferencedPrefixMap),
      };
    }
  } catch (error) {
    report.catalogueError = errorMessage(error);
  }

  report.collectedAt = new Date().toISOString();
  return report;
}

export function buildHealthChecks(
  supabase: SupabaseReport,
  r2: R2Report,
): HealthCheck[] {
  const checks: HealthCheck[] = [];

  checks.push({
    id: 'supabase-service-key',
    server: 'supabase',
    label: 'Service-role key configured',
    status: supabase.serviceRoleKey ? 'pass' : 'fail',
    detail: supabase.serviceRoleKey
      ? 'Admin can list buckets and audit database rows.'
      : 'VITE_SUPABASE_SERVICE_ROLE_KEY is missing from exam-library-admin/.env.',
  });

  checks.push({
    id: 'supabase-rest',
    server: 'supabase',
    label: 'Supabase REST API reachable',
    status: supabase.restStatus === 'ok' ? 'pass' : 'fail',
    detail:
      supabase.restStatus === 'ok'
        ? 'Database responded and accepted queries.'
        : supabase.restStatus === 'restricted'
          ? `Restricted (HTTP ${supabase.restHttpStatus ?? 402}): ${supabase.restMessage ?? 'storage quota exceeded'}.`
          : `Unavailable${supabase.restMessage ? `: ${supabase.restMessage}` : '.'}`,
  });

  checks.push({
    id: 'supabase-storage',
    server: 'supabase',
    label: 'Supabase Storage reachable',
    status: supabase.storageReachable ? 'pass' : 'fail',
    detail: supabase.storageReachable
      ? `${supabase.buckets.length} bucket${supabase.buckets.length === 1 ? '' : 's'} listed.`
      : supabase.storageError ?? 'Storage API did not answer.',
  });

  const supabasePct = supabase.totalBytes / supabase.quotaBytes;
  checks.push({
    id: 'supabase-quota',
    server: 'supabase',
    label: 'Supabase Storage stays inside free quota',
    status: !supabase.storageReachable
      ? 'fail'
      : supabasePct > 1
        ? 'fail'
        : supabase.totalBytes === 0
          ? 'pass'
          : supabasePct >= 0.8
            ? 'fail'
            : 'warn',
    detail: !supabase.storageReachable
      ? 'Could not verify storage because the Storage API is unreachable.'
      : supabase.totalBytes === 0
        ? '0 B live storage — completely empty.'
        : `${formatBytesLabel(supabase.totalBytes)} live against the 1 GB free quota (${(
            supabasePct * 100
          ).toFixed(1)}%).`,
  });

  checks.push({
    id: 'supabase-db-urls',
    server: 'supabase',
    label: 'No Supabase Storage URLs left in database',
    status: supabase.tableAuditError
      ? 'fail'
      : supabase.totalSupabaseUrls === 0
        ? 'pass'
        : 'warn',
    detail: supabase.tableAuditError
      ? supabase.tableAuditError
      : supabase.totalSupabaseUrls === 0
        ? `${supabase.totalRows.toLocaleString()} rows scanned across ${supabase.tables.length} tables — 0 Supabase Storage URLs.`
        : `${supabase.totalSupabaseUrls} Supabase Storage URL(s) remain in database rows.`,
  });

  checks.push({
    id: 'r2-reachable',
    server: 'r2',
    label: 'Cloudflare R2 bucket reachable',
    status: r2.ok ? 'pass' : 'fail',
    detail: r2.ok
      ? `Listed ${r2.totalObjects.toLocaleString()} objects in ${r2.pages} page${r2.pages === 1 ? '' : 's'} (${r2.elapsedMs} ms).`
      : r2.error ?? 'Bucket listing failed.',
  });

  const r2Pct = r2.totalBytes / r2.quotaBytes;
  checks.push({
    id: 'r2-quota',
    server: 'r2',
    label: 'Cloudflare R2 stays inside free quota',
    status: !r2.ok ? 'fail' : r2Pct >= 1 ? 'fail' : r2Pct >= 0.8 ? 'warn' : 'pass',
    detail: r2.ok
      ? `${formatBytesLabel(r2.totalBytes)} of 10 GB used (${(r2Pct * 100).toFixed(1)}%).`
      : 'Storage usage could not be measured.',
  });

  if (r2.ok) {
    if (r2.catalogue) {
      checks.push({
        id: 'r2-catalogue-refs',
        server: 'r2',
        label: 'Every catalogue file exists on R2',
        status: r2.catalogue.missingFromBucket === 0 ? 'pass' : 'fail',
        detail:
          r2.catalogue.missingFromBucket === 0
            ? `${r2.catalogue.referencedObjects.toLocaleString()} catalogue-referenced object(s) all found in the bucket.`
            : `${r2.catalogue.missingFromBucket} catalogue-referenced object(s) are missing from the bucket.`,
      });
    } else {
      checks.push({
        id: 'r2-catalogue',
        server: 'r2',
        label: 'R2 catalogue readable',
        status: 'fail',
        detail: r2.catalogueError ?? 'The catalogue could not be loaded.',
      });
    }
  }

  return checks;
}

function formatBytesLabel(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const value = bytes / k ** index;
  return `${value.toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

export async function collectServerReport(): Promise<ServerReport> {
  const [supabase, r2] = await Promise.all([
    collectSupabaseReport(),
    collectR2Report(),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    supabase,
    r2,
    checks: buildHealthChecks(supabase, r2),
  };
}
