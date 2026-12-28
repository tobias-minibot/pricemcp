import type { RateKind, RateQuote, RatesSnapshot, RatesSourceStatus } from './rates.js';

export type RateQuoteFreshness = 'current' | 'stale' | 'refresh_failed';
export type RatesSnapshotFreshness = 'current' | 'degraded' | 'stale' | 'unavailable';

export const RATE_FRESHNESS_LIMITS = {
  exchange_rate_days: 10,
  mortgage_rate_days: 150,
  inflation_monthly_days: 150,
  inflation_annual_years: 2,
  cost_of_living_years: 3
} as const;

export interface QuoteFreshness {
  status: RateQuoteFreshness;
  age_days: number | null;
  source_status: RatesSourceStatus['status'] | null;
  notice: string | null;
}

export interface SnapshotFreshness {
  status: RatesSnapshotFreshness;
  generated_at: string | null;
  current_quote_count: number;
  stale_quote_count: number;
  failed_source_count: number;
  failed_sources: string[];
  notice: string | null;
}

const dayStamp = (value: string) => value.slice(0, 10);

export function daysBetween(later: string, earlier: string): number {
  return Math.round((Date.parse(`${dayStamp(later)}T00:00:00Z`) - Date.parse(`${dayStamp(earlier)}T00:00:00Z`)) / 86_400_000);
}

const yearOf = (value: string) => Number(dayStamp(value).slice(0, 4));

export function observationIsStale(quote: RateQuote, now = new Date()): boolean {
  const today = now.toISOString();
  const observed = quote.observed_at;
  if (!observed || Number.isNaN(Date.parse(observed))) return true;
  if (quote.kind === 'exchange_rate') return daysBetween(today, observed) > RATE_FRESHNESS_LIMITS.exchange_rate_days;
  if (quote.kind === 'mortgage_rate') return daysBetween(today, observed) > RATE_FRESHNESS_LIMITS.mortgage_rate_days;
  if (quote.kind === 'cost_of_living') return yearOf(today) - yearOf(observed) > RATE_FRESHNESS_LIMITS.cost_of_living_years;
  const annual = /^\d{4}$/.test(quote.period);
  if (annual) return yearOf(today) - Number(quote.period) > RATE_FRESHNESS_LIMITS.inflation_annual_years;
  return daysBetween(today, observed) > RATE_FRESHNESS_LIMITS.inflation_monthly_days;
}

export function sourceStatusFor(snapshot: RatesSnapshot, source: string): RatesSourceStatus | undefined {
  return snapshot.sources?.find((item) => item.source === source);
}

export function quoteFreshness(snapshot: RatesSnapshot, quote: RateQuote, now = new Date()): QuoteFreshness {
  const source = sourceStatusFor(snapshot, quote.source);
  const ageDays = quote.observed_at && !Number.isNaN(Date.parse(quote.observed_at)) ? Math.max(0, daysBetween(now.toISOString(), quote.observed_at)) : null;
  if (source?.status === 'failed') {
    return {
      status: 'refresh_failed',
      age_days: ageDays,
      source_status: 'failed',
      notice: 'PriceMCP could not refresh this source. This is the last stored official figure and may no longer be current.'
    };
  }
  if (observationIsStale(quote, now)) {
    return {
      status: 'stale',
      age_days: ageDays,
      source_status: source?.status ?? null,
      notice: 'This published figure is older than PriceMCP treats as current. Check the original source before relying on it.'
    };
  }
  return { status: 'current', age_days: ageDays, source_status: source?.status ?? null, notice: null };
}

export function snapshotFreshness(snapshot: RatesSnapshot, now = new Date()): SnapshotFreshness {
  if (!snapshot.quotes.length) {
    return {
      status: 'unavailable',
      generated_at: snapshot.generated_at || null,
      current_quote_count: 0,
      stale_quote_count: 0,
      failed_source_count: snapshot.sources?.filter((item) => item.status === 'failed').length ?? 0,
      failed_sources: (snapshot.sources ?? []).filter((item) => item.status === 'failed').map((item) => item.source).sort(),
      notice: 'No timestamped rates snapshot is available. PriceMCP does not invent missing rates.'
    };
  }
  const failedSources = (snapshot.sources ?? []).filter((item) => item.status === 'failed').map((item) => item.source).sort();
  let current = 0;
  let stale = 0;
  for (const quote of snapshot.quotes) {
    const freshness = quoteFreshness(snapshot, quote, now);
    if (freshness.status === 'current') current += 1;
    else stale += 1;
  }
  const status: RatesSnapshotFreshness = current === 0 ? 'stale' : stale || failedSources.length ? 'degraded' : 'current';
  const notice = status === 'current'
    ? null
    : status === 'stale'
      ? 'Every stored figure in this snapshot is stale or comes from a source that could not be refreshed. PriceMCP is not showing them as current.'
      : 'Some figures are marked because a source could not be refreshed or the published observation is older than PriceMCP treats as current. Those figures keep their original source and date.';
  return {
    status,
    generated_at: snapshot.generated_at || null,
    current_quote_count: current,
    stale_quote_count: stale,
    failed_source_count: failedSources.length,
    failed_sources: failedSources,
    notice
  };
}

export function freshnessNoticeHtml(notice: string | null, esc: (value: unknown) => string): string {
  return notice ? `<p class="freshness">${esc(notice)}</p>` : '';
}

export function snapshotBannerHtml(snapshots: RatesSnapshot[], now = new Date(), esc: (value: unknown) => string): string {
  const reports = snapshots.map((snapshot) => snapshotFreshness(snapshot, now));
  if (reports.every((report) => report.status === 'current' || report.status === 'unavailable')) return '';
  const failed = [...new Set(reports.flatMap((report) => report.failed_sources))].sort();
  const staleCount = reports.reduce((sum, report) => sum + report.stale_quote_count, 0);
  const parts = [
    'Some rates are marked because a source could not be refreshed or a published figure is older than PriceMCP treats as current.',
    'Those figures still show their original source and date, and they are not presented as current.'
  ];
  if (failed.length) parts.push(`Sources that could not be refreshed: ${failed.join(', ')}.`);
  if (staleCount) parts.push(`${staleCount} stored figure${staleCount === 1 ? ' is' : 's are'} marked.`);
  return `<p class="freshness-banner" role="status">${esc(parts.join(' '))}</p>`;
}

export function kindLabel(kind: RateKind): string {
  if (kind === 'exchange_rate') return 'exchange-rate';
  if (kind === 'mortgage_rate') return 'mortgage-rate';
  if (kind === 'inflation') return 'inflation';
  return 'cost-of-living';
}
