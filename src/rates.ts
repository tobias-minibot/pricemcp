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

export interface MortgageRateQuote extends RateQuoteBase {
  kind: 'mortgage_rate';
  geography: string;
  product: string;
  rate: number;
  rate_unit: 'percent';
  term_months?: number;
}

export interface InflationQuote extends RateQuoteBase {
  kind: 'inflation';
  geography: string;
  index: string;
  period: string;
  value: number;
  unit: 'percent' | 'index';
}

export interface CostOfLivingQuote extends RateQuoteBase {
  kind: 'cost_of_living';
  geography: string;
  reference_currency: string;
  value: number;
  unit: 'local_ppp_per_usd' | 'usd_ppp_factor';
}

export type RateQuote = ExchangeRateQuote | MortgageRateQuote | InflationQuote | CostOfLivingQuote;

export interface RatesSnapshot {
  generated_at: string;
  quotes: RateQuote[];
}

export interface ExchangeRateQuery {
  base?: string;
  quote?: string;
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
    quotes
  };
}
