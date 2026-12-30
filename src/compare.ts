import { webMcpClientScript } from './webmcp.js';
import {
  convertWithLatestStoredRates,
  currencyName,
  snapshotCurrencies,
  type ConversionResult
} from './currency-convert.js';
import { ratePath } from './rate-history.js';
import { favoritesClientScript, favoritesCss, followButton, followRow } from './favorites.js';
import { quoteFreshness } from './rates-freshness.js';
import { freshnessCss, quoteFreshnessHtml, ratesFreshnessBanner } from './rates-freshness-html.js';
import {
  brandMark,
  consumerA11yCss,
  consumerNavCss,
  consumerHead,
  scrollToResultsScript,
  shareClientScript,
  sharePanel,
  skipLink,
  sourceAnchor,
  type ConsumerPageContext
} from './consumer-chrome.js';
import {
  costOfLivingQuotes,
  inflationQuotes,
  isIsoCurrency,
  mortgageQuotes,
  normalizeCountry,
  type CostOfLivingQuote,
  type InflationQuote,
  type MortgageRateQuote,
  type RatesSnapshot
} from './rates.js';

export const COMPARE_KINDS = ['mortgages', 'inflation', 'cost', 'currencies'] as const;
export type CompareKind = (typeof COMPARE_KINDS)[number];
export const COMPARE_SLOTS = 4;
export const DEFAULT_COMPARE_KIND: CompareKind = 'mortgages';
export const DEFAULT_MORTGAGE_COUNTRIES = ['US', 'GB', 'CA'];
export const DEFAULT_INFLATION_COUNTRIES = ['US', 'GB', 'JP'];
export const DEFAULT_COST_COUNTRIES = ['US', 'JP', 'DE'];
export const DEFAULT_COMPARE_BASE = 'USD';
export const DEFAULT_COMPARE_CURRENCIES = ['EUR', 'JPY', 'GBP'];

export interface CompareSnapshots {
  fx: RatesSnapshot;
  mortgages: RatesSnapshot;
  inflation: RatesSnapshot;
  costOfLiving: RatesSnapshot;
}

export interface CompareQuery {
  kind?: string;
  c1?: string;
  c2?: string;
  c3?: string;
  c4?: string;
  countries?: string;
  currencies?: string;
  base?: string;
}

export interface CompareChoice {
  code: string;
  name: string;
}

export interface DefinitionFlag {
  differs: boolean;
  title: string;
  detail: string;
  summaries: string[];
}

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
const safeSourceUrl = (value: unknown) => {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

const FIGURE_KIND_LABEL: Record<string, string> = {
  national_average: 'national average',
  lender_survey: 'lender survey',
  posted_rate: 'posted rate',
  quoted_average: 'quoted average',
  effective_average: 'effective average'
};

const RATE_TYPE_LABEL: Record<string, string> = {
  fixed: 'fixed',
  variable: 'variable',
  mixed: 'mixed fixed and variable'
};

const KIND_LABEL: Record<CompareKind, string> = {
  mortgages: 'Mortgage rates',
  inflation: 'Inflation',
  cost: 'Cost of living',
  currencies: 'Currencies'
};

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'date unknown';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const formatPercent = (value: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)}%`;
const formatRate = (value: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(value);
const formatPurchasingPower = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];
const listJoin = (values: string[]) => {
  if (!values.length) return '';
  if (values.length === 1) return values[0]!;
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(', ')}, and ${values.at(-1)}`;
};

export const figureKindLabel = (kind: string) => FIGURE_KIND_LABEL[kind] || kind.replace(/_/g, ' ');
export const rateTypeLabel = (rateType: string) => RATE_TYPE_LABEL[rateType] || rateType;

export function parseCompareKind(raw: unknown): CompareKind {
  const value = String(raw ?? '').trim().toLowerCase();
  if (value === 'mortgage' || value === 'mortgage-rates') return 'mortgages';
  if (value === 'cost-of-living' || value === 'costofliving' || value === 'dollar') return 'cost';
  if (value === 'currency' || value === 'fx' || value === 'exchange') return 'currencies';
  return (COMPARE_KINDS as readonly string[]).includes(value) ? value as CompareKind : DEFAULT_COMPARE_KIND;
}

const countryNameFromCode = (code: string, fallback = '') => {
  if (fallback) return fallback;
  if (code === 'EA') return 'Euro area';
  if (code === 'EU') return 'European Union';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
};

export function compareCountryPath(code: string): string {
  return `/country/${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function countriesWithStoredPages(snapshots: CompareSnapshots): Set<string> {
  return new Set([
    ...mortgageQuotes(snapshots.mortgages).map((quote) => quote.country),
    ...inflationQuotes(snapshots.inflation).map((quote) => quote.country),
    ...costOfLivingQuotes(snapshots.costOfLiving).map((quote) => quote.country)
  ]);
}

const parseCountryToken = (raw: string): { code: string; valid: boolean; error: string | null } => {
  const text = raw.trim();
  if (!text) return { code: '', valid: true, error: null };
  try {
    const code = normalizeCountry(text);
    return code ? { code, valid: true, error: null } : { code: '', valid: true, error: null };
  } catch {
    return { code: '', valid: false, error: `“${text}” is not a country code PriceMCP can compare. Use a 2-letter code such as US or JP.` };
  }
};

const parseCurrencyToken = (raw: string): { code: string; valid: boolean; error: string | null } => {
  const text = raw.trim().toUpperCase();
  if (!text) return { code: '', valid: true, error: null };
  if (!isIsoCurrency(text)) {
    return { code: '', valid: false, error: `“${raw.trim()}” is not a 3-letter currency code, such as EUR.` };
  }
  return { code: text, valid: true, error: null };
};

const splitList = (raw: unknown) => String(raw ?? '').split(/[,\s]+/).map((item) => item.trim()).filter(Boolean);

export function requestedCompareCodes(query: CompareQuery, kind: CompareKind): string[] {
  const slots = [query.c1, query.c2, query.c3, query.c4].map((value) => String(value ?? '').trim()).filter(Boolean);
  if (slots.length) return slots;
  if (kind === 'currencies') return splitList(query.currencies);
  return splitList(query.countries);
}

export function defaultCodesForKind(kind: CompareKind, available: string[]): string[] {
  const preferred = kind === 'mortgages'
    ? DEFAULT_MORTGAGE_COUNTRIES
    : kind === 'inflation'
      ? DEFAULT_INFLATION_COUNTRIES
      : kind === 'cost'
        ? DEFAULT_COST_COUNTRIES
        : DEFAULT_COMPARE_CURRENCIES;
  const known = new Set(available);
  const picked = preferred.filter((code) => known.has(code));
  if (picked.length >= 2) return picked.slice(0, COMPARE_SLOTS);
  return available.slice(0, Math.min(3, COMPARE_SLOTS));
}

export function countryChoices(quotes: Array<{ country: string; country_name: string }>): CompareChoice[] {
  return [...new Map(quotes.map((quote) => [quote.country, { code: quote.country, name: quote.country_name || countryNameFromCode(quote.country) }])).values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
}

const latestByKey = <T extends { source: string; observed_at: string; collected_at: string }>(quotes: T[], key: (quote: T) => string) => {
  const latest = new Map<string, T>();
  for (const quote of quotes) {
    const id = key(quote);
    const current = latest.get(id);
    if (!current || quote.observed_at > current.observed_at || (quote.observed_at === current.observed_at && quote.collected_at > current.collected_at)) {
      latest.set(id, quote);
    }
  }
  return [...latest.values()];
};

export function storedMortgageQuotesForCountry(snapshot: RatesSnapshot, country: string): MortgageRateQuote[] {
  return latestByKey(
    mortgageQuotes(snapshot).filter((quote) => quote.country === country),
    (quote) => `${quote.source}:${quote.product}`
  ).sort((a, b) => a.source.localeCompare(b.source) || a.product.localeCompare(b.product));
}

export function storedInflationQuotesForCountry(snapshot: RatesSnapshot, country: string): InflationQuote[] {
  return latestByKey(
    inflationQuotes(snapshot).filter((quote) => quote.country === country),
    (quote) => `${quote.source}:${quote.index}:${quote.measure}`
  ).sort((a, b) => a.source.localeCompare(b.source) || a.measure.localeCompare(b.measure) || a.period.localeCompare(b.period));
}

export function storedCostQuotesForCountry(snapshot: RatesSnapshot, country: string): CostOfLivingQuote[] {
  return latestByKey(
    costOfLivingQuotes(snapshot).filter((quote) => quote.country === country),
    (quote) => `${quote.source}:${quote.measure}:${quote.period}`
  ).sort((a, b) => a.source.localeCompare(b.source) || a.period.localeCompare(b.period) || a.measure.localeCompare(b.measure));
}

const inflationFamily = (quote: InflationQuote) => {
  const text = `${quote.index} ${quote.measure}`.toLowerCase();
  const index = /hicp/.test(text) ? 'HICP' : /ipca/.test(text) ? 'IPCA' : /cpih/.test(text) ? 'CPIH' : /cpi/.test(text) ? 'CPI' : quote.index;
  const window = /annual average|yearly figure/.test(text) ? 'annual average' : /year over year|year-over-year|12-month|annual rate/.test(text) ? 'year over year' : 'published inflation';
  return `${index}, ${window}`;
};

const costFamily = (quote: CostOfLivingQuote) => {
  const text = quote.measure.toLowerCase();
  if (/household/.test(text)) return 'household consumption price level';
  if (/actual individual consumption/.test(text)) return 'actual individual consumption price level';
  if (/gdp/.test(text)) return 'GDP price level';
  return 'purchasing-power price level';
};

export function mortgageDefinitionFlag(columns: Array<{ name: string; quotes: MortgageRateQuote[] }>): DefinitionFlag {
  const withQuotes = columns.filter((column) => column.quotes.length);
  const summaries = withQuotes.map((column) => {
    const kinds = unique(column.quotes.map((quote) => figureKindLabel(quote.figure_kind)));
    const types = unique(column.quotes.map((quote) => rateTypeLabel(quote.rate_type)));
    const products = unique(column.quotes.map((quote) => quote.product));
    return `${column.name}: ${listJoin(kinds)}; ${listJoin(types)}. Products include ${listJoin(products.slice(0, 3))}${products.length > 3 ? ', and others' : ''}.`;
  });
  if (withQuotes.length < 2) {
    return {
      differs: false,
      title: 'Choose at least two countries to compare mortgage rates.',
      detail: 'Each mortgage figure stays labeled by term, whether it is fixed or variable, and whether it is a national average, survey, posted rate, or quoted average.',
      summaries
    };
  }
  const signatures = withQuotes.map((column) => unique(column.quotes.map((quote) => `${quote.figure_kind}|${quote.rate_type}|${quote.product}|${quote.loan_type}`)).sort().join('||'));
  const kindSets = withQuotes.map((column) => unique(column.quotes.map((quote) => quote.figure_kind)).sort().join(','));
  const typeSets = withQuotes.map((column) => unique(column.quotes.map((quote) => quote.rate_type)).sort().join(','));
  const productSets = withQuotes.map((column) => unique(column.quotes.map((quote) => quote.product)).sort().join(','));
  const differs = new Set(signatures).size > 1 || new Set(kindSets).size > 1 || new Set(typeSets).size > 1 || new Set(productSets).size > 1;
  if (!differs) {
    return {
      differs: false,
      title: 'These countries publish the same kind of mortgage figures.',
      detail: 'The labels still matter. Check the term, whether each rate is fixed or variable, the date, and the source before comparing the numbers. These are published figures, not a personal mortgage offer.',
      summaries
    };
  }
  return {
    differs: true,
    title: 'These mortgage rates are not the same kind of figure.',
    detail: 'A 30-year US lender survey, a Canadian posted bank rate, and a euro-area housing-loan average can sit next to each other, but they do not measure the same loan. Read each label before comparing the numbers. These figures are not a central-bank policy rate and not a personal offer.',
    summaries
  };
}

export function inflationDefinitionFlag(columns: Array<{ name: string; quotes: InflationQuote[] }>): DefinitionFlag {
  const withQuotes = columns.filter((column) => column.quotes.length);
  const summaries = withQuotes.map((column) => {
    const families = unique(column.quotes.map(inflationFamily));
    const periods = unique(column.quotes.map((quote) => quote.period));
    return `${column.name}: ${listJoin(families)}. Periods: ${listJoin(periods)}.`;
  });
  if (withQuotes.length < 2) {
    return {
      differs: false,
      title: 'Choose at least two countries to compare inflation.',
      detail: 'Each inflation figure stays labeled by what it measures, such as headline CPI year over year or an annual average, and the period it covers.',
      summaries
    };
  }
  const familySets = withQuotes.map((column) => unique(column.quotes.map(inflationFamily)).sort().join(','));
  const periodSets = withQuotes.map((column) => unique(column.quotes.map((quote) => quote.period)).sort().join(','));
  const families = unique(withQuotes.flatMap((column) => column.quotes.map(inflationFamily)));
  const periods = unique(withQuotes.flatMap((column) => column.quotes.map((quote) => quote.period)));
  const differs = new Set(familySets).size > 1 || new Set(periodSets).size > 1 || families.length > 1 || periods.length > 1;
  if (!differs) {
    return {
      differs: false,
      title: 'These inflation figures use the same kind of measure and period.',
      detail: 'Each number is still labeled by what it measures. Confirm the source and date before comparing countries.',
      summaries
    };
  }
  return {
    differs: true,
    title: 'These inflation figures do not all measure the same thing.',
    detail: 'Compare figures that use the same measure and period. One card may show headline CPI year over year, another HICP, and another a yearly average. A monthly year-over-year print is not the same as an annual average. Read each label and period before comparing the numbers.',
    summaries
  };
}

export function costDefinitionFlag(columns: Array<{ name: string; quotes: CostOfLivingQuote[] }>): DefinitionFlag {
  const withQuotes = columns.filter((column) => column.quotes.length);
  const summaries = withQuotes.map((column) => {
    const families = unique(column.quotes.map(costFamily));
    const years = unique(column.quotes.map((quote) => quote.period));
    return `${column.name}: ${listJoin(families)}. Year: ${listJoin(years)}.`;
  });
  if (withQuotes.length < 2) {
    return {
      differs: false,
      title: 'Choose at least two countries to compare cost of living.',
      detail: 'Each figure states the purchasing-power measure and year, and shows what one US dollar is worth there. It is a national comparison, not a precise personal budget.',
      summaries
    };
  }
  const familySets = withQuotes.map((column) => unique(column.quotes.map(costFamily)).sort().join(','));
  const yearSets = withQuotes.map((column) => unique(column.quotes.map((quote) => quote.period)).sort().join(','));
  const families = unique(withQuotes.flatMap((column) => column.quotes.map(costFamily)));
  const years = unique(withQuotes.flatMap((column) => column.quotes.map((quote) => quote.period)));
  const differs = new Set(familySets).size > 1 || new Set(yearSets).size > 1 || families.length > 1 || years.length > 1;
  if (!differs) {
    return {
      differs: false,
      title: 'These cost-of-living figures use the same kind of measure and year.',
      detail: 'Each number shows what one US dollar is worth in purchasing power, using a stated purchasing-power price level and year. It is a national comparison, not a precise personal budget.',
      summaries
    };
  }
  return {
    differs: true,
    title: 'These cost-of-living figures do not all use the same measure or year.',
    detail: 'Compare cards that use the same measure and year. One figure may use a household consumption price level, another actual individual consumption or a GDP price level, and the years can differ. This is a national comparison, not a precise personal budget.',
    summaries
  };
}

const sourceLine = (name: string, url: string, observedAt: string, extra = '') => {
  const safe = safeSourceUrl(url);
  return `<p class="meta">${sourceAnchor(name, safe)} · ${esc(formatDate(observedAt))}${extra ? ` · ${esc(extra)}` : ''}</p>`;
};

function mortgageQuoteBlock(quote: MortgageRateQuote, snapshot: RatesSnapshot) {
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.product)}</a></p></div><p class="figure">${esc(formatPercent(quote.rate))}</p></div>
    <p class="label">${esc(rateTypeLabel(quote.rate_type))} · ${esc(figureKindLabel(quote.figure_kind))} · ${esc(quote.loan_type)}</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <details class="terms"><summary>Terms</summary><p class="meta">${esc(quote.terms)}</p></details>
  </div>`;
}

function inflationQuoteBlock(quote: InflationQuote, snapshot: RatesSnapshot) {
  const value = quote.unit === 'percent' ? formatPercent(quote.value) : formatRate(quote.value);
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.index)} · ${esc(quote.period)} · ${esc(quote.source_name)}</a></p></div><p class="figure">${esc(value)}</p></div>
    <p class="label">What this measures</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at, `published ${formatDate(quote.published_at)}`)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <details class="terms"><summary>Terms</summary><p class="meta">${esc(quote.terms)}</p></details>
  </div>`;
}

function costQuoteBlock(quote: CostOfLivingQuote, snapshot: RatesSnapshot) {
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">What 1 US dollar is worth here · ${esc(quote.period)} · ${esc(quote.source_name)}</a></p></div><p class="figure">${esc(formatPurchasingPower(quote.usd_purchasing_power))}</p></div>
    <p class="label">Purchasing power compared with the United States</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at, `year ${quote.period}`)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <details class="terms"><summary>Terms</summary><p class="meta">${esc(quote.terms)}</p></details>
  </div>`;
}

function currencyQuoteBlock(result: ConversionResult, snapshot: RatesSnapshot) {
  const published = `1 ${result.quote.base} = ${formatRate(result.quote.rate)} ${result.quote.quote}`;
  const used = `1 ${result.from} = ${formatRate(result.unit_rate)} ${result.to}`;
  const inverseNote = result.inverted
    ? `<p class="measure">This uses the inverse of the published ${esc(result.quote.base)} to ${esc(result.quote.quote)} rate. PriceMCP did not invent a new rate.</p>`
    : `<p class="measure">This uses the published ${esc(result.quote.base)} to ${esc(result.quote.quote)} rate.</p>`;
  return `<div class="quote-row" data-source="${esc(result.quote.source)}">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(result.quote))}">${esc(result.from)} → ${esc(result.to)}</a></p></div><p class="figure">${esc(formatRate(result.unit_rate))}</p></div>
    <p class="label">${esc(used)}</p>
    <p class="measure">Published quote: ${esc(published)}</p>
    ${inverseNote}
    <p class="measure">Official published exchange rate. This is a quoted conversion, not a bank’s customer price.</p>
    ${sourceLine(result.quote.source_name, result.quote.source_url, result.quote.observed_at)}
    ${quoteFreshnessHtml(snapshot, result.quote)}
    <details class="terms"><summary>Terms</summary><p class="meta">${esc(result.quote.terms)}</p></details>
  </div>`;
}

const textLine = (...parts: Array<string | null | undefined>) => parts.filter((part) => String(part || '').trim()).join('\n');

const sourceText = (name: string, url: string, observedAt: string, extra = '') =>
  textLine(`Source: ${name}`, safeSourceUrl(url) ? `Source URL: ${safeSourceUrl(url)}` : null, `Date: ${formatDate(observedAt)}`, extra || null);

const freshnessText = (snapshot: RatesSnapshot, quote: MortgageRateQuote | InflationQuote | CostOfLivingQuote | ConversionResult['quote']) =>
  quoteFreshness(snapshot, quote).notice;

const placeName = (name: string) => name.includes(' — ') ? name.split(' — ').slice(1).join(' — ') : name;

function mortgagePlainText(quote: MortgageRateQuote, snapshot: RatesSnapshot) {
  return textLine(
    quote.product,
    `Rate: ${formatPercent(quote.rate)}`,
    `What this is: ${rateTypeLabel(quote.rate_type)} · ${figureKindLabel(quote.figure_kind)} · ${quote.loan_type}`,
    `What this measures: ${quote.measure}`,
    'This is a published housing-loan figure, not a central-bank policy rate and not a personal mortgage offer.',
    sourceText(quote.source_name, quote.source_url, quote.observed_at),
    quote.attribution ? `Attribution: ${quote.attribution}` : null,
    quote.terms ? `Terms: ${quote.terms}` : null,
    freshnessText(snapshot, quote)
  );
}

function inflationPlainText(quote: InflationQuote, snapshot: RatesSnapshot) {
  const value = quote.unit === 'percent' ? formatPercent(quote.value) : formatRate(quote.value);
  return textLine(
    `${quote.index} · ${quote.period}`,
    `Figure: ${value}`,
    `What this measures: ${quote.measure}`,
    sourceText(quote.source_name, quote.source_url, quote.observed_at, `Published: ${formatDate(quote.published_at)}`),
    quote.attribution ? `Attribution: ${quote.attribution}` : null,
    quote.terms ? `Terms: ${quote.terms}` : null,
    freshnessText(snapshot, quote)
  );
}

function costPlainText(quote: CostOfLivingQuote, snapshot: RatesSnapshot) {
  const budgetNote = quote.measure.includes('not a precise personal budget') ? '' : ' This is a national comparison, not a precise personal budget.';
  return textLine(
    `What 1 US dollar is worth here · ${quote.period}`,
    `Purchasing power: ${formatPurchasingPower(quote.usd_purchasing_power)}`,
    'Purchasing power compared with the United States',
    `What this measures: ${quote.measure}${budgetNote}`,
    'This is a national comparison, not a precise personal budget.',
    sourceText(quote.source_name, quote.source_url, quote.observed_at, `Year: ${quote.period}`),
    quote.attribution ? `Attribution: ${quote.attribution}` : null,
    quote.terms ? `Terms: ${quote.terms}` : null,
    freshnessText(snapshot, quote)
  );
}

function currencyPlainText(result: ConversionResult, snapshot: RatesSnapshot) {
  const published = `1 ${result.quote.base} = ${formatRate(result.quote.rate)} ${result.quote.quote}`;
  const used = `1 ${result.from} = ${formatRate(result.unit_rate)} ${result.to}`;
  return textLine(
    `${result.from} → ${result.to}`,
    used,
    `Figure: ${formatRate(result.unit_rate)}`,
    `Published quote: ${published}`,
    result.inverted
      ? `What this measures: This uses the inverse of the published ${result.quote.base} to ${result.quote.quote} rate. PriceMCP did not invent a new rate. Official published exchange rate. This is a quoted conversion, not a bank’s customer price.`
      : 'What this measures: Official published exchange rate. This is a quoted conversion, not a bank’s customer price.',
    sourceText(result.quote.source_name, result.quote.source_url, result.quote.observed_at),
    result.quote.attribution ? `Attribution: ${result.quote.attribution}` : null,
    result.quote.terms ? `Terms: ${result.quote.terms}` : null,
    freshnessText(snapshot, result.quote)
  );
}

function missingCompareText(kind: CompareKind, name: string) {
  if (kind === 'currencies') {
    return `No stored official exchange rate covers this pair for ${name}. PriceMCP does not invent a cross rate or a missing quote.`;
  }
  if (kind === 'mortgages') {
    return `No stored official mortgage rate is available for ${name}. PriceMCP does not invent missing rates.`;
  }
  if (kind === 'inflation') {
    return `No stored official inflation figure is available for ${name}. PriceMCP does not invent missing rates.`;
  }
  return `No stored official cost-of-living figure is available for ${name}. PriceMCP does not invent missing figures.`;
}

function resolveCompareView(snapshots: CompareSnapshots, query: CompareQuery) {
  const kind = parseCompareKind(query.kind);
  const mortgageChoices = countryChoices(mortgageQuotes(snapshots.mortgages));
  const inflationChoices = countryChoices(inflationQuotes(snapshots.inflation));
  const costChoices = countryChoices(costOfLivingQuotes(snapshots.costOfLiving));
  const currencyChoices = snapshotCurrencies(snapshots.fx).map((code) => ({ code, name: `${code} — ${currencyName(code)}` }));
  const countryChoicesForKind = kind === 'mortgages' ? mortgageChoices : kind === 'inflation' ? inflationChoices : costChoices;
  const choices = kind === 'currencies' ? currencyChoices : countryChoicesForKind;
  const selection = resolveSelection(query, kind, choices);

  let base = DEFAULT_COMPARE_BASE;
  const baseErrors: string[] = [];
  if (kind === 'currencies') {
    const parsedBase = parseCurrencyToken(String(query.base ?? '').trim() || DEFAULT_COMPARE_BASE);
    if (!parsedBase.valid) baseErrors.push(parsedBase.error!);
    else base = parsedBase.code || DEFAULT_COMPARE_BASE;
    if (currencyChoices.length && !currencyChoices.some((choice) => choice.code === base)) {
      baseErrors.push(`No stored official exchange rate includes ${base}. PriceMCP does not invent missing rates.`);
    }
  }

  const selectedChoices = selection.codes.map((code) => choices.find((choice) => choice.code === code) || {
    code,
    name: kind === 'currencies' ? `${code} — ${currencyName(code)}` : countryNameFromCode(code)
  });

  return {
    kind,
    choices,
    currencyChoices,
    selection,
    selectedChoices,
    base,
    errors: [...selection.errors, ...baseErrors]
  };
}

export function compareFiguresPlainText(snapshots: CompareSnapshots, query: CompareQuery = {}): string {
  const { kind, choices, selection, selectedChoices, base } = resolveCompareView(snapshots, query);
  const names = selectedChoices.map((choice) => placeName(choice.name));
  const places = names.length ? listJoin(names) : (kind === 'currencies' ? 'the selected currencies' : 'the selected countries');
  const heading = kind === 'currencies'
    ? `Compare ${places} against ${currencyName(base)} — official published figures`
    : kind === 'mortgages'
      ? `Compare mortgage rates for ${places} — official published figures`
      : kind === 'inflation'
        ? `Compare inflation for ${places} — official published figures`
        : `Compare cost of living for ${places} — official published figures`;

  const intro = kind === 'currencies'
    ? `These are quoted exchange rates from ${currencyName(base)}, not purchasing power. Currencies stay in the order chosen. No currency or source is ranked above another.`
    : kind === 'mortgages'
      ? 'These are published housing-loan figures, labeled by term, whether they are fixed or variable, and whether they are a national average, survey, or posted rate. They are not central-bank policy rates and not a personal mortgage offer. Countries stay in the order chosen. No country or source is ranked above another.'
      : kind === 'inflation'
        ? 'Each figure is labeled by what it measures, such as headline CPI year over year or an annual average, and the period it covers. Countries stay in the order chosen. No country or source is ranked above another.'
        : 'Each figure states the purchasing-power measure and year, such as a purchasing-power parity price level, and shows what one US dollar is worth there. This is a national comparison, not a precise personal budget. Countries stay in the order chosen. No country or source is ranked above another.';

  const blocks: string[] = [
    heading,
    'PriceMCP',
    'This is general information, not personal financial advice.',
    intro
  ];

  if (!choices.length) {
    blocks.push('', `No official ${KIND_LABEL[kind].toLowerCase()} snapshot is available right now. PriceMCP does not invent missing rates.`);
    return blocks.join('\n');
  }

  if (kind === 'currencies') {
    blocks.push('', 'These are quoted exchange rates, not purchasing power.', `Each figure is a stored official conversion from ${currencyName(base)} into the selected currency. If a source published the opposite direction, PriceMCP uses the inverse of that stored rate and says so. Missing pairs are not filled in with a made-up cross rate.`);
    for (const choice of selectedChoices) {
      const name = placeName(choice.name);
      blocks.push('', `${choice.code} — ${name}`);
      if (choice.code === base) {
        blocks.push(`${base} compared with itself does not need an exchange rate.`);
        continue;
      }
      const results = convertWithLatestStoredRates(snapshots.fx, 1, base, choice.code);
      blocks.push(results.length
        ? results.map((result) => currencyPlainText(result, snapshots.fx)).join('\n\n')
        : `No stored official exchange rate covers ${base} to ${choice.code}. PriceMCP does not invent a cross rate or a missing quote.`);
    }
  } else if (kind === 'mortgages') {
    const columns = selectedChoices.map((choice) => ({
      ...choice,
      quotes: storedMortgageQuotesForCountry(snapshots.mortgages, choice.code)
    }));
    const flag = mortgageDefinitionFlag(columns);
    blocks.push('', flag.title, flag.detail);
    for (const column of columns) {
      blocks.push('', column.name);
      blocks.push(column.quotes.length
        ? column.quotes.map((quote) => mortgagePlainText(quote, snapshots.mortgages)).join('\n\n')
        : missingCompareText(kind, column.name));
    }
  } else if (kind === 'inflation') {
    const columns = selectedChoices.map((choice) => ({
      ...choice,
      quotes: storedInflationQuotesForCountry(snapshots.inflation, choice.code)
    }));
    const flag = inflationDefinitionFlag(columns);
    blocks.push('', flag.title, flag.detail);
    for (const column of columns) {
      blocks.push('', column.name);
      blocks.push(column.quotes.length
        ? column.quotes.map((quote) => inflationPlainText(quote, snapshots.inflation)).join('\n\n')
        : missingCompareText(kind, column.name));
    }
  } else {
    const columns = selectedChoices.map((choice) => ({
      ...choice,
      quotes: storedCostQuotesForCountry(snapshots.costOfLiving, choice.code)
    }));
    const flag = costDefinitionFlag(columns);
    blocks.push('', flag.title, flag.detail);
    for (const column of columns) {
      blocks.push('', column.name);
      blocks.push(column.quotes.length
        ? column.quotes.map((quote) => costPlainText(quote, snapshots.costOfLiving)).join('\n\n')
        : missingCompareText(kind, column.name));
    }
  }

  if (selectedChoices.length < 2) {
    blocks.push('', `Choose at least two ${kind === 'currencies' ? 'currencies' : 'countries'} to compare side by side.`);
  }

  return blocks.join('\n');
}

function copyFiguresPanel(plainText: string) {
  return `<section class="copy-figures" id="copy-figures" data-copy-figures aria-labelledby="copy-figures-title">
<h2 id="copy-figures-title">Copy these figures</h2>
<p class="note">Copy this comparison as plain text. Each figure keeps its source, date, and what it measures. If a figure is missing, the copied text says so instead of inventing one.</p>
<div class="copy-figures-actions">
<button type="button" class="copy-figures-button" data-copy-figures-button>Copy figures</button>
</div>
<p class="copy-figures-status" data-copy-figures-status role="status" aria-live="polite"></p>
<details class="copy-figures-preview">
<summary>See the plain text</summary>
<label class="visually-hidden" for="compare-figures-text">Plain-text figures for this comparison</label>
<textarea id="compare-figures-text" data-copy-figures-text readonly rows="12">${esc(plainText)}</textarea>
</details>
</section>`;
}

const copyFiguresClientScript = `<script>
(()=>{
  const panel=document.querySelector('[data-copy-figures]');
  if(!panel)return;
  const text=panel.querySelector('[data-copy-figures-text]');
  const button=panel.querySelector('[data-copy-figures-button]');
  const status=panel.querySelector('[data-copy-figures-status]');
  const preview=panel.querySelector('.copy-figures-preview');
  const say=message=>{if(status)status.textContent=message};
  if(!button||!text)return;
  button.addEventListener('click',async()=>{
    const value=text.value||text.textContent||'';
    try{
      if(!navigator.clipboard||!navigator.clipboard.writeText)throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(value);
      say('Figures copied as plain text.');
    }catch{
      if(preview)preview.open=true;
      if(typeof text.focus==='function')text.focus();
      if(typeof text.select==='function')text.select();
      say('Could not copy automatically. Select the plain text and copy it.');
    }
  });
})();
</script>`;

function countryColumn(code: string, name: string, body: string, missing: string, kind: 'country' | 'currency' = 'country', countryPageHref: string | null = null) {
  const followName = kind === 'currency' ? (name.includes(' — ') ? name.split(' — ').slice(1).join(' — ') : name) : name;
  const heading = countryPageHref
    ? `<h2 class="place"><a href="${esc(countryPageHref)}">${esc(name)}</a></h2>`
    : `<h2 class="place">${esc(name)}</h2>`;
  const countryPageLink = countryPageHref
    ? `<p class="history-link"><a href="${esc(countryPageHref)}">See rates for ${esc(name)} together</a></p>`
    : '';
  return `<article class="compare-card" data-code="${esc(code)}" data-follow-kind="${kind}" data-name="${esc(followName)}">
    ${heading}
    ${body || `<div class="empty">${esc(missing)}</div>`}
    ${countryPageLink}
    ${followRow(followButton(kind, code, followName))}
  </article>`;
}

function flagBox(flag: DefinitionFlag) {
  return `<aside class="flag${flag.differs ? ' differs' : ''}" id="definition-flag" role="status">
    <h2>${esc(flag.title)}</h2>
    <p>${esc(flag.detail)}</p>
    ${flag.summaries.length ? `<ul>${flag.summaries.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
  </aside>`;
}

const optionList = (choices: CompareChoice[], selected: string, blankLabel: string) =>
  `<option value="">${esc(blankLabel)}</option>${choices.map((choice) => `<option value="${esc(choice.code)}"${choice.code === selected ? ' selected' : ''}>${esc(choice.name)}</option>`).join('')}`;

const css = `
:root{--ink:#1d2433;--muted:#5d6778;--line:#e4ddd2;--paper:#fffaf3;--bg:#f3eee6;--teal:#0f6e6b;--teal-dark:#0b4f4d;--coral:#c45c26;--card:#fffdf9}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font-family:"Avenir Next","Segoe UI",ui-sans-serif,system-ui,sans-serif}
a{color:var(--teal-dark)}button,input,select{font:inherit}
.top{position:sticky;top:0;z-index:8;background:#123c3b;color:#f7f1e8}
.top-inner{max-width:1080px;margin:auto;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px}
.brand{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:800;letter-spacing:-.04em;font-size:22px}
.mark{width:34px;height:34px;border-radius:12px;background:#f0c36a;color:#123c3b;display:grid;place-items:center;font-size:18px}
.top nav{display:flex;gap:14px;flex-wrap:wrap} .top nav a{color:#d7ebe8;text-decoration:none;font-size:14px;font-weight:700}
#webmcp-status{display:none!important}
.wrap{max-width:1080px;margin:auto;padding:18px 16px 72px}
.hero{padding:8px 0 4px} .kicker{margin:0;color:var(--teal);font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
h1{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(28px,6vw,44px);line-height:1.05;letter-spacing:-.04em;margin:8px 0 8px}
.lead,.explain p,.note,.flag p{margin:0;color:var(--muted);font-size:16px;line-height:1.45;max-width:46rem}
.explain,.flag{margin:12px 0 0;padding:14px 16px;background:var(--paper);border:1px solid var(--line);border-radius:18px}
.explain h2,.flag h2{font-family:Georgia,"Iowan Old Style",serif;font-size:20px;margin:0 0 6px}
.flag.differs{border-color:#e2b08a;background:#fff4ea}
.flag.differs h2{color:#7a3414}
.flag ul{margin:10px 0 0;padding-left:18px;color:var(--muted);line-height:1.45}
.chips{display:flex;gap:8px;flex-wrap:wrap;padding:10px 0 4px} .chip{flex:0 0 auto;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:999px;padding:10px 14px;text-decoration:none;font-size:14px;font-weight:750}
.chip[aria-current="page"]{background:var(--teal);border-color:var(--teal);color:#fff}
.compare-form{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) auto;gap:8px;margin:12px 0 8px;padding:8px;background:var(--paper);border:1px solid var(--line);border-radius:18px;box-shadow:0 10px 28px #1d243314}
.compare-form.currencies{grid-template-columns:repeat(3,minmax(0,1fr))}
.compare-form.currencies button{grid-column:1/-1}
.compare-form label{display:flex;flex-direction:column;gap:6px;min-width:0;padding:8px 10px;font-size:13px;font-weight:800;color:var(--teal-dark)}
.compare-form select{border:1px solid var(--line);background:#fff;border-radius:10px;padding:10px 12px;font-size:16px;color:var(--ink);min-width:0;width:100%;min-height:44px}
.compare-form select:focus{outline:0}
.compare-form:focus-within{outline:3px solid #0f6e6b55;outline-offset:2px}
.compare-form button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:0 18px;font-weight:800;min-height:48px;cursor:pointer;align-self:stretch;white-space:nowrap}
.note{font-size:14px;margin:8px 0 0}
.error{margin:10px 0 0;padding:12px 14px;border-radius:14px;background:#f8e6dc;color:#7a3414;font-weight:700;scroll-margin-top:84px}
.compare-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin-top:12px}
.compare-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;min-width:0}
.quote-row{padding-top:12px;margin-top:12px;border-top:1px solid var(--line)} .quote-row:first-of-type{border-top:0;margin-top:8px;padding-top:0}
.rate-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.place{margin:0;font-weight:800;font-size:18px} h2.place{font-size:18px} .product{margin:4px 0 0;color:var(--muted);font-size:14px}
.figure{margin:0;font-size:26px;font-weight:850;letter-spacing:-.04em;white-space:nowrap}
.label{margin:12px 0 0;font-size:13px;font-weight:800;color:var(--teal-dark)}
.measure,.meta{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45} .meta a,.product a,.place a{font-weight:750;color:inherit;text-decoration:none} .product a:hover,.place a:hover{text-decoration:underline}
.history-link{margin:10px 0 0;font-size:14px;font-weight:750}
.terms{margin:8px 0 0} .terms summary{cursor:pointer;font-size:13px;font-weight:750;color:var(--teal-dark)}
.copy-figures{margin:18px 0 0;padding:16px;background:var(--card);border:1px solid var(--line);border-radius:18px;scroll-margin-top:88px}
.copy-figures h2{font-family:Georgia,"Iowan Old Style",serif;font-size:22px;margin:0 0 8px;letter-spacing:-.03em}
.copy-figures .note{margin:0}
.copy-figures-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.copy-figures-button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:10px 14px;font:inherit;font-weight:800;min-height:44px;cursor:pointer}
.copy-figures-status{margin:10px 0 0;color:var(--muted);font-size:14px;min-height:1.2em}
.copy-figures-preview{margin:12px 0 0}
.copy-figures-preview summary{cursor:pointer;font-weight:750;min-height:44px;display:flex;align-items:center}
.copy-figures-preview textarea{display:block;width:100%;margin:10px 0 0;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--paper);color:var(--ink);font:inherit;font-size:14px;line-height:1.45;resize:vertical}
.empty{padding:18px;border:1px dashed #c9c0b2;border-radius:16px;color:var(--muted);background:#fffaf3}
.footer{max-width:1080px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
@media(max-width:900px){.compare-form,.compare-form.currencies{grid-template-columns:1fr 1fr}.compare-form button{grid-column:1/-1;width:100%}}
${favoritesCss}
${freshnessCss}
${consumerA11yCss}
${consumerNavCss}
@media(max-width:640px){.top-inner{padding:10px 14px;align-items:flex-start;flex-direction:column}.wrap{padding-top:10px}h1{font-size:26px}.compare-form,.compare-form.currencies{grid-template-columns:1fr}.figure{font-size:24px}.explain,.flag,.copy-figures{padding:12px}.explain h2,.flag h2,.copy-figures h2{font-size:18px}.compare-grid{grid-template-columns:1fr}.place a,.history-link a{display:inline-flex;align-items:center;min-height:44px}.copy-figures{scroll-margin-top:128px}.copy-figures-button{width:100%}}
`;

function resolveSelection(query: CompareQuery, kind: CompareKind, available: CompareChoice[]) {
  const availableCodes = available.map((choice) => choice.code);
  const requested = requestedCompareCodes(query, kind);
  const usingDefaults = requested.length === 0;
  const rawCodes = usingDefaults ? defaultCodesForKind(kind, availableCodes) : requested.slice(0, COMPARE_SLOTS);
  const errors: string[] = [];
  const codes: string[] = [];
  for (const raw of rawCodes) {
    const parsed = kind === 'currencies' ? parseCurrencyToken(raw) : parseCountryToken(raw);
    if (!parsed.valid) {
      errors.push(parsed.error!);
      continue;
    }
    if (!parsed.code || codes.includes(parsed.code)) continue;
    codes.push(parsed.code);
  }
  if (!usingDefaults && requested.length > COMPARE_SLOTS) {
    errors.push(`Compare up to ${COMPARE_SLOTS} ${kind === 'currencies' ? 'currencies' : 'countries'} at a time.`);
  }
  const unknown = codes.filter((code) => availableCodes.length && !availableCodes.includes(code));
  for (const code of unknown) {
    errors.push(kind === 'currencies'
      ? `No stored official exchange rate includes ${code}. PriceMCP does not invent missing rates.`
      : kind === 'mortgages'
        ? `No stored official mortgage rate is available for ${countryNameFromCode(code)}. PriceMCP does not invent missing rates.`
        : kind === 'inflation'
          ? `No stored official inflation figure is available for ${countryNameFromCode(code)}. PriceMCP does not invent missing rates.`
          : `No stored official cost-of-living figure is available for ${countryNameFromCode(code)}. PriceMCP does not invent missing figures.`);
  }
  return { codes, errors, usingDefaults, slots: [...codes, '', '', '', ''].slice(0, COMPARE_SLOTS) };
}

export function compareSharePath(kind: CompareKind, codes: string[], base?: string): string {
  const params = new URLSearchParams();
  params.set('kind', kind);
  if (kind === 'currencies') params.set('base', String(base || DEFAULT_COMPARE_BASE).trim() || DEFAULT_COMPARE_BASE);
  codes.slice(0, COMPARE_SLOTS).forEach((code, index) => {
    const value = String(code ?? '').trim();
    if (value) params.set(`c${index + 1}`, value);
  });
  return `/compare?${params.toString()}`;
}

const shareCodesFor = (query: CompareQuery, kind: CompareKind, displayed: string[]) => {
  const requested = requestedCompareCodes(query, kind);
  return requested.length ? requested.slice(0, COMPARE_SLOTS) : displayed;
};

export function comparePage(snapshots: CompareSnapshots, query: CompareQuery = {}, context: ConsumerPageContext = {}) {
  const { kind, choices, currencyChoices, selection, selectedChoices, base, errors } = resolveCompareView(snapshots, query);
  const countryPages = countriesWithStoredPages(snapshots);
  const countryPageHref = (code: string) => countryPages.has(code) ? compareCountryPath(code) : null;

  let flagHtml = '';
  let cards = '';
  let resultNote = '';

  if (kind === 'currencies') {
    const columns = selectedChoices.map((choice) => {
      if (choice.code === base) {
        return countryColumn(choice.code, choice.name, `<div class="quote-row"><p class="figure">1</p><p class="measure">${esc(base)} compared with itself does not need an exchange rate.</p></div>`, '', 'currency');
      }
      const results = convertWithLatestStoredRates(snapshots.fx, 1, base, choice.code);
      const body = results.map((result) => currencyQuoteBlock(result, snapshots.fx)).join('');
      return countryColumn(
        choice.code,
        choice.name,
        body,
        `No stored official exchange rate covers ${base} to ${choice.code}. PriceMCP does not invent a cross rate or a missing quote.`,
        'currency'
      );
    });
    cards = columns.join('');
    resultNote = selectedChoices.length
      ? `<p class="note" id="result-status" role="status" aria-live="polite">1 ${esc(base)} next to each selected currency, using the latest stored official rate for that pair. Sources are listed without ranking one above another. Observation dates can differ by source.</p>${followRow(followButton('currency', base, currencyName(base)))}`
      : followRow(followButton('currency', base, currencyName(base)));
    flagHtml = `<aside class="flag" id="definition-flag" role="status"><h2>These are quoted exchange rates, not purchasing power.</h2><p>Each figure is a stored official conversion from ${esc(currencyName(base))} into the selected currency. If a source published the opposite direction, PriceMCP uses the inverse of that stored rate and says so. Missing pairs are not filled in with a made-up cross rate. Check each source and date, because official quotes are not always published on the same day.</p></aside>`;
  } else if (kind === 'mortgages') {
    const columns = selectedChoices.map((choice) => ({
      ...choice,
      quotes: storedMortgageQuotesForCountry(snapshots.mortgages, choice.code)
    }));
    flagHtml = flagBox(mortgageDefinitionFlag(columns));
    cards = columns.map((column) => countryColumn(
      column.code,
      column.name,
      column.quotes.map((quote) => mortgageQuoteBlock(quote, snapshots.mortgages)).join(''),
      `No stored official mortgage rate is available for ${column.name}. PriceMCP does not invent missing rates.`,
      'country',
      countryPageHref(column.code)
    )).join('');
    resultNote = `<p class="note" id="result-status" role="status" aria-live="polite">Published mortgage figures for the selected countries, listed in the order you chose. Open a country to see its mortgage rates, exchange rate, inflation, cost of living, and dollar purchasing power together. No country or source is ranked above another.</p>`;
  } else if (kind === 'inflation') {
    const columns = selectedChoices.map((choice) => ({
      ...choice,
      quotes: storedInflationQuotesForCountry(snapshots.inflation, choice.code)
    }));
    flagHtml = flagBox(inflationDefinitionFlag(columns));
    cards = columns.map((column) => countryColumn(
      column.code,
      column.name,
      column.quotes.map((quote) => inflationQuoteBlock(quote, snapshots.inflation)).join(''),
      `No stored official inflation figure is available for ${column.name}. PriceMCP does not invent missing rates.`,
      'country',
      countryPageHref(column.code)
    )).join('');
    resultNote = `<p class="note" id="result-status" role="status" aria-live="polite">Published inflation figures for the selected countries, each labeled by what it measures and the period it covers. Open a country to see its mortgage rates, exchange rate, inflation, cost of living, and dollar purchasing power together. No country or source is ranked above another.</p>`;
  } else {
    const columns = selectedChoices.map((choice) => ({
      ...choice,
      quotes: storedCostQuotesForCountry(snapshots.costOfLiving, choice.code)
    }));
    flagHtml = flagBox(costDefinitionFlag(columns));
    cards = columns.map((column) => countryColumn(
      column.code,
      column.name,
      column.quotes.map((quote) => costQuoteBlock(quote, snapshots.costOfLiving)).join(''),
      `No stored official cost-of-living figure is available for ${column.name}. PriceMCP does not invent missing figures.`,
      'country',
      countryPageHref(column.code)
    )).join('');
    resultNote = `<p class="note" id="result-status" role="status" aria-live="polite">What one US dollar is worth in purchasing power in each selected country, with the measure and year on every figure. Open a country to see its mortgage rates, exchange rate, inflation, cost of living, and dollar purchasing power together. This is a national comparison, not a precise personal budget.</p>`;
  }

  if (!choices.length) {
    cards = `<div class="empty">No official ${esc(KIND_LABEL[kind].toLowerCase())} snapshot is available right now. PriceMCP does not invent missing rates.</div>`;
  } else if (selectedChoices.length < 2) {
    cards = `${cards}<div class="empty">Choose at least two ${kind === 'currencies' ? 'currencies' : 'countries'} to compare side by side.</div>`;
  }

  const slotLabels = kind === 'currencies'
    ? ['First currency', 'Second currency', 'Third currency', 'Fourth currency']
    : ['First country', 'Second country', 'Third country', 'Fourth country'];
  const blank = kind === 'currencies' ? 'Add a currency' : 'Add a country';
  const slotFields = selection.slots.map((code, index) =>
    `<label>${esc(slotLabels[index]!)}<select name="c${index + 1}" aria-label="${esc(slotLabels[index]!)}">${optionList(choices, code, index < 2 ? `Choose a ${kind === 'currencies' ? 'currency' : 'country'}` : blank)}</select></label>`
  ).join('');
  const baseField = kind === 'currencies'
    ? `<label>Compare against<select name="base" aria-label="Base currency">${currencyChoices.map((choice) => `<option value="${esc(choice.code)}"${choice.code === base ? ' selected' : ''}>${esc(choice.name)}</option>`).join('')}</select></label>`
    : '';

  const kindChips = COMPARE_KINDS.map((item) =>
    `<a class="chip" href="/compare?kind=${item}"${item === kind ? ' aria-current="page"' : ''}>${esc(KIND_LABEL[item])}</a>`
  ).join('');

  const heading = kind === 'currencies'
    ? 'Compare currencies side by side.'
    : kind === 'mortgages'
      ? 'Compare mortgage rates across countries.'
      : kind === 'inflation'
        ? 'Compare inflation across countries.'
        : 'Compare cost of living across countries.';
  const lead = kind === 'currencies'
    ? 'Choose a base currency and up to four others. PriceMCP shows the latest stored official rate for each pair, with the source and date. You can copy the compared figures as plain text.'
    : kind === 'mortgages'
      ? 'Pick up to four countries. Each mortgage figure stays labeled by term, whether it is fixed or variable, and whether it is a national average, survey, posted rate, or quoted average. You can copy the compared figures as plain text.'
      : kind === 'inflation'
        ? 'Pick up to four countries. Each inflation figure stays labeled by what it measures, such as headline CPI year over year, and the period it covers. You can copy the compared figures as plain text.'
        : 'Pick up to four countries. Each figure shows what one US dollar is worth in purchasing power, with the measure and year. You can copy the compared figures as plain text.';
  const explain = kind === 'currencies'
    ? 'PriceMCP puts stored official exchange rates next to each other. It does not invent a missing pair or a cross rate. Currencies stay in the order you chose. This is general information, not personal financial advice.'
    : kind === 'mortgages'
      ? 'PriceMCP puts stored official mortgage figures next to each other. It does not invent a missing rate, and it does not treat unlike mortgage products as if they were the same loan. Open a country name to see that country’s mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power. Each figure keeps its source, date, and what it measures. Countries stay in the order you chose. This is general information, not personal financial advice.'
      : kind === 'inflation'
        ? 'PriceMCP puts stored official inflation figures next to each other. Each number keeps the measure and period it covers. Open a country name to see that country’s mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power. Each figure keeps its source, date, and what it measures. Countries stay in the order you chose. This is general information, not personal financial advice.'
        : 'PriceMCP puts stored official purchasing-power figures next to each other. Each number states the measure and year, and shows what one US dollar is worth there. Open a country name to see that country’s mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power. Each figure keeps its source, date, and what it measures. This is a national comparison, not a precise personal budget, and not personal financial advice.';

  const shareCodes = shareCodesFor(query, kind, selection.codes);
  const shareBase = kind === 'currencies' ? (String(query.base ?? '').trim() || base) : undefined;
  const sharePath = compareSharePath(kind, shareCodes, shareBase);
  const shareNames = selectedChoices.map((choice) => choice.name.includes(' — ') ? choice.name.split(' — ').slice(1).join(' — ') : choice.name);
  const sharePlaces = shareNames.length ? listJoin(shareNames) : (kind === 'currencies' ? 'the selected currencies' : 'the selected countries');
  const shareTitle = kind === 'currencies'
    ? `Compare ${sharePlaces} against ${currencyName(base)} — PriceMCP`
    : kind === 'mortgages'
      ? `Compare mortgage rates for ${sharePlaces} — PriceMCP`
      : kind === 'inflation'
        ? `Compare inflation for ${sharePlaces} — PriceMCP`
        : `Compare cost of living for ${sharePlaces} — PriceMCP`;
  const shareDescription = kind === 'currencies'
    ? `Side-by-side official exchange rates from ${currencyName(base)} into ${sharePlaces}. Every figure keeps its source, date, and terms.`
    : kind === 'mortgages'
      ? `Side-by-side official mortgage rates for ${sharePlaces}. Every figure keeps its source, date, and what it measures.`
      : kind === 'inflation'
        ? `Side-by-side official inflation figures for ${sharePlaces}. Every figure keeps its source, date, and what it measures.`
        : `Side-by-side official cost-of-living figures for ${sharePlaces}, including what one US dollar is worth in purchasing power. Every figure keeps its source, date, measure, and year.`;
  const shareNote = kind === 'currencies'
    ? `Anyone with this link can open this same comparison of ${currencyName(base)} against ${sharePlaces}. Each figure still shows its source, date, and terms.`
    : `Anyone with this link can open this same comparison of ${sharePlaces}. Each figure still shows its source, date, and what it measures.`;
  return `<!doctype html><html lang="en"><head>${consumerHead({ title: shareTitle, description: shareDescription, path: sharePath, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="/">Rates</a><a href="/guide">Labels</a><a href="/#favorites">Favorites</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="/convert">Convert</a><a href="/dollar">Dollar worth</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<section class="hero">
<p class="kicker">Side-by-side official figures</p>
<h1>${esc(heading)}</h1>
<p class="lead">${esc(lead)}</p>
<nav class="chips" aria-label="What to compare">${kindChips}<a class="chip" href="#copy-figures">Copy figures</a></nav>
<form class="compare-form${kind === 'currencies' ? ' currencies' : ''}" action="/compare" method="get">
<input type="hidden" name="kind" value="${esc(kind)}">
${baseField}${slotFields}
<button type="submit">Compare</button>
</form>
${errors.length ? `<p class="error" id="compare-error" role="alert">${esc(errors.join(' '))}</p>` : ''}
${ratesFreshnessBanner([snapshots.fx, snapshots.mortgages, snapshots.inflation, snapshots.costOfLiving])}
<div class="explain">
<h2>How to read this comparison</h2>
<p>${esc(explain)}</p>
</div>
${flagHtml}
${resultNote}
${sharePanel(sharePath, 'Share this comparison', shareNote, context.origin)}
${copyFiguresPanel(compareFiguresPlainText(snapshots, query))}
</section>
<div class="compare-grid" id="results">${cards}</div>
</main>
<footer class="footer">PriceMCP shows official published figures with source, date, and terms. Confirm details with the original source before making a decision. This is general information, not personal financial advice. Back to <a href="/">worldwide rates</a>.</footer>
${favoritesClientScript}
${shareClientScript}
${copyFiguresClientScript}
${scrollToResultsScript}
${webMcpClientScript}
</body></html>`;
}
