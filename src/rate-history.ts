import {
  costOfLivingQuotes,
  exchangeQuotes,
  inflationQuotes,
  mortgageQuotes,
  type CostOfLivingQuote,
  type ExchangeRateQuote,
  type InflationQuote,
  type MortgageRateQuote,
  type RateKind,
  type RateQuote,
  type RatesSnapshot
} from './rates.js';

export interface RateHistoryPoint {
  observed_at: string;
  value: number;
  period?: string;
}

export interface RateHistorySeries {
  id: string;
  kind: RateKind;
  source: string;
  source_name: string;
  source_url: string;
  terms: string;
  attribution: string;
  unit: string;
  points: RateHistoryPoint[];
  base?: string;
  quote?: string;
  country?: string;
  country_name?: string;
  product?: string;
  index?: string;
  measure?: string;
}

export interface RateHistorySnapshot {
  generated_at: string;
  series: RateHistorySeries[];
}

export interface RateHistoryQuery {
  kind?: string;
  source?: string;
  base?: string;
  quote?: string;
  country?: string;
  product?: string;
  index?: string;
}

const slug = (value: string) =>
  value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function rateId(quote: RateQuote): string {
  if (quote.kind === 'exchange_rate') return `fx:${quote.source}:${quote.base}:${quote.quote}`;
  if (quote.kind === 'mortgage_rate') return `mortgage:${quote.source}:${quote.country}:${slug(quote.product)}`;
  if (quote.kind === 'inflation') return `inflation:${quote.source}:${quote.country}:${slug(quote.index)}`;
  return `cost-of-living:${quote.source}:${quote.country}`;
}

export function ratePath(quote: RateQuote): string {
  if (quote.kind === 'exchange_rate') {
    return `/rates/fx/${encodeURIComponent(quote.source)}/${encodeURIComponent(quote.base)}/${encodeURIComponent(quote.quote)}`;
  }
  if (quote.kind === 'mortgage_rate') {
    return `/rates/mortgage/${encodeURIComponent(quote.source)}/${encodeURIComponent(quote.country)}/${encodeURIComponent(slug(quote.product))}`;
  }
  if (quote.kind === 'inflation') {
    return `/rates/inflation/${encodeURIComponent(quote.source)}/${encodeURIComponent(quote.country)}/${encodeURIComponent(slug(quote.index))}`;
  }
  return `/rates/cost-of-living/${encodeURIComponent(quote.source)}/${encodeURIComponent(quote.country)}`;
}

export function seriesFromQuote(quote: RateQuote, points: RateHistoryPoint[]): RateHistorySeries {
  const sorted = [...points]
    .filter((point) => Number.isFinite(point.value) && point.observed_at)
    .sort((a, b) => a.observed_at.localeCompare(b.observed_at));
  const unique = new Map<string, RateHistoryPoint>();
  for (const point of sorted) unique.set(point.observed_at, point);
  const series: RateHistorySeries = {
    id: rateId(quote),
    kind: quote.kind,
    source: quote.source,
    source_name: quote.source_name,
    source_url: quote.source_url,
    terms: quote.terms,
    attribution: quote.attribution,
    unit: quote.kind === 'exchange_rate' ? 'rate' : quote.kind === 'mortgage_rate' ? 'percent' : quote.kind === 'inflation' ? quote.unit : 'usd_purchasing_power',
    points: [...unique.values()]
  };
  if (quote.kind === 'exchange_rate') {
    series.base = quote.base;
    series.quote = quote.quote;
  } else {
    series.country = quote.country;
    series.country_name = quote.country_name;
    series.measure = quote.measure;
    if (quote.kind === 'mortgage_rate') series.product = quote.product;
    if (quote.kind === 'inflation') series.index = quote.index;
  }
  return series;
}

export function findHistorySeries(snapshot: RateHistorySnapshot, quote: RateQuote): RateHistorySeries | undefined {
  const id = rateId(quote);
  return snapshot.series.find((series) => series.id === id);
}

export function findQuoteForPath(
  snapshots: { fx: RatesSnapshot; mortgages: RatesSnapshot; inflation: RatesSnapshot; costOfLiving: RatesSnapshot },
  kind: string,
  params: Record<string, string>
): RateQuote | undefined {
  if (kind === 'fx') {
    const source = decodeURIComponent(params.source || '').toLowerCase();
    const base = decodeURIComponent(params.base || '').toUpperCase();
    const quote = decodeURIComponent(params.quote || '').toUpperCase();
    return exchangeQuotes(snapshots.fx).find((item) => item.source === source && item.base === base && item.quote === quote);
  }
  if (kind === 'mortgage') {
    const source = decodeURIComponent(params.source || '').toLowerCase();
    const country = decodeURIComponent(params.country || '').toUpperCase();
    const product = decodeURIComponent(params.product || '').toLowerCase();
    return mortgageQuotes(snapshots.mortgages).find((item) => item.source === source && item.country === country && slug(item.product) === product);
  }
  if (kind === 'inflation') {
    const source = decodeURIComponent(params.source || '').toLowerCase();
    const country = decodeURIComponent(params.country || '').toUpperCase();
    const index = decodeURIComponent(params.index || '').toLowerCase();
    return inflationQuotes(snapshots.inflation).find((item) => item.source === source && item.country === country && slug(item.index) === index);
  }
  if (kind === 'cost-of-living') {
    const source = decodeURIComponent(params.source || '').toLowerCase();
    const country = decodeURIComponent(params.country || '').toUpperCase();
    return costOfLivingQuotes(snapshots.costOfLiving).find((item) => item.source === source && item.country === country);
  }
  return undefined;
}

export function queryRateHistory(snapshot: RateHistorySnapshot, query: RateHistoryQuery = {}): RateHistorySeries[] {
  const kind = query.kind?.trim().toLowerCase();
  const source = query.source?.trim().toLowerCase();
  const base = query.base?.trim().toUpperCase();
  const quote = query.quote?.trim().toUpperCase();
  const country = query.country?.trim().toUpperCase();
  const product = query.product?.trim().toLowerCase();
  const index = query.index?.trim().toLowerCase();
  return snapshot.series
    .filter((series) => {
      if (kind && series.kind !== kind && !(kind === 'fx' && series.kind === 'exchange_rate') && !(kind === 'mortgage' && series.kind === 'mortgage_rate') && !(kind === 'cost' && series.kind === 'cost_of_living')) return false;
      if (source && series.source !== source) return false;
      if (base && series.base !== base) return false;
      if (quote && series.quote !== quote) return false;
      if (country && series.country !== country) return false;
      if (product && slug(series.product || '') !== slug(product) && (series.product || '').toLowerCase() !== product) return false;
      if (index && slug(series.index || '') !== slug(index) && (series.index || '').toLowerCase() !== index) return false;
      return true;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function historyChange(points: RateHistoryPoint[]): { first: RateHistoryPoint; last: RateHistoryPoint; change: number } | null {
  if (points.length < 2) return null;
  const first = points[0]!;
  const last = points.at(-1)!;
  return { first, last, change: last.value - first.value };
}

const observationDay = (value: string) => value.slice(0, 10);

export function changeVersusPreviousObservation(
  points: RateHistoryPoint[],
  stored: { observed_at: string; value: number }
): { previous: RateHistoryPoint; change: number } | null {
  if (!stored.observed_at || !Number.isFinite(stored.value)) return null;
  const storedDay = observationDay(stored.observed_at);
  const ordered = [...points]
    .filter((point) => Number.isFinite(point.value) && point.observed_at)
    .sort((a, b) => a.observed_at.localeCompare(b.observed_at));
  const unique = new Map<string, RateHistoryPoint>();
  for (const point of ordered) unique.set(observationDay(point.observed_at), point);
  const series = [...unique.values()];
  const index = series.findIndex((point) => observationDay(point.observed_at) === storedDay);
  const previous = index > 0
    ? series[index - 1]
    : index === 0
      ? undefined
      : [...series].reverse().find((point) => observationDay(point.observed_at) < storedDay);
  if (!previous) return null;
  return { previous, change: stored.value - previous.value };
}

export function downsamplePoints(points: RateHistoryPoint[], maxPoints = 180): RateHistoryPoint[] {
  if (points.length <= maxPoints) return points;
  const sampled: RateHistoryPoint[] = [];
  const lastIndex = points.length - 1;
  for (let i = 0; i < maxPoints; i++) {
    const index = Math.round((i * lastIndex) / (maxPoints - 1));
    const point = points[index]!;
    if (!sampled.length || sampled.at(-1) !== point) sampled.push(point);
  }
  return sampled;
}

export function currentQuoteValue(quote: RateQuote): number {
  if (quote.kind === 'exchange_rate') return quote.rate;
  if (quote.kind === 'mortgage_rate') return quote.rate;
  if (quote.kind === 'inflation') return quote.value;
  return quote.usd_purchasing_power;
}

export type { CostOfLivingQuote, ExchangeRateQuote, InflationQuote, MortgageRateQuote };
