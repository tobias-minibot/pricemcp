import { quoteFreshness, snapshotFreshness } from './rates-freshness.js';

export type RateKind = 'exchange_rate' | 'mortgage_rate' | 'inflation' | 'cost_of_living';

export interface RateQuoteBase {
  kind: RateKind;
  source: string;
  source_name: string;
  source_url: string;
  observed_at: string;
  collected_at: string;
  terms: string;
  attribution: string;
}

export interface ExchangeRateQuote extends RateQuoteBase {
  kind: 'exchange_rate';
  base: string;
  quote: string;
  rate: number;
  published_rate: number;
  published_unit: number;
}

export type MortgageRateType = 'fixed' | 'variable' | 'mixed';
export type MortgageFigureKind = 'national_average' | 'lender_survey' | 'posted_rate' | 'quoted_average' | 'effective_average';

export interface MortgageRateQuote extends RateQuoteBase {
  kind: 'mortgage_rate';
  geography: string;
  country: string;
  country_name: string;
  product: string;
  loan_type: string;
  rate: number;
  rate_unit: 'percent';
  rate_type: MortgageRateType;
  measure: string;
  figure_kind: MortgageFigureKind;
  term_months?: number;
}

export interface InflationQuote extends RateQuoteBase {
  kind: 'inflation';
  geography: string;
  country: string;
  country_name: string;
  index: string;
  measure: string;
  period: string;
  value: number;
  unit: 'percent' | 'index';
  published_at: string;
}

export interface CostOfLivingQuote extends RateQuoteBase {
  kind: 'cost_of_living';
  geography: string;
  country: string;
  country_name: string;
  measure: string;
  period: string;
  price_level_index: number;
  published_price_level_index: number;
  published_base: string;
  usd_purchasing_power: number;
  value: number;
  unit: 'usd_purchasing_power';
  reference_currency: 'USD';
  published_at: string;
}

export type RateQuote = ExchangeRateQuote | MortgageRateQuote | InflationQuote | CostOfLivingQuote;

export type RatesSourceRefreshStatus = 'success' | 'failed';

export interface RatesSourceStatus {
  source: string;
  source_name: string;
  status: RatesSourceRefreshStatus;
  collected_at: string;
  last_success_at: string | null;
  quote_count: number;
  errors: string[];
}

export interface RatesSnapshot {
  generated_at: string;
  quotes: RateQuote[];
  sources?: RatesSourceStatus[];
}

export interface ExchangeRateQuery {
  base?: string;
  quote?: string;
  source?: string;
}

export interface MortgageRateQuery {
  country?: string;
  source?: string;
  rate_type?: string;
}

export interface InflationQuery {
  country?: string;
  source?: string;
}

export interface CostOfLivingQuery {
  country?: string;
  source?: string;
}

const ISO_CURRENCY = /^[A-Z]{3}$/;

export function isIsoCurrency(code: string): boolean {
  return ISO_CURRENCY.test(code);
}

export function normalizeCurrency(code: string | undefined): string | undefined {
  if (code === undefined || code === '') return undefined;
  const normalized = code.trim().toUpperCase();
  if (!isIsoCurrency(normalized)) throw Object.assign(new Error(`currency must be a 3-letter ISO code`), { statusCode: 400 });
  return normalized;
}

export function exchangeQuotes(snapshot: RatesSnapshot): ExchangeRateQuote[] {
  return snapshot.quotes.filter((quote): quote is ExchangeRateQuote => quote.kind === 'exchange_rate');
}

export function queryExchangeRates(snapshot: RatesSnapshot, query: ExchangeRateQuery = {}): ExchangeRateQuote[] {
  const base = normalizeCurrency(query.base);
  const quote = normalizeCurrency(query.quote);
  const source = query.source?.trim().toLowerCase() || undefined;
  return exchangeQuotes(snapshot)
    .filter((item) => {
      if (source && item.source !== source) return false;
      if (base && quote) return (item.base === base && item.quote === quote) || (item.base === quote && item.quote === base);
      if (base) return item.base === base || item.quote === base;
      if (quote) return item.base === quote || item.quote === quote;
      return true;
    })
    .sort((a, b) => a.source.localeCompare(b.source) || a.base.localeCompare(b.base) || a.quote.localeCompare(b.quote) || a.observed_at.localeCompare(b.observed_at));
}

export function exchangeRateSummary(snapshot: RatesSnapshot, query: ExchangeRateQuery = {}) {
  const quotes = queryExchangeRates(snapshot, query);
  const currencies = [...new Set(exchangeQuotes(snapshot).flatMap((item) => [item.base, item.quote]))].sort();
  const sources = [...new Map(exchangeQuotes(snapshot).map((item) => [item.source, { source: item.source, source_name: item.source_name, source_url: item.source_url, attribution: item.attribution, terms: item.terms }])).values()]
    .sort((a, b) => a.source.localeCompare(b.source));
  const observed = quotes.map((item) => item.observed_at).sort();
  return {
    status: quotes.length ? 'ok' : 'no_match',
    kind: 'exchange_rate' as const,
    generated_at: snapshot.generated_at,
    query: { base: query.base?.toUpperCase() ?? null, quote: query.quote?.toUpperCase() ?? null, source: query.source ?? null },
    currency_count: currencies.length,
    currencies,
    sources,
    quote_count: quotes.length,
    observed_from: observed[0] ?? null,
    observed_to: observed.at(-1) ?? null,
    ranking: 'Quotes are listed by source, then currency pair. No source is ranked above another.',
    freshness: snapshotFreshness(snapshot),
    quotes: quotes.map((quote) => ({ ...quote, freshness: quoteFreshness(snapshot, quote) }))
  };
}

const ISO_COUNTRY = /^[A-Z]{2}$/;
const MORTGAGE_RATE_TYPES = new Set(['fixed', 'variable', 'mixed']);

export function normalizeCountry(code: string | undefined): string | undefined {
  if (code === undefined || code === '') return undefined;
  const normalized = code.trim().toUpperCase();
  if (normalized === 'UK') return 'GB';
  if (normalized === 'U2' || normalized === 'EA') return 'EA';
  if (normalized === 'EU27' || normalized === 'EU27_2020') return 'EU';
  if (normalized !== 'EA' && normalized !== 'EU' && !ISO_COUNTRY.test(normalized)) {
    throw Object.assign(new Error('country must be a 2-letter ISO code, EA for the euro area, or EU for the European Union'), { statusCode: 400 });
  }
  return normalized;
}

export function normalizeMortgageRateType(value: string | undefined): MortgageRateType | undefined {
  if (value === undefined || value === '') return undefined;
  const normalized = value.trim().toLowerCase();
  if (!MORTGAGE_RATE_TYPES.has(normalized)) {
    throw Object.assign(new Error('rate_type must be fixed, variable, or mixed'), { statusCode: 400 });
  }
  return normalized as MortgageRateType;
}

export function mortgageQuotes(snapshot: RatesSnapshot): MortgageRateQuote[] {
  return snapshot.quotes.filter((quote): quote is MortgageRateQuote => quote.kind === 'mortgage_rate');
}

export function queryMortgageRates(snapshot: RatesSnapshot, query: MortgageRateQuery = {}): MortgageRateQuote[] {
  const country = normalizeCountry(query.country);
  const source = query.source?.trim().toLowerCase() || undefined;
  const rateType = normalizeMortgageRateType(query.rate_type);
  return mortgageQuotes(snapshot)
    .filter((item) => {
      if (country && item.country !== country) return false;
      if (source && item.source !== source) return false;
      if (rateType && item.rate_type !== rateType) return false;
      return true;
    })
    .sort((a, b) => a.country.localeCompare(b.country) || a.source.localeCompare(b.source) || a.product.localeCompare(b.product) || a.observed_at.localeCompare(b.observed_at));
}

export function mortgageRateSummary(snapshot: RatesSnapshot, query: MortgageRateQuery = {}) {
  const quotes = queryMortgageRates(snapshot, query);
  const countries = [...new Map(mortgageQuotes(snapshot).map((item) => [item.country, { country: item.country, country_name: item.country_name }])).values()]
    .sort((a, b) => a.country.localeCompare(b.country));
  const sources = [...new Map(mortgageQuotes(snapshot).map((item) => [item.source, { source: item.source, source_name: item.source_name, source_url: item.source_url, attribution: item.attribution, terms: item.terms }])).values()]
    .sort((a, b) => a.source.localeCompare(b.source));
  const observed = quotes.map((item) => item.observed_at).sort();
  return {
    status: quotes.length ? 'ok' : 'no_match',
    kind: 'mortgage_rate' as const,
    generated_at: snapshot.generated_at,
    query: { country: query.country ? normalizeCountry(query.country) ?? null : null, source: query.source ?? null, rate_type: query.rate_type ?? null },
    country_count: countries.length,
    countries,
    sources,
    quote_count: quotes.length,
    observed_from: observed[0] ?? null,
    observed_to: observed.at(-1) ?? null,
    ranking: 'Quotes are listed by country, then source, then product. No country, lender, or source is ranked above another.',
    advice_boundary: 'These figures are published averages, surveys, quoted rates, or posted rates. They are not a personal mortgage offer and not financial advice.',
    freshness: snapshotFreshness(snapshot),
    quotes: quotes.map((quote) => ({ ...quote, freshness: quoteFreshness(snapshot, quote) }))
  };
}

export function inflationQuotes(snapshot: RatesSnapshot): InflationQuote[] {
  return snapshot.quotes.filter((quote): quote is InflationQuote => quote.kind === 'inflation');
}

export function queryInflationRates(snapshot: RatesSnapshot, query: InflationQuery = {}): InflationQuote[] {
  const country = normalizeCountry(query.country);
  const source = query.source?.trim().toLowerCase() || undefined;
  return inflationQuotes(snapshot)
    .filter((item) => {
      if (country && item.country !== country) return false;
      if (source && item.source !== source) return false;
      return true;
    })
    .sort((a, b) => a.country.localeCompare(b.country) || a.source.localeCompare(b.source) || a.measure.localeCompare(b.measure) || a.period.localeCompare(b.period) || a.observed_at.localeCompare(b.observed_at));
}

export function inflationRateSummary(snapshot: RatesSnapshot, query: InflationQuery = {}) {
  const quotes = queryInflationRates(snapshot, query);
  const countries = [...new Map(inflationQuotes(snapshot).map((item) => [item.country, { country: item.country, country_name: item.country_name }])).values()]
    .sort((a, b) => a.country.localeCompare(b.country));
  const sources = [...new Map(inflationQuotes(snapshot).map((item) => [item.source, { source: item.source, source_name: item.source_name, source_url: item.source_url, attribution: item.attribution, terms: item.terms }])).values()]
    .sort((a, b) => a.source.localeCompare(b.source));
  const observed = quotes.map((item) => item.observed_at).sort();
  return {
    status: quotes.length ? 'ok' : 'no_match',
    kind: 'inflation' as const,
    generated_at: snapshot.generated_at,
    query: { country: query.country ? normalizeCountry(query.country) ?? null : null, source: query.source ?? null },
    country_count: countries.length,
    countries,
    sources,
    quote_count: quotes.length,
    observed_from: observed[0] ?? null,
    observed_to: observed.at(-1) ?? null,
    ranking: 'Quotes are listed by country, then source, then measure. No country or source is ranked above another.',
    advice_boundary: 'These figures are published inflation rates for a stated index and period. They are not a personal cost-of-living estimate and not financial advice.',
    freshness: snapshotFreshness(snapshot),
    quotes: quotes.map((quote) => ({ ...quote, freshness: quoteFreshness(snapshot, quote) }))
  };
}

export function costOfLivingQuotes(snapshot: RatesSnapshot): CostOfLivingQuote[] {
  return snapshot.quotes.filter((quote): quote is CostOfLivingQuote => quote.kind === 'cost_of_living');
}

export function queryCostOfLiving(snapshot: RatesSnapshot, query: CostOfLivingQuery = {}): CostOfLivingQuote[] {
  const country = normalizeCountry(query.country);
  const source = query.source?.trim().toLowerCase() || undefined;
  return costOfLivingQuotes(snapshot)
    .filter((item) => {
      if (country && item.country !== country) return false;
      if (source && item.source !== source) return false;
      return true;
    })
    .sort((a, b) => a.country.localeCompare(b.country) || a.source.localeCompare(b.source) || a.measure.localeCompare(b.measure) || a.period.localeCompare(b.period) || a.observed_at.localeCompare(b.observed_at));
}

export function costOfLivingSummary(snapshot: RatesSnapshot, query: CostOfLivingQuery = {}) {
  const quotes = queryCostOfLiving(snapshot, query);
  const countries = [...new Map(costOfLivingQuotes(snapshot).map((item) => [item.country, { country: item.country, country_name: item.country_name }])).values()]
    .sort((a, b) => a.country.localeCompare(b.country));
  const sources = [...new Map(costOfLivingQuotes(snapshot).map((item) => [item.source, { source: item.source, source_name: item.source_name, source_url: item.source_url, attribution: item.attribution, terms: item.terms }])).values()]
    .sort((a, b) => a.source.localeCompare(b.source));
  const observed = quotes.map((item) => item.observed_at).sort();
  return {
    status: quotes.length ? 'ok' : 'no_match',
    kind: 'cost_of_living' as const,
    generated_at: snapshot.generated_at,
    query: { country: query.country ? normalizeCountry(query.country) ?? null : null, source: query.source ?? null },
    country_count: countries.length,
    countries,
    sources,
    quote_count: quotes.length,
    observed_from: observed[0] ?? null,
    observed_to: observed.at(-1) ?? null,
    ranking: 'Quotes are listed by country, then source, then measure. No country or source is ranked above another.',
    advice_boundary: 'These figures compare national purchasing-power price levels for a stated measure and year. They show what one US dollar is worth in that country compared with the United States. They are not a precise personal budget and not financial advice.',
    freshness: snapshotFreshness(snapshot),
    quotes: quotes.map((quote) => ({ ...quote, freshness: quoteFreshness(snapshot, quote) }))
  };
}
