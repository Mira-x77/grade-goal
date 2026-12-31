import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Database,
  Download,
  FileJson,
  FileText,
  Folder,
  HardDrive,
  Info,
  Layers,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { formatBytes } from '../lib/integrity';
import {
  collectServerReport,
  type BreakdownRow,
  type HealthCheck,
  type HealthStatus,
  type R2Report,
  type ServerReport,
  type SupabaseReport,
} from '../lib/server-report';

const CARD = 'rounded-2xl border border-gray-800 bg-[#1a1d2e] p-5';

const TONE_CLASSES: Record<HealthStatus, string> = {
  pass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  warn: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  fail: 'border-red-500/30 bg-red-500/10 text-red-300',
};

const BAR_TONE = {
  low: 'bg-emerald-500',
  mid: 'bg-amber-500',
  high: 'bg-red-500',
};

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function percentOf(part: number, whole: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return 0;
  return (part / whole) * 100;
}

function formatPercent(part: number, whole: number): string {
  const pct = percentOf(part, whole);
  if (pct === 0) return '0%';
  if (pct < 0.1) return '<0.1%';
  return `${pct.toFixed(1)}%`;
}

function quotaTone(pct: number): 'low' | 'mid' | 'high' {
  if (pct >= 90) return 'high';
  if (pct >= 70) return 'mid';
  return 'low';
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function Badge({
  tone,
  children,
}: {
  tone: HealthStatus;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

function QuotaBar({ used, quota }: { used: number; quota: number }) {
  const pct = percentOf(used, quota);
  const tone = quotaTone(pct);
  const width = pct === 0 ? 0 : Math.max(2, Math.min(100, pct));
  return (
    <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-gray-800">
      <div
        className={`h-full rounded-full transition-all ${BAR_TONE[tone]}`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

function MiniStat({
  label,
  value,
  accent = 'text-white',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-gray-800 bg-[#141725] px-3 py-2.5">
      <p className={`text-lg font-bold leading-tight ${accent}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-gray-500">{label}</p>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-gray-800/70 pb-2.5 last:border-0 last:pb-0">
      <dt className="shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words text-right text-gray-200">{children}</dd>
    </div>
  );
}

function BreakdownTable({
  rows,
  totalBytes,
  labelHeader,
  renderLabel,
}: {
  rows: BreakdownRow[];
  totalBytes: number;
  labelHeader: string;
  renderLabel?: (label: string) => ReactNode;
}) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-sm text-gray-500">No objects.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-800 text-[11px] uppercase tracking-wide text-gray-500">
            <th className="py-2 pr-3 font-semibold">{labelHeader}</th>
            <th className="py-2 pr-3 text-right font-semibold">Objects</th>
            <th className="py-2 pr-3 text-right font-semibold">Size</th>
            <th className="w-32 py-2 font-semibold">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const pct = percentOf(row.bytes, totalBytes);
            return (
              <tr key={row.label} className="border-b border-gray-800/50 last:border-0">
                <td className="max-w-[220px] truncate py-2 pr-3 font-medium text-gray-200">
                  {renderLabel ? renderLabel(row.label) : row.label}
                </td>
                <td className="py-2 pr-3 text-right text-gray-300">
                  {formatNumber(row.objects)}
                </td>
                <td className="py-2 pr-3 text-right text-gray-300">
                  {formatBytes(row.bytes)}
                </td>
                <td className="py-2">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-800">
                      <div
                        className="h-full rounded-full bg-indigo-500"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                    <span className="w-10 text-right text-[11px] text-gray-500">
                      {formatPercent(row.bytes, totalBytes)}
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CheckIcon({ status }: { status: HealthStatus }) {
  if (status === 'pass') return <CheckCircle2 className="h-5 w-5 text-emerald-400" />;
  if (status === 'warn') return <AlertTriangle className="h-5 w-5 text-amber-400" />;
  return <XCircle className="h-5 w-5 text-red-400" />;
}

function HealthChecks({ checks }: { checks: HealthCheck[] }) {
  const passed = checks.filter((check) => check.status === 'pass').length;
  const warnings = checks.filter((check) => check.status === 'warn').length;
  const failed = checks.filter((check) => check.status === 'fail').length;

  return (
    <div className={CARD}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-indigo-400" />
          <h2 className="text-lg font-bold text-white">Health checks</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="pass">{passed} passed</Badge>
          {warnings > 0 && <Badge tone="warn">{warnings} warning{warnings === 1 ? '' : 's'}</Badge>}
          {failed > 0 && <Badge tone="fail">{failed} failed</Badge>}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {checks.map((check) => (
          <div
            key={check.id}
            className="flex gap-3 rounded-xl border border-gray-800 bg-[#141725] p-4"
          >
            <div className="mt-0.5 shrink-0">
              <CheckIcon status={check.status} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                {check.label}
                <span className="ml-2 rounded bg-gray-800 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-gray-400">
                  {check.server === 'r2' ? 'R2' : check.server === 'supabase' ? 'Supabase' : 'Both'}
                </span>
              </p>
              <p className="mt-1 text-xs leading-relaxed text-gray-400">{check.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SupabaseSummaryCard({ supabase }: { supabase: SupabaseReport }) {
  const online = supabase.restStatus === 'ok' && supabase.storageReachable;
  const tone: HealthStatus = online
    ? 'pass'
    : supabase.restStatus === 'restricted'
      ? 'warn'
      : 'fail';
  const label = online
    ? 'Online'
    : supabase.restStatus === 'restricted'
      ? 'Restricted'
      : supabase.restStatus === 'ok'
        ? 'Storage error'
        : 'Unreachable';
  const pct = percentOf(supabase.totalBytes, supabase.quotaBytes);

  return (
    <div className={`${CARD} relative overflow-hidden`}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-500/10 p-3">
            <Database className="h-6 w-6 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-white">Supabase</h2>
            <p className="truncate font-mono text-xs text-gray-500">
              {supabase.projectRef}.supabase.co
            </p>
          </div>
        </div>
        <Badge tone={tone}>{label}</Badge>
      </div>

      <div className="mt-6 flex items-end justify-between gap-3">
        <div>
          <p className="text-3xl font-bold text-white">
            {supabase.storageReachable ? formatBytes(supabase.totalBytes) : '—'}
          </p>
          <p className="mt-1 text-xs text-gray-400">live storage · of 1 GB free quota</p>
        </div>
        <span className="text-sm font-semibold text-gray-300">
          {supabase.storageReachable
            ? formatPercent(supabase.totalBytes, supabase.quotaBytes)
            : 'unmeasured'}
        </span>
      </div>
      <QuotaBar used={supabase.totalBytes} quota={supabase.quotaBytes} />

      <div className="mt-5 grid grid-cols-3 gap-2">
        <MiniStat label="Buckets" value={formatNumber(supabase.buckets.length)} />
        <MiniStat label="Live objects" value={formatNumber(supabase.totalObjects)} />
        <MiniStat
          label="DB Supabase URLs"
          value={formatNumber(supabase.totalSupabaseUrls)}
          accent={supabase.totalSupabaseUrls === 0 ? 'text-emerald-300' : 'text-amber-300'}
        />
      </div>

      <p className="mt-4 text-xs leading-relaxed text-gray-500">
        {supabase.storageReachable
          ? `The Supabase dashboard reports a billing-cycle GB-hour average. The figure above comes from a live bucket + object listing, currently ${
              pct <= 0 ? '0%' : `${pct.toFixed(1)}%`
            } of the free quota.`
          : 'The Storage API could not be listed, so live usage is unmeasured. See the detailed errors below.'}
      </p>
    </div>
  );
}

function R2SummaryCard({ r2 }: { r2: R2Report }) {
  return (
    <div className={`${CARD} relative overflow-hidden`}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 to-amber-400" />
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-orange-500/10 p-3">
            <Cloud className="h-6 w-6 text-orange-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-white">Cloudflare R2</h2>
            <p className="truncate font-mono text-xs text-gray-500">
              bucket {r2.bucket}
            </p>
          </div>
        </div>
        <Badge tone={r2.ok ? 'pass' : 'fail'}>{r2.ok ? 'Connected' : 'Unavailable'}</Badge>
      </div>

      <div className="mt-6 flex items-end justify-between gap-3">
        <div>
          <p className="text-3xl font-bold text-white">
            {r2.ok ? formatBytes(r2.totalBytes) : '—'}
          </p>
          <p className="mt-1 text-xs text-gray-400">live storage · of 10 GB free quota</p>
        </div>
        <span className="text-sm font-semibold text-gray-300">
          {r2.ok ? formatPercent(r2.totalBytes, r2.quotaBytes) : 'unmeasured'}
        </span>
      </div>
      <QuotaBar used={r2.totalBytes} quota={r2.quotaBytes} />

      <div className="mt-5 grid grid-cols-3 gap-2">
        <MiniStat label="Objects" value={r2.ok ? formatNumber(r2.totalObjects) : '—'} />
        <MiniStat
          label="Catalogue refs"
          value={r2.catalogue ? formatNumber(r2.catalogue.referencedObjects) : '—'}
        />
        <MiniStat
          label="Missing refs"
          value={r2.catalogue ? formatNumber(r2.catalogue.missingFromBucket) : '—'}
          accent={
            r2.catalogue && r2.catalogue.missingFromBucket === 0
              ? 'text-emerald-300'
              : 'text-amber-300'
          }
        />
      </div>

      <p className="mt-4 text-xs leading-relaxed text-gray-500">
        {r2.ok
          ? `Live S3 ListObjectsV2 inventory across ${formatNumber(r2.pages)} page${
              r2.pages === 1 ? '' : 's'
            } in ${formatNumber(r2.elapsedMs)} ms. Egress and operation counters stay on the Cloudflare dashboard.`
          : 'The bucket could not be listed, so live usage is unmeasured. See the detailed error below.'}
      </p>
    </div>
  );
}

function SupabaseDetails({ supabase }: { supabase: SupabaseReport }) {
  const tone: HealthStatus =
    supabase.restStatus === 'ok' ? 'pass' : supabase.restStatus === 'restricted' ? 'warn' : 'fail';
  const hasBucketObjects = supabase.buckets.some((bucket) => bucket.objects > 0);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <Database className="h-5 w-5 text-emerald-400" />
        <h2 className="text-xl font-bold text-white">Supabase — detailed report</h2>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className={`${CARD} lg:col-span-2`}>
          <h3 className="mb-4 text-xs font-semibold uppercase tracking-wide text-gray-400">
            Connection &amp; quota
          </h3>
          <dl className="space-y-2.5 text-sm">
            <DetailRow label="Project URL">
              <span className="break-all font-mono text-xs">{supabase.projectUrl || '—'}</span>
            </DetailRow>
            <DetailRow label="Project ref">
              <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">{supabase.projectRef}</code>
            </DetailRow>
            <DetailRow label="REST API">
              <Badge tone={tone}>
                {supabase.restStatus === 'ok'
                  ? 'OK'
                  : supabase.restStatus === 'restricted'
                    ? `Restricted · HTTP ${supabase.restHttpStatus ?? 402}`
                    : 'Unavailable'}
              </Badge>
            </DetailRow>
            <DetailRow label="Storage API">
              {supabase.storageReachable ? (
                <span className="text-emerald-300">Reachable</span>
              ) : (
                <span className="text-red-300">Unavailable</span>
              )}
            </DetailRow>
            <DetailRow label="Service-role key">
              {supabase.serviceRoleKey ? (
                <span className="text-emerald-300">Configured</span>
              ) : (
                <span className="text-red-300">Missing</span>
              )}
            </DetailRow>
            <DetailRow label="Live storage">
              {formatBytes(supabase.totalBytes)} / 1 GB
            </DetailRow>
            <DetailRow label="Quota remaining">
              {formatBytes(Math.max(0, supabase.quotaBytes - supabase.totalBytes))}
            </DetailRow>
            <DetailRow label="Objects / buckets">
              {formatNumber(supabase.totalObjects)} / {formatNumber(supabase.buckets.length)}
            </DetailRow>
            <DetailRow label="Collected">{formatDateTime(supabase.collectedAt)}</DetailRow>
          </dl>

          {supabase.storageError && (
            <div className="mt-4 flex gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Storage listing failed: {supabase.storageError}</span>
            </div>
          )}
          {supabase.restMessage && supabase.restStatus !== 'ok' && (
            <div className="mt-4 flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Database probe: {supabase.restMessage}</span>
            </div>
          )}
          {supabase.warnings.length > 0 && (
            <div className="mt-4 space-y-2">
              {supabase.warnings.map((warning) => (
                <div
                  key={warning}
                  className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{warning}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`${CARD} lg:col-span-3`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
              Storage buckets
            </h3>
            <span className="text-xs text-gray-500">
              {formatNumber(supabase.buckets.length)} bucket
              {supabase.buckets.length === 1 ? '' : 's'} · {formatBytes(supabase.totalBytes)}
            </span>
          </div>

          {supabase.buckets.length === 0 ? (
            <div className="rounded-xl border border-gray-800 bg-[#141725] p-6 text-center">
              <p className="text-sm text-gray-400">
                {supabase.storageError
                  ? 'Buckets could not be listed.'
                  : 'No Storage buckets exist in this project.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-800 text-[11px] uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-3 font-semibold">Bucket</th>
                    <th className="py-2 pr-3 font-semibold">Access</th>
                    <th className="py-2 pr-3 text-right font-semibold">Objects</th>
                    <th className="py-2 pr-3 text-right font-semibold">Size</th>
                    <th className="py-2 pr-3 font-semibold">Share of 1 GB</th>
                    <th className="py-2 font-semibold">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {supabase.buckets.map((bucket) => (
                    <tr key={bucket.name} className="border-b border-gray-800/50 last:border-0">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-gray-200">{bucket.name}</div>
                        {bucket.error && (
                          <div className="mt-0.5 text-[11px] text-red-300">{bucket.error}</div>
                        )}
                        {!bucket.error &&
                          (bucket.fileSizeLimit || bucket.allowedMimeTypes?.length) && (
                            <div className="mt-0.5 text-[11px] text-gray-500">
                              {bucket.fileSizeLimit
                                ? `limit ${formatBytes(bucket.fileSizeLimit)}`
                                : ''}
                              {bucket.fileSizeLimit && bucket.allowedMimeTypes?.length ? ' · ' : ''}
                              {bucket.allowedMimeTypes?.length
                                ? `${bucket.allowedMimeTypes.length} MIME type(s)`
                                : ''}
                            </div>
                          )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={bucket.public ? 'warn' : 'pass'}>
                          {bucket.public ? 'Public' : 'Private'}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-right text-gray-300">
                        {formatNumber(bucket.objects)}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-gray-300">
                        {formatBytes(bucket.bytes)}
                      </td>
                      <td className="min-w-[120px] py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-800">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{
                                width: `${Math.min(
                                  100,
                                  percentOf(bucket.bytes, supabase.quotaBytes),
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="w-10 text-right text-[11px] text-gray-500">
                            {formatPercent(bucket.bytes, supabase.quotaBytes)}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 text-xs text-gray-400">
                        {formatDateTime(bucket.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {hasBucketObjects && (
            <div className="mt-5 space-y-5 border-t border-gray-800 pt-5">
              {supabase.buckets
                .filter((bucket) => bucket.objects > 0)
                .map((bucket) => (
                  <div key={`${bucket.name}-breakdown`} className="space-y-3">
                    <h4 className="text-sm font-semibold text-gray-200">
                      {bucket.name} — object breakdown
                    </h4>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <p className="mb-1 text-[11px] uppercase tracking-wide text-gray-500">
                          Top-level folders
                        </p>
                        <BreakdownTable
                          rows={bucket.prefixes}
                          totalBytes={bucket.bytes}
                          labelHeader="Folder"
                        />
                      </div>
                      <div>
                        <p className="mb-1 text-[11px] uppercase tracking-wide text-gray-500">
                          File types
                        </p>
                        <BreakdownTable
                          rows={bucket.extensions}
                          totalBytes={bucket.bytes}
                          labelHeader="Extension"
                          renderLabel={(label) => (label === '(none)' ? label : `.${label}`)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      <div className={CARD}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
              Database storage URL audit
            </h3>
            <p className="mt-1 text-xs text-gray-500">
              Scans the URL-bearing columns of the app, library, feed, notifications, updates and
              config tables.
            </p>
          </div>
          {!supabase.tableAuditError && (
            <div className="flex flex-wrap gap-2">
              <Badge tone="pass">{formatNumber(supabase.totalRows)} rows scanned</Badge>
              <Badge tone={supabase.totalSupabaseUrls === 0 ? 'pass' : 'warn'}>
                {formatNumber(supabase.totalSupabaseUrls)} Supabase Storage URLs
              </Badge>
              <Badge tone="pass">{formatNumber(supabase.totalR2Urls)} R2 URLs</Badge>
            </div>
          )}
        </div>

        {supabase.tableAuditError ? (
          <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{supabase.tableAuditError}</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gray-800 text-[11px] uppercase tracking-wide text-gray-500">
                  <th className="py-2 pr-3 font-semibold">Table</th>
                  <th className="py-2 pr-3 text-right font-semibold">Rows</th>
                  <th className="py-2 pr-3 text-right font-semibold">R2 URLs</th>
                  <th className="py-2 pr-3 text-right font-semibold">Supabase Storage URLs</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {supabase.tables.map((audit) => (
                  <tr key={audit.table} className="border-b border-gray-800/50 last:border-0">
                    <td className="py-2.5 pr-3">
                      <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs text-gray-200">
                        {audit.table}
                      </code>
                      {audit.error && (
                        <div className="mt-1 text-[11px] text-red-300">{audit.error}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-gray-300">
                      {formatNumber(audit.rows)}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-gray-300">
                      {formatNumber(audit.r2Urls)}
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-semibold ${
                        audit.supabaseUrls > 0 ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {formatNumber(audit.supabaseUrls)}
                    </td>
                    <td className="py-2.5">
                      {audit.error ? (
                        <Badge tone="fail">Error</Badge>
                      ) : audit.supabaseUrls === 0 ? (
                        <Badge tone="pass">Clean</Badge>
                      ) : (
                        <Badge tone="warn">Review</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-gray-700 text-xs font-semibold text-gray-200">
                  <td className="py-2.5 pr-3">Total</td>
                  <td className="py-2.5 pr-3 text-right">{formatNumber(supabase.totalRows)}</td>
                  <td className="py-2.5 pr-3 text-right">{formatNumber(supabase.totalR2Urls)}</td>
                  <td className="py-2.5 pr-3 text-right">
                    {formatNumber(supabase.totalSupabaseUrls)}
                  </td>
                  <td className="py-2.5">
                    {supabase.totalSupabaseUrls === 0 ? (
                      <Badge tone="pass">Clean</Badge>
                    ) : (
                      <Badge tone="warn">Review</Badge>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function R2Details({ r2 }: { r2: R2Report }) {
  const [showAllPrefixes, setShowAllPrefixes] = useState(false);
  const visiblePrefixes = showAllPrefixes ? r2.prefixes : r2.prefixes.slice(0, 10);
  const hiddenPrefixCount = Math.max(0, r2.prefixes.length - 10);
  const catalogue = r2.catalogue;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <Cloud className="h-5 w-5 text-orange-400" />
        <h2 className="text-xl font-bold text-white">Cloudflare R2 — detailed report</h2>
      </div>

      {r2.error && (
        <div className="flex gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          <div>
            <p className="font-semibold">R2 bucket listing failed</p>
            <p className="mt-1 text-xs text-red-200/90">{r2.error}</p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className={`${CARD} lg:col-span-3`}>
          <h3 className="mb-4 text-xs font-semibold uppercase tracking-wide text-gray-400">
            Connection &amp; quota
          </h3>
          <dl className="space-y-2.5 text-sm">
            <DetailRow label="Bucket">
              <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">{r2.bucket}</code>
            </DetailRow>
            <DetailRow label="Account ID">
              <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">{r2.accountId}</code>
            </DetailRow>
            <DetailRow label="Public base URL">
              <span className="break-all font-mono text-xs">{r2.publicUrl || '—'}</span>
            </DetailRow>
            <DetailRow label="Listing API">
              {r2.ok ? (
                <span className="text-emerald-300">
                  ListObjectsV2 OK · {formatNumber(r2.pages)} page
                  {r2.pages === 1 ? '' : 's'} · {formatNumber(r2.elapsedMs)} ms
                </span>
              ) : (
                <span className="text-red-300">Failed</span>
              )}
            </DetailRow>
            <DetailRow label="Live storage">
              {formatBytes(r2.totalBytes)} / 10 GB
            </DetailRow>
            <DetailRow label="Quota remaining">
              {formatBytes(Math.max(0, r2.quotaBytes - r2.totalBytes))}
            </DetailRow>
            <DetailRow label="Objects">
              {r2.ok ? formatNumber(r2.totalObjects) : '—'}
            </DetailRow>
            <DetailRow label="Oldest object">{formatDateTime(r2.oldest)}</DetailRow>
            <DetailRow label="Newest object">{formatDateTime(r2.newest)}</DetailRow>
            <DetailRow label="Collected">{formatDateTime(r2.collectedAt)}</DetailRow>
          </dl>
          <div className="mt-5 rounded-xl border border-gray-800 bg-[#141725] p-3 text-xs leading-relaxed text-gray-500">
            R2 free tier: 10 GB-month storage, 1 TB/month egress and 1M Class A operations/month.
            This report measures live storage; egress and operation counters are only shown in the
            Cloudflare dashboard.
          </div>
        </div>

        <div className={`${CARD} lg:col-span-2`}>
          <h3 className="mb-4 text-xs font-semibold uppercase tracking-wide text-gray-400">
            Object mix
          </h3>
          {r2.kinds.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">
              {r2.ok ? 'The bucket is empty.' : 'No inventory available.'}
            </p>
          ) : (
            <div className="space-y-3">
              {r2.kinds.map((kind) => {
                const pct = percentOf(kind.bytes, r2.totalBytes);
                return (
                  <div key={kind.label}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-gray-200">{kind.label}</span>
                      <span className="text-xs text-gray-400">
                        {formatNumber(kind.objects)} · {formatBytes(kind.bytes)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-800">
                        <div
                          className="h-full rounded-full bg-orange-500"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                      <span className="w-10 text-right text-[11px] text-gray-500">
                        {formatPercent(kind.bytes, r2.totalBytes)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-2">
            <MiniStat
              label="PDFs"
              value={formatNumber(
                r2.kinds.find((kind) => kind.label === 'PDF documents')?.objects ?? 0,
              )}
            />
            <MiniStat
              label="Images"
              value={formatNumber(r2.kinds.find((kind) => kind.label === 'Images')?.objects ?? 0)}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className={CARD}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Folder className="h-5 w-5 text-indigo-400" />
              <h3 className="text-sm font-semibold text-white">Objects by folder</h3>
            </div>
            <span className="text-xs text-gray-500">
              {formatNumber(r2.prefixes.length)} prefix
              {r2.prefixes.length === 1 ? '' : 'es'} · {formatBytes(r2.totalBytes)}
            </span>
          </div>
          <BreakdownTable
            rows={visiblePrefixes}
            totalBytes={r2.totalBytes}
            labelHeader="Folder / prefix"
          />
          {hiddenPrefixCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllPrefixes((value) => !value)}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-400 hover:text-indigo-300"
            >
              {showAllPrefixes ? (
                <>
                  <ChevronUp className="h-4 w-4" /> Show top 10 folders
                </>
              ) : (
                <>
                  <ChevronDown className="h-4 w-4" /> Show all {r2.prefixes.length} folders
                </>
              )}
            </button>
          )}
        </div>

        <div className={CARD}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-indigo-400" />
              <h3 className="text-sm font-semibold text-white">Objects by file type</h3>
            </div>
            <span className="text-xs text-gray-500">
              {formatNumber(r2.extensions.length)} extension
              {r2.extensions.length === 1 ? '' : 's'}
            </span>
          </div>
          <BreakdownTable
            rows={r2.extensions}
            totalBytes={r2.totalBytes}
            labelHeader="Extension"
            renderLabel={(label) => (
              <span className="inline-flex items-center gap-2">
                <FileText className="h-3.5 w-3.5 text-gray-500" />
                {label === '(none)' ? label : `.${label}`}
              </span>
            )}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className={`${CARD} lg:col-span-3`}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileJson className="h-5 w-5 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">Catalogue &amp; integrity</h3>
            </div>
            {catalogue?.generatedAt && (
              <span className="text-xs text-gray-500">
                Generated {formatDateTime(catalogue.generatedAt)}
              </span>
            )}
          </div>

          {r2.catalogueError ? (
            <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{r2.catalogueError}</span>
            </div>
          ) : catalogue ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <MiniStat label="Catalogue papers" value={formatNumber(catalogue.papers)} />
                <MiniStat label="Catalogue books" value={formatNumber(catalogue.books)} />
                <MiniStat label="Catalogue size" value={formatBytes(catalogue.bytes)} />
                <MiniStat
                  label="Feed posts"
                  value={formatNumber(catalogue.feedPosts)}
                />
                <MiniStat
                  label="Referenced objects"
                  value={formatNumber(catalogue.referencedObjects)}
                />
                <MiniStat
                  label="Missing from bucket"
                  value={formatNumber(catalogue.missingFromBucket)}
                  accent={
                    catalogue.missingFromBucket === 0 ? 'text-emerald-300' : 'text-red-300'
                  }
                />
                <MiniStat
                  label="Not in catalogue"
                  value={formatNumber(catalogue.unreferencedObjects)}
                  accent="text-gray-300"
                />
                <MiniStat
                  label="Catalogue files"
                  value={formatNumber(catalogue.files)}
                />
              </div>

              {catalogue.missingSamples.length > 0 && (
                <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3">
                  <p className="text-xs font-semibold text-red-200">
                    Missing object keys (first {catalogue.missingSamples.length}):
                  </p>
                  <ul className="mt-2 space-y-1 font-mono text-[11px] text-red-100/90">
                    {catalogue.missingSamples.map((key) => (
                      <li key={key} className="break-all">
                        {key}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="mt-4 text-xs leading-relaxed text-gray-500">
                Every paper and book file URL (plus preview/cover URLs and feed images) is
                resolved against the live bucket keys. Objects not referenced by the current
                catalogue are kept as informational legacy/extra assets.
              </p>
              {catalogue.unreferencedPrefixes.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {catalogue.unreferencedPrefixes.slice(0, 8).map((row) => (
                    <span
                      key={row.label}
                      className="rounded-md border border-gray-800 bg-[#141725] px-2 py-1 text-[11px] text-gray-400"
                    >
                      {row.label === '(root)' ? 'root' : row.label} · {formatNumber(row.objects)}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="py-6 text-center text-sm text-gray-500">
              Catalogue details are unavailable.
            </p>
          )}
        </div>

        <div className={`${CARD} lg:col-span-2`}>
          <div className="mb-4 flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-indigo-400" />
            <h3 className="text-sm font-semibold text-white">Largest objects</h3>
          </div>
          {r2.largest.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">No objects listed.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-800 text-[10px] uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-2 font-semibold">Key</th>
                    <th className="py-2 pr-2 text-right font-semibold">Size</th>
                    <th className="py-2 text-right font-semibold">Modified</th>
                  </tr>
                </thead>
                <tbody>
                  {r2.largest.map((object) => (
                    <tr key={object.key} className="border-b border-gray-800/50 last:border-0">
                      <td className="max-w-[220px] py-2 pr-2">
                        <span
                          className="block truncate font-mono text-[11px] text-gray-300"
                          title={object.key}
                        >
                          {object.key}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-2 text-right text-gray-300">
                        {formatBytes(object.bytes)}
                      </td>
                      <td className="whitespace-nowrap py-2 text-right text-gray-500">
                        {object.lastModified
                          ? new Date(object.lastModified).toLocaleDateString()
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function LoadingState() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24">
      <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-indigo-500" />
      <p className="text-sm text-gray-400">Querying Supabase and Cloudflare R2…</p>
    </div>
  );
}

export default function ServersReport() {
  const [report, setReport] = useState<ServerReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const next = await collectServerReport();
      setReport(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const exportJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `gostudy-servers-report-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Server className="h-6 w-6 text-indigo-400" />
            Servers report
          </h1>
          <p className="mt-1 text-sm text-gray-400">
            Live inventory, quotas and integrity checks for Supabase and Cloudflare R2.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {report && (
            <span className="mr-1 hidden items-center gap-1.5 text-xs text-gray-500 md:inline-flex">
              <Clock className="h-3.5 w-3.5" />
              {formatDateTime(report.generatedAt)}
            </span>
          )}
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-700 bg-[#1a1d2e] px-4 py-2 text-sm font-semibold text-gray-200 transition-colors hover:bg-[#22263a] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={exportJson}
            disabled={!report}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            Export JSON
          </button>
        </div>
      </div>

      {error && (
        <div className="flex gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          <div className="flex-1">
            <p className="font-semibold">Could not build the server report</p>
            <p className="mt-1 text-xs text-red-200/90">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void load(true)}
            className="self-start rounded-lg border border-red-400/40 px-3 py-1.5 text-xs font-semibold text-red-100 hover:bg-red-500/20"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !report ? (
        <LoadingState />
      ) : report ? (
        <>
          <div className="grid gap-6 xl:grid-cols-2">
            <SupabaseSummaryCard supabase={report.supabase} />
            <R2SummaryCard r2={report.r2} />
          </div>

          <HealthChecks checks={report.checks} />

          <SupabaseDetails supabase={report.supabase} />

          <R2Details r2={report.r2} />

          <div className={`${CARD} flex gap-3`}>
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-indigo-400" />
            <div className="text-xs leading-relaxed text-gray-500">
              <p className="mb-1 text-sm font-semibold text-gray-300">How this report is built</p>
              <ul className="list-inside list-disc space-y-1">
                <li>
                  <span className="text-gray-400">Supabase:</span> service-role listing of all
                  buckets with recursive paginated object listing, plus a row scan of URL-bearing
                  columns in exam_papers, library_books, course_posts, admin_notifications,
                  app_updates and app_config.
                </li>
                <li>
                  <span className="text-gray-400">Cloudflare R2:</span> browser-signed SigV4
                  ListObjectsV2 across every page of the bucket, cross-checked against the signed
                  R2 catalogue (papers, books and feed).
                </li>
                <li>
                  <span className="text-gray-400">Quotas:</span> 1 GB Supabase Storage free quota
                  and 10 GB R2 free storage quota. Supabase usage is a live listing, not the
                  billing-cycle GB-hour average shown on its dashboard; Cloudflare egress and
                  operation counters require the Cloudflare analytics API.
                </li>
              </ul>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
