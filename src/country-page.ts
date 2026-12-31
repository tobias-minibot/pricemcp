import {
  webMcpClientScript } from './webmcp.js';
import {
  compareSharePath,
  storedCostQuotesForCountry,
  storedInflationQuotesForCountry,
  storedMortgageQuotesForCountry
} from './compare.js';
import { currencyName,
  DEFAULT_CONVERT_AMOUNT,
  DEFAULT_FROM_CURRENCY } from './currency-convert.js';
import { favoritesClientScript,
  favoritesCss,
  followButton,
  followRow } from './favorites.js';
import { ratePath } from './rate-history.js';
import { quoteFreshness } from './rates-freshness.js';
import { freshnessCss,
  quoteFreshnessHtml,
  ratesFreshnessBanner } from './rates-freshness-html.js';
import {
  costOfLivingQuotes,
  exchangeQuotes,
  inflationQuotes,
  mortgageQuotes,
  normalizeCountry,
  type CostOfLivingQuote,
  type ExchangeRateQuote,
  type InflationQuote,
  type MortgageRateQuote,
  type RatesSnapshot
} from './rates.js';
import {
  consumerA11yCss,
  consumerNavCss,
  consumerHead,
  shareClientScript,
  sharePanel,
  skipLink,
  sourceAnchor,
  type ConsumerPageContext,
  consumerDock,
  consumerFooter,
  consumerHeader,
  consumerThemeCss
} from './consumer-chrome.js';
import { countryCurrencyCode } from './rates-search.js';

export interface CountryPageSnapshots {
  fx: RatesSnapshot;
  mortgages: RatesSnapshot;
  inflation: RatesSnapshot;
  costOfLiving: RatesSnapshot;
}

export interface CountryIdentity {
  code: string;
  name: string;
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

const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'date unknown';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const formatPercent = (value: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)}%`;
const formatRate = (value: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(value);
const formatPurchasingPower = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);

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

export function countryPath(code: string): string {
  return `/country/${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function missingPublishedMortgageRateText(countryName: string): string {
  return `No published mortgage rate is stored for ${countryName}. PriceMCP does not invent one, and a central-bank policy rate is not shown as a mortgage rate.`;
}

export function missingStoredInflationFigureText(countryName: string): string {
  return `No stored inflation figure is available for ${countryName}. PriceMCP does not invent one.`;
}

export function missingStoredCostOfLivingFigureText(countryName: string): string {
  return `No stored cost-of-living figure is available for ${countryName}. PriceMCP does not invent one.`;
}

export function missingStoredPurchasingPowerFigureText(countryName: string): string {
  return `No stored purchasing-power figure is available for ${countryName}. PriceMCP does not invent one.`;
}

export function missingStoredExchangeRateText(countryName: string): string {
  return `No stored exchange rate is available for ${countryName}. PriceMCP does not invent one.`;
}

export function storedPurchasingPowerQuotes(quotes: CostOfLivingQuote[]): CostOfLivingQuote[] {
  return quotes.filter((quote) => Number.isFinite(quote.usd_purchasing_power) && quote.usd_purchasing_power > 0);
}

export function countryCurrency(code: string): string | null {
  return countryCurrencyCode(code) || null;
}

export function knownCountries(snapshots: CountryPageSnapshots): CountryIdentity[] {
  const names = new Map<string, string>();
  const remember = (code: string, name: string) => {
    if (!code) return;
    if (!names.has(code) || (name && names.get(code) === code)) names.set(code, name || countryNameFromCode(code));
  };
  for (const quote of mortgageQuotes(snapshots.mortgages)) remember(quote.country, quote.country_name);
  for (const quote of inflationQuotes(snapshots.inflation)) remember(quote.country, quote.country_name);
  for (const quote of costOfLivingQuotes(snapshots.costOfLiving)) remember(quote.country, quote.country_name);
  return [...names.entries()]
    .map(([code, name]) => ({ code, name: name || countryNameFromCode(code) }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
}

export function resolveCountry(snapshots: CountryPageSnapshots, raw: string): CountryIdentity | null {
  const text = decodeURIComponent(String(raw || '')).trim();
  if (!text) return null;
  const catalog = knownCountries(snapshots);
  try {
    const code = normalizeCountry(text);
    if (code) {
      const known = catalog.find((country) => country.code === code);
      if (known) return known;
    }
  } catch {
    // Fall through to a country-name lookup.
  }
  const needle = normalize(text);
  const matches = catalog.filter((country) => normalize(country.name) === needle || normalize(country.code) === needle);
  return matches.length === 1 ? matches[0]! : null;
}

const latestFxQuotes = (quotes: ExchangeRateQuote[]) => {
  const latest = new Map<string, ExchangeRateQuote>();
  for (const quote of quotes) {
    const id = `${quote.source}:${quote.base}:${quote.quote}`;
    const current = latest.get(id);
    if (!current || quote.observed_at > current.observed_at || (quote.observed_at === current.observed_at && quote.collected_at > current.collected_at)) {
      latest.set(id, quote);
    }
  }
  return [...latest.values()].sort((a, b) => a.source.localeCompare(b.source) || a.base.localeCompare(b.base) || a.quote.localeCompare(b.quote));
};

export function usdExchangeQuotesForCurrency(snapshot: RatesSnapshot, currency: string): ExchangeRateQuote[] {
  if (!currency || currency === 'USD') return [];
  return latestFxQuotes(
    exchangeQuotes(snapshot).filter((quote) =>
      (quote.base === 'USD' && quote.quote === currency) || (quote.base === currency && quote.quote === 'USD')
    )
  );
}

const sourceLine = (name: string, url: string, observedAt: string, extra = '') => {
  const safe = safeSourceUrl(url);
  return `<p class="meta">${sourceAnchor(name, safe)} · ${esc(formatDate(observedAt))}${extra ? ` · ${esc(extra)}` : ''}</p>`;
};

const missingFigure = (label: string, countryName: string) =>
  `<div class="empty">No stored official ${esc(label)} is available for ${esc(countryName)}. PriceMCP does not invent a missing figure.</div>`;

const missingMortgageFigure = (countryName: string) =>
  `<div class="empty">${esc(missingPublishedMortgageRateText(countryName))} No stored official mortgage rate is available for ${esc(countryName)}. PriceMCP does not invent a missing figure.</div>`;

const missingInflationFigure = (countryName: string) =>
  `<div class="empty">${esc(missingStoredInflationFigureText(countryName))}</div>`;

const missingCostOfLivingFigure = (countryName: string) =>
  `<div class="empty">${esc(missingStoredCostOfLivingFigureText(countryName))}</div>`;

const missingPurchasingPowerFigure = (countryName: string) =>
  `<div class="empty">${esc(missingStoredPurchasingPowerFigureText(countryName))}</div>`;

function mortgageQuote(quote: MortgageRateQuote, snapshot: RatesSnapshot) {
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.product)}</a></p></div><p class="figure">${esc(formatPercent(quote.rate))}</p></div>
    <p class="label">${esc(RATE_TYPE_LABEL[quote.rate_type] || quote.rate_type)} · ${esc(FIGURE_KIND_LABEL[quote.figure_kind] || quote.figure_kind.replace(/_/g, ' '))} · ${esc(quote.loan_type)}</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at)}
    <p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this rate has changed</a></p>
  </div>`;
}

function fxQuote(quote: ExchangeRateQuote, snapshot: RatesSnapshot) {
  const unit = quote.published_unit && quote.published_unit !== 1 ? `${quote.published_unit} ` : '1 ';
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.base)} → ${esc(quote.quote)}</a></p><p class="label-plain">${esc(currencyName(quote.base))} to ${esc(currencyName(quote.quote))}</p></div><p class="figure">${esc(formatRate(quote.rate))}</p></div>
    <p class="label">${esc(unit)}${esc(quote.base)} = ${esc(formatRate(quote.rate))} ${esc(quote.quote)}</p>
    <p class="measure">Official published exchange rate against the US dollar. This is a quoted conversion, not a bank’s customer price.</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at)}
    <p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this rate has changed</a></p>
  </div>`;
}

function inflationQuote(quote: InflationQuote, snapshot: RatesSnapshot) {
  const value = quote.unit === 'percent' ? formatPercent(quote.value) : formatRate(quote.value);
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.index)} · ${esc(quote.period)}</a></p></div><p class="figure">${esc(value)}</p></div>
    <p class="label">What this measures</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at, `published ${formatDate(quote.published_at)}`)}
    <p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this rate has changed</a></p>
  </div>`;
}

function costQuote(quote: CostOfLivingQuote, snapshot: RatesSnapshot) {
  const budgetNote = quote.measure.includes('not a precise personal budget') ? '' : ' This is a national comparison, not a precise personal budget.';
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">Purchasing-power price level · ${esc(quote.period)}</a></p></div><p class="figure">${esc(new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(quote.price_level_index))}</p></div>
    <p class="label">Cost of living · year ${esc(quote.period)}</p>
    <p class="measure">${esc(quote.measure)}${esc(budgetNote)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at, `year ${quote.period}`)}
    <p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this figure has changed</a></p>
  </div>`;
}

function dollarWorthQuote(quote: CostOfLivingQuote, snapshot: RatesSnapshot) {
  const budgetNote = quote.measure.includes('not a precise personal budget') ? '' : ' This is a national comparison, not a precise personal budget.';
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">What 1 US dollar is worth here · ${esc(quote.period)}</a></p></div><p class="figure">${esc(formatPurchasingPower(quote.usd_purchasing_power))}</p></div>
    <p class="label">Purchasing power compared with the United States</p>
    <p class="measure">${esc(quote.measure)}${esc(budgetNote)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at, `year ${quote.period}`)}
    <p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this figure has changed</a></p>
  </div>`;
}

function section(id: string, title: string, lead: string, body: string) {
  return `<section class="rates-section" id="${id}" aria-labelledby="${id}-title"><div class="section-head"><h2 id="${id}-title">${title}</h2><p>${lead}</p></div><div class="rate-card">${body}</div></section>`;
}

export function countryComparePath(kind: 'mortgages' | 'inflation' | 'cost', code: string): string {
  return compareSharePath(kind, [code.trim().toUpperCase()]);
}

export function countryCurrencyComparePath(currency: string): string {
  return compareSharePath('currencies', [currency.trim().toUpperCase()], 'USD');
}

export function countryConvertPath(currency: string): string {
  const code = currency.trim().toUpperCase();
  return `/convert?amount=${DEFAULT_CONVERT_AMOUNT}&from=${DEFAULT_FROM_CURRENCY}&to=${encodeURIComponent(code)}`;
}

const countryUses = (country: CountryIdentity) =>
  country.name === 'United States' ? 'The United States uses' : `${country.name} uses`;

function localCurrencyPanel(country: CountryIdentity, currency: string | null, fx: ExchangeRateQuote[]) {
  if (!currency) {
    return `<section class="currency-identity" id="local-currency" aria-labelledby="local-currency-title">
<h2 id="local-currency-title">Local currency</h2>
<p class="note">PriceMCP does not have a stored local currency for ${esc(country.name)}, and it does not invent one.</p>
</section>`;
  }

  const name = currencyName(currency);
  const identity = `<p class="currency-name">${esc(countryUses(country))} the <strong>${esc(name)}</strong> (${esc(currency)}).</p>`;

  if (currency === 'USD') {
    return `<section class="currency-identity" id="local-currency" aria-labelledby="local-currency-title">
<h2 id="local-currency-title">Local currency</h2>
${identity}
<p class="note">${country.name === 'United States' ? 'The United States' : esc(country.name)} uses the US dollar, so there is no stored official exchange-rate quote against the US dollar. PriceMCP does not invent one.</p>
</section>`;
  }

  if (!fx.length) {
    return `<section class="currency-identity" id="local-currency" aria-labelledby="local-currency-title">
<h2 id="local-currency-title">Local currency</h2>
${identity}
<div class="empty">No stored official exchange-rate quote against the US dollar is available for the ${esc(name)} (${esc(currency)}). PriceMCP does not invent a missing rate.</div>
</section>`;
  }

  const links = fx.map((quote) => {
    const label = `${currencyName(quote.base)} to ${currencyName(quote.quote)} · ${quote.source_name}`;
    return `<li><a href="${esc(ratePath(quote))}">${esc(label)}</a></li>`;
  }).join('');

  return `<section class="currency-identity" id="local-currency" aria-labelledby="local-currency-title">
<h2 id="local-currency-title">Local currency</h2>
${identity}
<p class="note">Open a stored official exchange rate for the ${esc(name)} against the US dollar. Each quote keeps its source and date. Sources are listed without ranking one above another. This is a quoted conversion, not a bank’s customer price.</p>
<ul class="currency-rate-links">${links}</ul>
</section>`;
}

const textLine = (...parts: Array<string | null | undefined>) => parts.filter((part) => String(part || '').trim()).join('\n');

const sourceText = (name: string, url: string, observedAt: string, extra = '') =>
  textLine(`Source: ${name}`, safeSourceUrl(url) ? `Source URL: ${safeSourceUrl(url)}` : null, `Date: ${formatDate(observedAt)}`, extra || null);

const freshnessText = (snapshot: RatesSnapshot, quote: MortgageRateQuote | ExchangeRateQuote | InflationQuote | CostOfLivingQuote) =>
  quoteFreshness(snapshot, quote).notice;

function mortgagePlainText(quote: MortgageRateQuote, snapshot: RatesSnapshot) {
  return textLine(
    quote.product,
    `Rate: ${formatPercent(quote.rate)}`,
    `What this is: ${RATE_TYPE_LABEL[quote.rate_type] || quote.rate_type} · ${FIGURE_KIND_LABEL[quote.figure_kind] || quote.figure_kind.replace(/_/g, ' ')} · ${quote.loan_type}`,
    `What this measures: ${quote.measure}`,
    'This is a published housing-loan figure, not a central-bank policy rate and not a personal mortgage offer.',
    sourceText(quote.source_name, quote.source_url, quote.observed_at),
    quote.attribution ? `Attribution: ${quote.attribution}` : null,
    quote.terms ? `Terms: ${quote.terms}` : null,
    freshnessText(snapshot, quote)
  );
}

function fxPlainText(quote: ExchangeRateQuote, snapshot: RatesSnapshot) {
  const unit = quote.published_unit && quote.published_unit !== 1 ? `${quote.published_unit} ` : '1 ';
  return textLine(
    `${quote.base} → ${quote.quote}`,
    `${currencyName(quote.base)} to ${currencyName(quote.quote)}`,
    `Rate: ${formatRate(quote.rate)}`,
    `${unit}${quote.base} = ${formatRate(quote.rate)} ${quote.quote}`,
    'What this measures: Official published exchange rate against the US dollar. This is a quoted conversion, not a bank’s customer price.',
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
    `Purchasing-power price level · ${quote.period}`,
    `Price level: ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(quote.price_level_index)}`,
    `Cost of living · year ${quote.period}`,
    `What this measures: ${quote.measure}${budgetNote}`,
    'This is a national comparison, not a precise personal budget.',
    sourceText(quote.source_name, quote.source_url, quote.observed_at, `Year: ${quote.period}`),
    quote.attribution ? `Attribution: ${quote.attribution}` : null,
    quote.terms ? `Terms: ${quote.terms}` : null,
    freshnessText(snapshot, quote)
  );
}

function dollarWorthPlainText(quote: CostOfLivingQuote, snapshot: RatesSnapshot) {
  const budgetNote = quote.measure.includes('not a precise personal budget') ? '' : ' This is a national comparison, not a precise personal budget.';
  return textLine(
    `What 1 US dollar is worth here · ${quote.period}`,
    `Purchasing power: ${formatPurchasingPower(quote.usd_purchasing_power)}`,
    'Purchasing power compared with the United States',
    `What this measures: ${quote.measure}${budgetNote}`,
    'This is not a currency conversion and not a precise personal budget.',
    sourceText(quote.source_name, quote.source_url, quote.observed_at, `Year: ${quote.period}`),
    quote.attribution ? `Attribution: ${quote.attribution}` : null,
    quote.terms ? `Terms: ${quote.terms}` : null,
    freshnessText(snapshot, quote)
  );
}

function missingPlainText(label: string, countryName: string) {
  return `No stored official ${label} is available for ${countryName}. PriceMCP does not invent a missing figure.`;
}

function missingMortgagePlainText(countryName: string) {
  return `${missingPublishedMortgageRateText(countryName)} No stored official mortgage rate is available for ${countryName}. PriceMCP does not invent a missing figure.`;
}

function missingInflationPlainText(countryName: string) {
  return missingStoredInflationFigureText(countryName);
}

function missingCostOfLivingPlainText(countryName: string) {
  return missingStoredCostOfLivingFigureText(countryName);
}

function missingPurchasingPowerPlainText(countryName: string) {
  return missingStoredPurchasingPowerFigureText(countryName);
}

function localCurrencyPlainText(country: CountryIdentity, currency: string | null, fx: ExchangeRateQuote[]) {
  if (!currency) {
    return `PriceMCP does not have a stored local currency for ${country.name}, and it does not invent one.`;
  }
  const name = currencyName(currency);
  const identity = `${countryUses(country)} the ${name} (${currency}).`;
  if (currency === 'USD') {
    return textLine(
      identity,
      `${country.name === 'United States' ? 'The United States' : country.name} uses the US dollar, so there is no stored official exchange-rate quote against the US dollar. PriceMCP does not invent one.`
    );
  }
  if (!fx.length) {
    return textLine(
      identity,
      `No stored official exchange-rate quote against the US dollar is available for the ${name} (${currency}). PriceMCP does not invent a missing rate.`
    );
  }
  return textLine(
    identity,
    `Stored official exchange rates for the ${name} against the US dollar are listed below. Each quote keeps its source and date. Sources are listed without ranking one above another.`
  );
}

export function countryFiguresPlainText(snapshots: CountryPageSnapshots, raw: string): string | null {
  const country = resolveCountry(snapshots, raw);
  if (!country) return null;

  const mortgages = storedMortgageQuotesForCountry(snapshots.mortgages, country.code);
  const inflation = storedInflationQuotesForCountry(snapshots.inflation, country.code);
  const cost = storedCostQuotesForCountry(snapshots.costOfLiving, country.code);
  const purchasingPower = storedPurchasingPowerQuotes(cost);
  const currency = countryCurrency(country.code);
  const fx = currency ? usdExchangeQuotesForCurrency(snapshots.fx, currency) : [];

  const mortgageBlock = mortgages.length
    ? mortgages.map((quote) => mortgagePlainText(quote, snapshots.mortgages)).join('\n\n')
    : missingMortgagePlainText(country.name);
  const inflationBlock = inflation.length
    ? inflation.map((quote) => inflationPlainText(quote, snapshots.inflation)).join('\n\n')
    : missingInflationPlainText(country.name);
  const costBlock = cost.length
    ? cost.map((quote) => costPlainText(quote, snapshots.costOfLiving)).join('\n\n')
    : missingCostOfLivingPlainText(country.name);
  const dollarBlock = purchasingPower.length
    ? purchasingPower.map((quote) => dollarWorthPlainText(quote, snapshots.costOfLiving)).join('\n\n')
    : missingPurchasingPowerPlainText(country.name);

  let fxBlock: string;
  if (!currency) {
    fxBlock = missingPlainText('exchange rate against the US dollar', country.name);
  } else if (currency === 'USD') {
    fxBlock = `${country.name === 'United States' ? 'The United States' : country.name} uses the US dollar, so there is no stored official exchange-rate quote against the US dollar. PriceMCP does not invent one.`;
  } else if (fx.length) {
    fxBlock = fx.map((quote) => fxPlainText(quote, snapshots.fx)).join('\n\n');
  } else {
    fxBlock = `No stored official exchange-rate quote against the US dollar is available for ${country.name} (${currency}). PriceMCP does not invent a missing rate or a cross rate.`;
  }

  return [
    `${country.name} — official published figures`,
    'PriceMCP',
    'This is general information, not personal financial advice.',
    'Cost of living is a national comparison, not a precise personal budget.',
    '',
    'Local currency',
    localCurrencyPlainText(country, currency, fx),
    '',
    'Mortgage rates',
    'These are published housing-loan figures, labeled by term, whether they are fixed or variable, and whether they are a national average, survey, or posted rate. They are not central-bank policy rates and not a personal mortgage offer.',
    mortgageBlock,
    '',
    'Exchange rate against the US dollar',
    fxBlock,
    '',
    'Inflation',
    inflation.length
      ? 'Each figure is labeled by what it measures, such as headline CPI year over year or an annual average, and the period it covers. Each stored figure keeps its source and date.'
      : 'If no stored inflation figure is available, PriceMCP says so instead of inventing one.',
    inflationBlock,
    '',
    'Cost of living',
    cost.length
      ? 'Each figure states the purchasing-power measure and year, such as a purchasing-power parity price level. It is a national comparison, not a precise personal budget. Each stored figure keeps its source.'
      : 'If no stored cost-of-living figure is available, PriceMCP says so instead of inventing one.',
    costBlock,
    '',
    'What one US dollar is worth here',
    purchasingPower.length
      ? 'This uses the same official purchasing-power figures as cost of living. It shows what one US dollar is worth in this country compared with the United States. Each figure states the measure and year, keeps its source, and is not a precise personal budget.'
      : 'If no stored purchasing-power figure is available, PriceMCP says so instead of inventing one.',
    dollarBlock
  ].join('\n');
}

function copyFiguresPanel(plainText: string) {
  return `<section class="copy-figures" id="copy-figures" data-copy-figures aria-labelledby="copy-figures-title">
<h2 id="copy-figures-title">Copy these figures</h2>
<p class="note">Copy this country’s published figures as plain text. Each figure keeps its source, date, and what it measures. If a figure is missing, the copied text says so instead of inventing one.</p>
<div class="copy-figures-actions">
<button type="button" class="copy-figures-button" data-copy-figures-button>Copy figures</button>
</div>
<p class="copy-figures-status" data-copy-figures-status role="status" aria-live="polite"></p>
<details class="copy-figures-preview">
<summary>See the plain text</summary>
<label class="visually-hidden" for="country-figures-text">Plain-text figures for this country</label>
<textarea id="country-figures-text" data-copy-figures-text readonly rows="12">${esc(plainText)}</textarea>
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

function countryFollowPanel(country: CountryIdentity) {
  return `<section class="follow-country" id="follow-country" aria-labelledby="follow-country-title">
<h2 id="follow-country-title">Follow this country</h2>
<p class="note">Follow ${esc(country.name)} to see it first when you come back. You can unfollow it here without clearing the other countries and currencies you follow. Favorites stay in this browser. No account is needed. Each figure on this page still shows its source, date, and what it measures.</p>
${followRow(followButton('country', country.code, country.name, 'unfollow'))}
<p class="follow-status" id="follow-status" role="status" aria-live="polite">Favorites stay in this browser. No account is needed. Follow this country to see it first when you come back. Each figure on this page still shows its source, date, and what it measures.</p>
<p class="history-link"><a href="/#favorites">See the countries and currencies you follow</a></p>
</section>`;
}

function compareStartPanel(country: CountryIdentity, currency: string | null) {
  const place = country.name === 'United States' ? 'the United States' : country.name;
  const currencyChip = currency && currency !== 'USD'
    ? `<a class="chip" href="${esc(countryCurrencyComparePath(currency))}">Compare ${esc(currencyName(currency))} against the US dollar</a>`
    : '';
  return `<section class="compare-start" id="compare-start" aria-labelledby="compare-start-title">
<h2 id="compare-start-title">Compare ${esc(place)} with other countries</h2>
<p class="note">Start a side-by-side comparison with ${esc(place)} already included. Choose the other countries on the next page. Each figure keeps its source, date, and what it measures. If a stored figure is missing, PriceMCP says so instead of inventing one.</p>
<nav class="chips" aria-label="Start a comparison with ${esc(country.name)}">
<a class="chip" href="${esc(countryComparePath('mortgages', country.code))}">Compare mortgage rates</a>
<a class="chip" href="${esc(countryComparePath('inflation', country.code))}">Compare inflation</a>
<a class="chip" href="${esc(countryComparePath('cost', country.code))}">Compare cost of living</a>
${currencyChip}
</nav>
</section>`;
}

function convertStartPanel(country: CountryIdentity, currency: string | null, fx: ExchangeRateQuote[]) {
  if (!currency) {
    return `<section class="convert-start" id="convert-start" aria-labelledby="convert-start-title">
<h2 id="convert-start-title">Convert money</h2>
<p class="note">PriceMCP does not have a stored local currency for ${esc(country.name)}, and it does not invent one. You can still open the currency converter and choose currencies yourself. If no stored quote covers a pair, PriceMCP says so instead of inventing a rate.</p>
<nav class="chips" aria-label="Open the currency converter">
<a class="chip" href="/convert">Open the currency converter</a>
</nav>
</section>`;
  }

  const name = currencyName(currency);
  const href = countryConvertPath(currency);
  const place = country.name === 'United States' ? 'the United States' : country.name;

  if (currency === 'USD') {
    return `<section class="convert-start" id="convert-start" aria-labelledby="convert-start-title">
<h2 id="convert-start-title">Convert money with the US dollar</h2>
<p class="note">Open the currency converter with the US dollar already selected, because ${esc(place)} uses the US dollar. No exchange rate is needed when both sides use the same currency. PriceMCP does not invent a USD to USD rate. This is a quoted conversion, not purchasing power and not financial advice.</p>
<nav class="chips" aria-label="Open the currency converter with the US dollar selected">
<a class="chip" href="${esc(href)}">Convert with the US dollar selected</a>
</nav>
</section>`;
  }

  const quoteNote = fx.length
    ? `The converter uses a stored official quote for US dollars and the ${esc(name)}, and it shows that quote’s source and date. If more than one official source covers the pair, every conversion is listed without ranking one above another.`
    : `No stored official exchange-rate quote covers US dollars and the ${esc(name)}. If you open the converter, PriceMCP says so instead of inventing a rate.`;

  return `<section class="convert-start" id="convert-start" aria-labelledby="convert-start-title">
<h2 id="convert-start-title">Convert money with the ${esc(name)}</h2>
<p class="note">Open the currency converter with the ${esc(name)} (${esc(currency)}) already selected. ${quoteNote} This is a quoted conversion, not a bank’s customer price, not purchasing power, and not financial advice.</p>
<nav class="chips" aria-label="Open the currency converter with the ${esc(name)} selected">
<a class="chip" href="${esc(href)}">Convert US dollars to ${esc(name)}</a>
</nav>
</section>`;
}

const css = `
:root{--ink:#1d2433;--muted:#5d6778;--line:#e4ddd2;--paper:#fffaf3;--bg:#f3eee6;--teal:#0f6e6b;--teal-dark:#0b4f4d;--coral:#c45c26;--card:#fffdf9}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font-family:"Avenir Next","Segoe UI",ui-sans-serif,system-ui,sans-serif}
a{color:var(--teal-dark)}button,input{font:inherit}
.top{position:sticky;top:0;z-index:8;background:#123c3b;color:#f7f1e8}
.top-inner{max-width:1080px;margin:auto;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px}
.brand{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:800;letter-spacing:-.04em;font-size:22px}
.mark{width:34px;height:34px;border-radius:12px;background:#f0c36a;color:#123c3b;display:grid;place-items:center;font-size:18px}
.top nav{display:flex;gap:14px;flex-wrap:wrap} .top nav a{color:#d7ebe8;text-decoration:none;font-size:14px;font-weight:700}
#webmcp-status{display:none!important}
.wrap{max-width:800px;margin:auto;padding:22px 16px 72px}
.kicker{margin:0;color:var(--teal);font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
.spot{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:16px 0 8px}
.spot-card{padding:16px;background:linear-gradient(180deg,#fff,#f7f6ff)}
.spot-value{margin:8px 0 0;font-size:clamp(32px,6vw,48px)}
.glance-kicker{margin:0;color:var(--teal);font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
h1{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(30px,7vw,46px);line-height:1.05;letter-spacing:-.04em;margin:10px 0 12px}
.lead,.note{margin:0;color:var(--muted);font-size:16px;line-height:1.5;max-width:42rem}
.chips{display:flex;gap:8px;flex-wrap:wrap;padding:12px 0 4px} .chip{flex:0 0 auto;display:inline-flex;align-items:center;min-height:44px;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:999px;padding:10px 14px;text-decoration:none;font-size:14px;font-weight:750}
.rates-section{margin-top:28px;scroll-margin-top:88px} .section-head h2{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(24px,5vw,32px);margin:0 0 8px;letter-spacing:-.03em}
.section-head p{margin:0 0 12px;color:var(--muted);line-height:1.5}
.rate-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.quote-row{padding-top:12px;margin-top:12px;border-top:1px solid var(--line)} .quote-row:first-of-type{border-top:0;margin-top:0;padding-top:0}
.rate-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.product{margin:0;color:var(--ink);font-size:16px;font-weight:800} .label-plain{margin:4px 0 0;color:var(--muted);font-size:14px}
.figure{margin:0;font-size:28px;font-weight:850;letter-spacing:-.04em;white-space:nowrap}
.label{margin:12px 0 0;font-size:13px;font-weight:800;color:var(--teal-dark);text-transform:capitalize}
.measure,.meta,.terms{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45} .meta a,.product a{font-weight:750;color:inherit;text-decoration:none} .product a:hover{text-decoration:underline}
.history-link{margin:10px 0 0;font-size:14px;font-weight:750}
.currency-identity,.compare-start,.convert-start,.copy-figures,.follow-country{margin:18px 0 0;padding:16px;background:var(--card);border:1px solid var(--line);border-radius:18px;scroll-margin-top:88px}
.currency-identity h2,.compare-start h2,.convert-start h2,.copy-figures h2,.follow-country h2{font-family:Georgia,"Iowan Old Style",serif;font-size:22px;margin:0 0 8px;letter-spacing:-.03em}
.follow-country .note{margin:0}
.copy-figures .note{margin:0}
.copy-figures-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.copy-figures-button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:10px 14px;font:inherit;font-weight:800;min-height:44px;cursor:pointer}
.copy-figures-status{margin:10px 0 0;color:var(--muted);font-size:14px;min-height:1.2em}
.copy-figures-preview{margin:12px 0 0}
.copy-figures-preview summary{cursor:pointer;font-weight:750;min-height:44px;display:flex;align-items:center}
.copy-figures-preview textarea{display:block;width:100%;margin:10px 0 0;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--paper);color:var(--ink);font:inherit;font-size:14px;line-height:1.45;resize:vertical}
.currency-name{margin:0;font-size:18px;line-height:1.45}
.currency-name strong{font-weight:800}
.currency-identity .note{margin:10px 0 0}
.currency-rate-links{margin:12px 0 0;padding:0 0 0 1.15rem}
.currency-rate-links li{margin:8px 0 0}
.currency-rate-links a{display:inline-flex;align-items:center;min-height:44px;font-weight:750}
.compare-start .note,.convert-start .note{margin:0}
.compare-start .chips,.convert-start .chips{padding:12px 0 0}
.empty{padding:18px;border:1px dashed #c9c0b2;border-radius:16px;color:var(--muted);background:#fffaf3}
.back{display:inline-block;margin-top:22px;margin-right:16px;font-weight:750}
.footer{max-width:800px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
${favoritesCss}
${freshnessCss}
${consumerA11yCss}
${consumerNavCss}
@media(max-width:640px){.top-inner{align-items:flex-start;flex-direction:column;padding:10px 14px;gap:8px}.figure{font-size:24px}.rates-section,.currency-identity,.compare-start,.convert-start,.copy-figures,.follow-country{scroll-margin-top:108px}.currency-identity,.compare-start,.convert-start,.copy-figures,.follow-country{padding:12px}.currency-identity h2,.compare-start h2,.convert-start h2,.copy-figures h2,.follow-country h2{font-size:20px}.currency-name{font-size:16px}.copy-figures-button,.follow-country .follow{width:100%}}
`;

function shell(title: string, description: string, path: string, body: string, context: ConsumerPageContext = {}, compareHref = '/compare', convertHref = '/convert'): string {
  return `<!doctype html><html lang="en"><head>${consumerHead({ title, description, path: context.path || path, origin: context.origin })}<style>${css}${consumerThemeCss}</style></head><body>
${skipLink()}
${consumerHeader('countries', { compareHref, convertHref })}
${body}
${consumerFooter()}
${favoritesClientScript}
${shareClientScript}
${copyFiguresClientScript}
${webMcpClientScript}
${consumerDock('countries')}
</body></html>`;
}

export function missingCountryPage(raw: string, context: ConsumerPageContext = {}): string {
  const label = String(raw || '').trim() || 'that country';
  return shell(
    'Country not found — PriceMCP',
    'That country is not in the current official snapshots. PriceMCP does not invent a missing rate.',
    context.path || '/country',
    `<main class="wrap" id="content" tabindex="-1"><p class="kicker">Official rates</p><h1>That country is not in the current snapshots.</h1><p class="note">PriceMCP does not have stored official figures for “${esc(label)}”, and it does not invent a missing rate. Search the worldwide rates list for a published figure.</p><a class="back" href="/">Back to worldwide rates</a></main>`,
    context
  );
}

export function countryPage(snapshots: CountryPageSnapshots, raw: string, context: ConsumerPageContext = {}): string | null {
  const country = resolveCountry(snapshots, raw);
  if (!country) return null;

  const mortgages = storedMortgageQuotesForCountry(snapshots.mortgages, country.code);
  const inflation = storedInflationQuotesForCountry(snapshots.inflation, country.code);
  const cost = storedCostQuotesForCountry(snapshots.costOfLiving, country.code);
  const purchasingPower = storedPurchasingPowerQuotes(cost);
  const currency = countryCurrency(country.code);
  const fx = currency ? usdExchangeQuotesForCurrency(snapshots.fx, currency) : [];
  const path = countryPath(country.code);
  const sharePath = context.path && context.path.startsWith('/country/') ? path : (context.path || path);
  const compareHref = mortgages.length
    ? countryComparePath('mortgages', country.code)
    : inflation.length
      ? countryComparePath('inflation', country.code)
      : cost.length
        ? countryComparePath('cost', country.code)
        : countryComparePath('mortgages', country.code);
  const convertHref = currency ? countryConvertPath(currency) : '/convert';

  const mortgageBody = mortgages.length
    ? mortgages.map((quote) => mortgageQuote(quote, snapshots.mortgages)).join('')
    : missingMortgageFigure(country.name);
  const inflationLead = inflation.length
    ? 'Each figure is labeled by what it measures, such as headline CPI year over year or an annual average, and the period it covers. Each stored figure keeps its source and date.'
    : 'If no stored inflation figure is available, PriceMCP says so instead of inventing one.';
  const inflationBody = inflation.length
    ? inflation.map((quote) => inflationQuote(quote, snapshots.inflation)).join('')
    : missingInflationFigure(country.name);
  const costLead = cost.length
    ? 'Each figure states the purchasing-power measure and year, such as a purchasing-power parity price level. It is a national comparison, not a precise personal budget. Each stored figure keeps its source.'
    : 'If no stored cost-of-living figure is available, PriceMCP says so instead of inventing one.';
  const costBody = cost.length
    ? cost.map((quote) => costQuote(quote, snapshots.costOfLiving)).join('')
    : missingCostOfLivingFigure(country.name);
  const dollarLead = purchasingPower.length
    ? 'This uses the same official purchasing-power figures as cost of living. It shows what one US dollar is worth in this country compared with the United States. Each figure states the measure and year, keeps its source, and is not a precise personal budget.'
    : 'If no stored purchasing-power figure is available, PriceMCP says so instead of inventing one.';
  const dollarBody = purchasingPower.length
    ? purchasingPower.map((quote) => dollarWorthQuote(quote, snapshots.costOfLiving)).join('')
    : missingPurchasingPowerFigure(country.name);

  let fxLead = 'Published official exchange rates against the US dollar. If more than one source covers the pair, every stored quote is listed without ranking one above another.';
  let fxBody: string;
  if (!currency) {
    fxLead = 'PriceMCP looks up a stored official quote for the local currency against the US dollar.';
    fxBody = missingFigure('exchange rate against the US dollar', country.name);
  } else if (currency === 'USD') {
    fxLead = 'This country uses the US dollar, so PriceMCP does not look up a USD to USD conversion.';
    fxBody = `<div class="empty">${country.name === 'United States' ? 'The United States' : esc(country.name)} uses the US dollar, so there is no stored official exchange-rate quote against the US dollar. PriceMCP does not invent one.</div>`;
  } else if (fx.length) {
    fxBody = fx.map((quote) => fxQuote(quote, snapshots.fx)).join('');
  } else {
    fxLead = `The local currency is the ${currencyName(currency)} (${currency}). PriceMCP lists only stored official quotes against the US dollar.`;
    fxBody = `<div class="empty">No stored official exchange-rate quote against the US dollar is available for ${esc(country.name)} (${esc(currency)}). PriceMCP does not invent a missing rate or a cross rate.</div>`;
  }

  const title = `${country.name} rates — PriceMCP`;
  const place = country.name === 'United States' ? 'the United States' : country.name;
  const description = `Local currency, official mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth in purchasing power in ${place}. Follow or unfollow this country in this browser, with no account. Every figure keeps its source, date, and what it measures.`;
  const figuresText = countryFiguresPlainText(snapshots, country.code) || '';

  return shell(title, description, path, `<main class="wrap" id="content" tabindex="-1">
<p class="kicker">Country rates</p>
<h1>${esc(country.name)}</h1>
<p class="lead">Mortgage rates, the US dollar rate, inflation, cost of living, and what $100 is worth here in purchasing power. Each figure keeps its source, date, and label. Missing figures are stated, not invented.</p>
${purchasingPower.length ? `<section class="spot" aria-label="What $100 is worth here">${purchasingPower.map((quote) => `<article class="spot-card"><p class="glance-kicker">$100 purchasing power</p><p class="spot-value">${esc(formatPurchasingPower(100 * quote.usd_purchasing_power))}</p><p class="caption">${esc(/household|private consumption|actual individual consumption/i.test(quote.measure) ? 'Household consumption price level' : /GDP/i.test(quote.measure) ? 'GDP price level' : quote.measure.split('. One US dollar is worth')[0] || quote.measure)} · year ${esc(quote.period)} · ${sourceAnchor(quote.source_name, safeSourceUrl(quote.source_url))}</p></article>`).join('')}<p class="caption">National comparison, not a precise personal budget. Sources are listed without ranking one above another. <a href="/guide#cost-of-living">What the labels mean</a>.</p></section>` : `<p class="note">No stored purchasing-power figure is available for ${esc(country.name)}. PriceMCP does not invent one.</p>`}
<nav class="chips" aria-label="Jump to a figure"><a class="chip" href="#local-currency">Local currency</a><a class="chip" href="#follow-country">Follow</a><a class="chip" href="#copy-figures">Copy figures</a><a class="chip" href="#compare-start">Compare</a><a class="chip" href="#convert-start">Convert</a><a class="chip" href="#mortgages">Mortgage rates</a><a class="chip" href="#exchange">US dollar rate</a><a class="chip" href="#inflation">Inflation</a><a class="chip" href="#cost-of-living">Cost of living</a><a class="chip" href="#dollar-worth">Dollar worth</a></nav>
${localCurrencyPanel(country, currency, fx)}
<p class="note">This is general information, not personal financial advice. Cost of living is a national comparison, not a precise personal budget. Read <a href="/guide">what the rate labels mean</a>.</p>
${compareStartPanel(country, currency)}
${convertStartPanel(country, currency, fx)}
${countryFollowPanel(country)}
${ratesFreshnessBanner([snapshots.fx, snapshots.mortgages, snapshots.inflation, snapshots.costOfLiving])}
${sharePanel(sharePath, 'Share this country page', 'Anyone with this link can open the same official figures for this country, with source, date, and terms.', context.origin)}
${copyFiguresPanel(figuresText)}
${section('mortgages', 'Mortgage rates', 'These are published housing-loan figures, labeled by term, whether they are fixed or variable, and whether they are a national average, survey, or posted rate. They are not central-bank policy rates and not a personal mortgage offer.', mortgageBody)}
${section('exchange', 'Exchange rate against the US dollar', fxLead, fxBody)}
${section('inflation', 'Inflation', inflationLead, inflationBody)}
${section('cost-of-living', 'Cost of living', costLead, costBody)}
${section('dollar-worth', 'What one US dollar is worth here', dollarLead, dollarBody)}
<a class="back" href="/countries">Back to the country list</a>
<a class="back" href="/">Back to worldwide rates</a>
</main>`, { ...context, path: sharePath }, compareHref, convertHref);
}
