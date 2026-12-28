import { renameSync, writeFileSync } from 'node:fs';
import { defaultCostOfLivingSnapshotPath, loadCostOfLivingSnapshot } from './cost-of-living-snapshot.js';
import { defaultFxSnapshotPath, loadFxSnapshot } from './fx-snapshot.js';
import { defaultInflationSnapshotPath, loadInflationSnapshot } from './inflation-snapshot.js';
import { defaultMortgageSnapshotPath, loadMortgageSnapshot } from './mortgage-snapshot.js';
import { snapshotFreshness } from './rates-freshness.js';
import { validateRateQuote, validateRatesSnapshot, RatesValidationError } from './rates-validate.js';
import type { RateKind, RateQuote, RatesSnapshot, RatesSourceStatus } from './rates.js';

export interface CollectorRunResult {
  source: string;
  status: 'success' | 'failed';
  quotes: RateQuote[];
  errors: string[];
}

export interface KindRefreshResult {
  kind: RateKind;
  path: string;
  snapshot: RatesSnapshot;
  wrote: boolean;
  failed_sources: string[];
  retained_sources: string[];
  freshness: ReturnType<typeof snapshotFreshness>;
}

export interface RatesRefreshReport {
  status: 'ok' | 'degraded' | 'failed';
  refreshed_at: string;
  kinds: KindRefreshResult[];
}

export interface RatesRefreshCollectors {
  exchange_rate?: (collectedAt: string) => Promise<{ snapshot: RatesSnapshot; results: CollectorRunResult[] }>;
  mortgage_rate?: (collectedAt: string) => Promise<{ snapshot: RatesSnapshot; results: CollectorRunResult[] }>;
  inflation?: (collectedAt: string) => Promise<{ snapshot: RatesSnapshot; results: CollectorRunResult[] }>;
  cost_of_living?: (collectedAt: string) => Promise<{ snapshot: RatesSnapshot; results: CollectorRunResult[] }>;
}

export interface RatesRefreshPaths {
  exchange_rate?: string;
  mortgage_rate?: string;
  inflation?: string;
  cost_of_living?: string;
}

const KIND_ORDER: RateKind[] = ['exchange_rate', 'mortgage_rate', 'inflation', 'cost_of_living'];

const quoteSortKey = (kind: RateKind, quote: RateQuote) => {
  if (kind === 'exchange_rate' && quote.kind === 'exchange_rate') return `${quote.source}|${quote.base}|${quote.quote}|${quote.observed_at}`;
  if (kind === 'mortgage_rate' && quote.kind === 'mortgage_rate') return `${quote.country}|${quote.source}|${quote.product}|${quote.observed_at}`;
  if (kind === 'inflation' && quote.kind === 'inflation') return `${quote.country}|${quote.source}|${quote.measure}|${quote.period}|${quote.observed_at}`;
  if (kind === 'cost_of_living' && quote.kind === 'cost_of_living') return `${quote.country}|${quote.source}|${quote.measure}|${quote.period}|${quote.observed_at}`;
  return `${quote.source}|${quote.observed_at}`;
};

const defaultPath = (kind: RateKind) => {
  if (kind === 'exchange_rate') return defaultFxSnapshotPath();
  if (kind === 'mortgage_rate') return defaultMortgageSnapshotPath();
  if (kind === 'inflation') return defaultInflationSnapshotPath();
  return defaultCostOfLivingSnapshotPath();
};

const loadPrevious = (kind: RateKind, path: string): RatesSnapshot => {
  if (kind === 'exchange_rate') return loadFxSnapshot(path);
  if (kind === 'mortgage_rate') return loadMortgageSnapshot(path);
  if (kind === 'inflation') return loadInflationSnapshot(path);
  return loadCostOfLivingSnapshot(path);
};

export function writeSnapshotAtomic(path: string, snapshot: RatesSnapshot) {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  renameSync(temporary, path);
}

const sourceNameFor = (source: string, quotes: RateQuote[], previous?: RatesSourceStatus) =>
  quotes.find((quote) => quote.source === source)?.source_name || previous?.source_name || source;

const lastSuccessAt = (previous: RatesSnapshot, source: string) => {
  const recorded = previous.sources?.find((item) => item.source === source);
  if (recorded?.last_success_at) return recorded.last_success_at;
  const quotes = previous.quotes.filter((quote) => quote.source === source);
  if (!quotes.length) return null;
  return quotes.map((quote) => quote.collected_at).sort().at(-1) ?? previous.generated_at ?? null;
};

export function mergeRatesRefresh(options: {
  kind: RateKind;
  previous: RatesSnapshot;
  collected: RatesSnapshot;
  results: CollectorRunResult[];
  collectedAt: string;
}): { snapshot: RatesSnapshot; failed_sources: string[]; retained_sources: string[] } {
  const previousBySource = new Map<string, RateQuote[]>();
  for (const quote of options.previous.quotes) {
    const list = previousBySource.get(quote.source) ?? [];
    list.push(quote);
    previousBySource.set(quote.source, list);
  }

  const quotes: RateQuote[] = [];
  const sources: RatesSourceStatus[] = [];
  const failed_sources: string[] = [];
  const retained_sources: string[] = [];
  const seen = new Set<string>();

  for (const result of options.results) {
    seen.add(result.source);
    const previousQuotes = previousBySource.get(result.source) ?? [];
    const previousStatus = options.previous.sources?.find((item) => item.source === result.source);
    let accepted: RateQuote[] = [];
    let status: RatesSourceStatus['status'] = result.status;
    const errors = [...result.errors];

    if (result.status === 'success') {
      try {
        if (!result.quotes.length) throw new RatesValidationError(`${result.source} returned no quotes`);
        for (const quote of result.quotes) validateRateQuote(quote, options.kind);
        accepted = result.quotes;
      } catch (error) {
        status = 'failed';
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    if (status === 'failed') {
      failed_sources.push(result.source);
      if (previousQuotes.length) {
        accepted = previousQuotes;
        retained_sources.push(result.source);
      }
    }

    quotes.push(...accepted);
    sources.push({
      source: result.source,
      source_name: sourceNameFor(result.source, accepted.length ? accepted : previousQuotes, previousStatus),
      status,
      collected_at: options.collectedAt,
      last_success_at: status === 'success' ? options.collectedAt : lastSuccessAt(options.previous, result.source),
      quote_count: accepted.length,
      errors
    });
  }

  for (const [source, previousQuotes] of previousBySource) {
    if (seen.has(source) || !previousQuotes.length) continue;
    failed_sources.push(source);
    retained_sources.push(source);
    quotes.push(...previousQuotes);
    sources.push({
      source,
      source_name: sourceNameFor(source, previousQuotes, options.previous.sources?.find((item) => item.source === source)),
      status: 'failed',
      collected_at: options.collectedAt,
      last_success_at: lastSuccessAt(options.previous, source),
      quote_count: previousQuotes.length,
      errors: ['Source was missing from this refresh']
    });
  }

  quotes.sort((a, b) => quoteSortKey(options.kind, a).localeCompare(quoteSortKey(options.kind, b)));
  sources.sort((a, b) => a.source.localeCompare(b.source));
  failed_sources.sort();
  retained_sources.sort();

  const snapshot: RatesSnapshot = {
    generated_at: options.collectedAt,
    quotes,
    sources
  };
  if (quotes.length) validateRatesSnapshot(snapshot, options.kind);
  return { snapshot, failed_sources, retained_sources };
}

export async function refreshRatesKind(options: {
  kind: RateKind;
  collectedAt?: string;
  path?: string;
  collect: (collectedAt: string) => Promise<{ snapshot: RatesSnapshot; results: CollectorRunResult[] }>;
  now?: Date;
}): Promise<KindRefreshResult> {
  const collectedAt = options.collectedAt ?? new Date().toISOString();
  const path = options.path ?? defaultPath(options.kind);
  const previous = loadPrevious(options.kind, path);
  const collected = await options.collect(collectedAt);
  const merged = mergeRatesRefresh({
    kind: options.kind,
    previous,
    collected: collected.snapshot,
    results: collected.results,
    collectedAt
  });

  let wrote = false;
  if (merged.snapshot.quotes.length) {
    writeSnapshotAtomic(path, merged.snapshot);
    wrote = true;
  }

  return {
    kind: options.kind,
    path,
    snapshot: wrote ? merged.snapshot : previous,
    wrote,
    failed_sources: merged.failed_sources,
    retained_sources: merged.retained_sources,
    freshness: snapshotFreshness(wrote ? merged.snapshot : previous, options.now ?? new Date(collectedAt))
  };
}

export async function refreshRatesSnapshots(options: {
  collectedAt?: string;
  collectors: RatesRefreshCollectors & {
    exchange_rate: NonNullable<RatesRefreshCollectors['exchange_rate']>;
    mortgage_rate: NonNullable<RatesRefreshCollectors['mortgage_rate']>;
    inflation: NonNullable<RatesRefreshCollectors['inflation']>;
    cost_of_living: NonNullable<RatesRefreshCollectors['cost_of_living']>;
  };
  paths?: RatesRefreshPaths;
  now?: Date;
}): Promise<RatesRefreshReport> {
  const collectedAt = options.collectedAt ?? new Date().toISOString();
  const kinds: KindRefreshResult[] = [];
  for (const kind of KIND_ORDER) {
    kinds.push(await refreshRatesKind({
      kind,
      collectedAt,
      path: options.paths?.[kind],
      collect: options.collectors[kind],
      now: options.now
    }));
  }
  const wroteAny = kinds.some((item) => item.wrote);
  const failedAny = kinds.some((item) => item.failed_sources.length || !item.wrote || item.freshness.status !== 'current');
  return {
    status: !wroteAny ? 'failed' : failedAny ? 'degraded' : 'ok',
    refreshed_at: collectedAt,
    kinds
  };
}

export async function writeValidatedRatesSnapshot(
  kind: RateKind,
  collect: (collectedAt: string) => Promise<{ snapshot: RatesSnapshot; results: CollectorRunResult[] }>,
  path = defaultPath(kind)
): Promise<RatesSnapshot> {
  const result = await refreshRatesKind({ kind, path, collect });
  if (!result.wrote) {
    throw new Error(`${kind} refresh produced no validated quotes`);
  }
  return result.snapshot;
}
