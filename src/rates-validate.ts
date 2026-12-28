import {
  isIsoCurrency,
  type CostOfLivingQuote,
  type ExchangeRateQuote,
  type InflationQuote,
  type MortgageRateQuote,
  type RateKind,
  type RateQuote,
  type RatesSnapshot,
  type RatesSourceStatus
} from './rates.js';

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const ISO_COUNTRY = /^(?:[A-Z]{2}|EA|EU)$/;
const MORTGAGE_RATE_TYPES = new Set(['fixed', 'variable', 'mixed']);
const MORTGAGE_FIGURE_KINDS = new Set(['national_average', 'lender_survey', 'posted_rate', 'quoted_average', 'effective_average']);

export class RatesValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RatesValidationError';
  }
}

const fail = (message: string): never => {
  throw new RatesValidationError(message);
};

const requireText = (value: unknown, field: string) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${field} is required`);
  return value as string;
};

const requireHttps = (value: unknown, field: string) => {
  const text = requireText(value, field);
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:') fail(`${field} must be an https URL`);
  } catch (error) {
    if (error instanceof RatesValidationError) throw error;
    fail(`${field} must be an https URL`);
  }
  return text;
};

const requireTimestamp = (value: unknown, field: string) => {
  const text = requireText(value, field);
  if (!ISO_TIMESTAMP.test(text) || Number.isNaN(Date.parse(text))) fail(`${field} must be an ISO timestamp`);
  return text;
};

const requireFinite = (value: unknown, field: string) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${field} must be a finite number`);
  return value as number;
};

function validateBase(quote: RateQuote, kind: RateKind) {
  if (quote.kind !== kind) fail(`quote kind must be ${kind}`);
  requireText(quote.source, 'source');
  requireText(quote.source_name, 'source_name');
  requireHttps(quote.source_url, 'source_url');
  requireTimestamp(quote.observed_at, 'observed_at');
  requireTimestamp(quote.collected_at, 'collected_at');
  requireText(quote.terms, 'terms');
  requireText(quote.attribution, 'attribution');
}

function validateExchange(quote: ExchangeRateQuote) {
  validateBase(quote, 'exchange_rate');
  if (!isIsoCurrency(quote.base) || !isIsoCurrency(quote.quote)) fail('exchange-rate currencies must be 3-letter ISO codes');
  if (requireFinite(quote.rate, 'rate') <= 0) fail('exchange rate must be greater than zero');
  if (requireFinite(quote.published_rate, 'published_rate') <= 0) fail('published exchange rate must be greater than zero');
  if (!Number.isInteger(quote.published_unit) || quote.published_unit < 1) fail('published_unit must be a positive integer');
}

function validateMortgage(quote: MortgageRateQuote) {
  validateBase(quote, 'mortgage_rate');
  if (!ISO_COUNTRY.test(quote.country)) fail('mortgage country must be a 2-letter ISO code, EA, or EU');
  requireText(quote.country_name, 'country_name');
  requireText(quote.product, 'product');
  requireText(quote.loan_type, 'loan_type');
  requireText(quote.measure, 'measure');
  if (!MORTGAGE_RATE_TYPES.has(quote.rate_type)) fail('mortgage rate_type must be fixed, variable, or mixed');
  if (!MORTGAGE_FIGURE_KINDS.has(quote.figure_kind)) fail('mortgage figure_kind is not a recognized published figure');
  if (quote.rate_unit !== 'percent') fail('mortgage rate_unit must be percent');
  const rate = requireFinite(quote.rate, 'rate');
  if (rate <= 0 || rate > 40) fail('mortgage rate must be a published percent between 0 and 40');
  if (/policy rate|bank rate|cash rate|federal funds/i.test(quote.product)) fail('a central-bank policy rate cannot be stored as a mortgage rate');
}

function validateInflation(quote: InflationQuote) {
  validateBase(quote, 'inflation');
  if (!ISO_COUNTRY.test(quote.country)) fail('inflation country must be a 2-letter ISO code, EA, or EU');
  requireText(quote.country_name, 'country_name');
  requireText(quote.index, 'index');
  requireText(quote.measure, 'measure');
  requireText(quote.period, 'period');
  requireTimestamp(quote.published_at, 'published_at');
  if (quote.unit !== 'percent' && quote.unit !== 'index') fail('inflation unit must be percent or index');
  const value = requireFinite(quote.value, 'value');
  if (value <= -50 || value > 10_000) fail('inflation value is outside the accepted published range');
}

function validateCostOfLiving(quote: CostOfLivingQuote) {
  validateBase(quote, 'cost_of_living');
  if (!ISO_COUNTRY.test(quote.country)) fail('cost-of-living country must be a 2-letter ISO code, EA, or EU');
  requireText(quote.country_name, 'country_name');
  requireText(quote.measure, 'measure');
  requireText(quote.period, 'period');
  requireTimestamp(quote.published_at, 'published_at');
  if (quote.unit !== 'usd_purchasing_power') fail('cost-of-living unit must be usd_purchasing_power');
  if (quote.reference_currency !== 'USD') fail('cost-of-living reference currency must be USD');
  if (requireFinite(quote.price_level_index, 'price_level_index') <= 0) fail('price_level_index must be greater than zero');
  if (requireFinite(quote.published_price_level_index, 'published_price_level_index') <= 0) fail('published_price_level_index must be greater than zero');
  if (requireFinite(quote.usd_purchasing_power, 'usd_purchasing_power') <= 0) fail('usd_purchasing_power must be greater than zero');
  if (requireFinite(quote.value, 'value') <= 0) fail('cost-of-living value must be greater than zero');
}

export function validateRateQuote(quote: RateQuote, kind?: RateKind) {
  const expected = kind ?? quote.kind;
  if (expected === 'exchange_rate') validateExchange(quote as ExchangeRateQuote);
  else if (expected === 'mortgage_rate') validateMortgage(quote as MortgageRateQuote);
  else if (expected === 'inflation') validateInflation(quote as InflationQuote);
  else validateCostOfLiving(quote as CostOfLivingQuote);
}

function validateSourceStatus(source: RatesSourceStatus) {
  requireText(source.source, 'sources.source');
  requireText(source.source_name, 'sources.source_name');
  if (source.status !== 'success' && source.status !== 'failed') fail('sources.status must be success or failed');
  requireTimestamp(source.collected_at, 'sources.collected_at');
  if (source.last_success_at !== null) requireTimestamp(source.last_success_at, 'sources.last_success_at');
  if (!Number.isInteger(source.quote_count) || source.quote_count < 0) fail('sources.quote_count must be a non-negative integer');
  if (!Array.isArray(source.errors) || source.errors.some((item) => typeof item !== 'string')) fail('sources.errors must be a list of strings');
}

export function validateRatesSnapshot(snapshot: RatesSnapshot, kind: RateKind): RatesSnapshot {
  if (!snapshot || typeof snapshot !== 'object') fail('snapshot is required');
  requireTimestamp(snapshot.generated_at, 'generated_at');
  if (!Array.isArray(snapshot.quotes)) fail('quotes must be a list');
  for (const quote of snapshot.quotes) validateRateQuote(quote, kind);
  if (snapshot.sources) {
    if (!Array.isArray(snapshot.sources)) fail('sources must be a list');
    const seen = new Set<string>();
    for (const source of snapshot.sources) {
      validateSourceStatus(source);
      if (seen.has(source.source)) fail(`duplicate source status for ${source.source}`);
      seen.add(source.source);
    }
  }
  return snapshot;
}
