import { webMcpClientScript } from './webmcp.js';
import { storedCostQuotesForCountry, storedInflationQuotesForCountry, storedMortgageQuotesForCountry } from './compare.js';
import { currencyName } from './currency-convert.js';
import { countryCurrency, countryPath, knownCountries, missingPublishedMortgageRateText, missingStoredCostOfLivingFigureText, missingStoredExchangeRateText, missingStoredInflationFigureText, usdExchangeQuotesForCurrency, type CountryIdentity, type CountryPageSnapshots } from './country-page.js';
import { ratePath } from './rate-history.js';
import { freshnessCss, quoteFreshnessHtml } from './rates-freshness-html.js';
import { costOfLivingQuotes, inflationQuotes, mortgageQuotes, type CostOfLivingQuote, type ExchangeRateQuote, type InflationQuote, type MortgageRateQuote, type RatesSnapshot } from './rates.js';
import {
  brandMark,
  consumerA11yCss,
  consumerNavCss,
  consumerHead,
  shareClientScript,
  sharePanel,
  skipLink,
  sourceAnchor,
  type ConsumerPageContext
} from './consumer-chrome.js';
import {
  countrySearchText,
  matchesRatesQuery,
  ratesSearchClientHelpers
} from './rates-search.js';

export interface CountryListQuery {
  q?: string;
  mortgage?: string;
  cost?: string;
  fx?: string;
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

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'date unknown';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const formatPercent = (value: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)}%`;
const formatRate = (value: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(value);

export function parseMortgageOnlyFilter(raw: unknown): boolean {
  const value = String(raw ?? '').trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes' || value === 'on' || value === 'only';
}

export function parseCostOnlyFilter(raw: unknown): boolean {
  return parseMortgageOnlyFilter(raw);
}

export function parseFxOnlyFilter(raw: unknown): boolean {
  return parseMortgageOnlyFilter(raw);
}

export function countryListPath(query: CountryListQuery = {}): string {
  const params = new URLSearchParams();
  const q = String(query.q ?? '').trim();
  if (q) params.set('q', q);
  if (parseMortgageOnlyFilter(query.mortgage)) params.set('mortgage', '1');
  if (parseCostOnlyFilter(query.cost)) params.set('cost', '1');
  if (parseFxOnlyFilter(query.fx)) params.set('fx', '1');
  const search = params.toString();
  return search ? `/countries?${search}` : '/countries';
}

export function countryListClearFilterPath(): string {
  return '/countries';
}

export function countriesWithStoredMortgageRates(snapshot: RatesSnapshot): Set<string> {
  return new Set(mortgageQuotes(snapshot).map((quote) => quote.country).filter(Boolean));
}

export function countriesWithStoredCostOfLivingFigures(snapshot: RatesSnapshot): Set<string> {
  return new Set(costOfLivingQuotes(snapshot).map((quote) => quote.country).filter(Boolean));
}

export function countriesWithStoredInflationFigures(snapshot: RatesSnapshot): Set<string> {
  return new Set(inflationQuotes(snapshot).map((quote) => quote.country).filter(Boolean));
}

export function storedUsdExchangeQuotesForCountry(snapshot: RatesSnapshot, countryCode: string): ExchangeRateQuote[] {
  const currency = countryCurrency(countryCode);
  if (!currency) return [];
  return usdExchangeQuotesForCurrency(snapshot, currency);
}

export function countriesWithStoredUsdExchangeRates(snapshots: CountryPageSnapshots): Set<string> {
  return new Set(
    knownCountries(snapshots)
      .filter((country) => storedUsdExchangeQuotesForCountry(snapshots.fx, country.code).length > 0)
      .map((country) => country.code)
  );
}

const sourceLine = (name: string, url: string, observedAt: string, extra = '') => {
  const safe = safeSourceUrl(url);
  return `<p class="meta">${sourceAnchor(name, safe)} · ${esc(formatDate(observedAt))}${extra ? ` · ${esc(extra)}` : ''}</p>`;
};

function mortgageQuote(quote: MortgageRateQuote, snapshot: RatesSnapshot) {
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.product)}</a></p></div><p class="figure">${esc(formatPercent(quote.rate))}</p></div>
    <p class="label">${esc(RATE_TYPE_LABEL[quote.rate_type] || quote.rate_type)} · ${esc(FIGURE_KIND_LABEL[quote.figure_kind] || quote.figure_kind.replace(/_/g, ' '))} · ${esc(quote.loan_type)}</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at)}
    <p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>
    ${quoteFreshnessHtml(snapshot, quote)}
  </div>`;
}

function inflationQuote(quote: InflationQuote, snapshot: RatesSnapshot) {
  const value = quote.unit === 'percent' ? formatPercent(quote.value) : formatRate(quote.value);
  return `<div class="quote-row" data-inflation-source="${esc(quote.source)}" data-inflation-period="${esc(quote.period)}">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.index)} · ${esc(quote.period)}</a></p></div><p class="figure">${esc(value)}</p></div>
    <p class="label">What this measures</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at)}
    <p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>
    ${quoteFreshnessHtml(snapshot, quote)}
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
  </div>`;
}

function costQuote(quote: CostOfLivingQuote, snapshot: RatesSnapshot) {
  const budgetNote = quote.measure.includes('not a precise personal budget') ? '' : ' This is a national comparison, not a precise personal budget.';
  return `<div class="quote-row" data-cost-source="${esc(quote.source)}" data-cost-year="${esc(quote.period)}">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">Purchasing-power price level · ${esc(quote.period)}</a></p></div><p class="figure">${esc(new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(quote.price_level_index))}</p></div>
    <p class="label">Cost of living · year ${esc(quote.period)}</p>
    <p class="measure">Measure used: ${esc(quote.measure)}${esc(budgetNote)}</p>
    <p class="measure">Year used: ${esc(quote.period)}. This is a national comparison, not a precise personal budget.</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at, `year ${quote.period}`)}
    <p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>
    ${quoteFreshnessHtml(snapshot, quote)}
  </div>`;
}

function countryCard(country: CountryIdentity, snapshots: CountryPageSnapshots) {
  const mortgages = storedMortgageQuotesForCountry(snapshots.mortgages, country.code);
  const fx = storedUsdExchangeQuotesForCountry(snapshots.fx, country.code);
  const inflation = storedInflationQuotesForCountry(snapshots.inflation, country.code);
  const cost = storedCostQuotesForCountry(snapshots.costOfLiving, country.code);
  const search = [
    countrySearchText(country.code, country.name),
    ...mortgages.map((quote) => [quote.product, quote.loan_type, quote.rate_type, quote.figure_kind, quote.measure, quote.source_name].join(' ')),
    ...fx.map((quote) => [quote.base, quote.quote, quote.source_name].join(' ')),
    ...inflation.map((quote) => [quote.index, quote.measure, quote.period, quote.source_name].join(' ')),
    ...cost.map((quote) => [quote.measure, quote.period, quote.source_name].join(' '))
  ].join(' ');
  const mortgageBody = mortgages.length
    ? `<p class="stored">A published mortgage rate is stored for ${esc(country.name)}.</p>${mortgages.map((quote) => mortgageQuote(quote, snapshots.mortgages)).join('')}`
    : `<div class="empty">${esc(missingPublishedMortgageRateText(country.name))}</div>`;
  const fxBody = fx.length
    ? `<p class="stored">A stored exchange rate against the US dollar is available for ${esc(country.name)}. Each rate keeps its source and date.</p>${fx.map((quote) => fxQuote(quote, snapshots.fx)).join('')}`
    : `<div class="empty">${esc(missingStoredExchangeRateText(country.name))}</div>`;
  const inflationBody = inflation.length
    ? `<p class="stored">A stored inflation figure is available for ${esc(country.name)}. Each figure shows what it measures, its source, and its date.</p>${inflation.map((quote) => inflationQuote(quote, snapshots.inflation)).join('')}`
    : `<div class="empty">${esc(missingStoredInflationFigureText(country.name))}</div>`;
  const costBody = cost.length
    ? `<p class="stored">A stored cost-of-living figure is available for ${esc(country.name)}. Each figure shows the measure and year used, and its source. This is a national comparison, not a precise personal budget.</p>${cost.map((quote) => costQuote(quote, snapshots.costOfLiving)).join('')}`
    : `<div class="empty">${esc(missingStoredCostOfLivingFigureText(country.name))}</div>`;
  return `<article class="rate-card" data-country="${esc(country.code)}" data-name="${esc(country.name)}" data-mortgage="${mortgages.length ? '1' : '0'}" data-fx="${fx.length ? '1' : '0'}" data-inflation="${inflation.length ? '1' : '0'}" data-cost="${cost.length ? '1' : '0'}" data-search="${esc(search)}">
    <h2 class="place"><a href="${esc(countryPath(country.code))}">${esc(country.name)}</a></h2>
    ${mortgageBody}
    ${fxBody}
    ${inflationBody}
    ${costBody}
    <p class="history-link"><a href="${esc(countryPath(country.code))}">See rates for ${esc(country.name)} together</a></p>
  </article>`;
}

const css = `
:root{--ink:#1d2433;--muted:#5d6778;--line:#e4ddd2;--paper:#fffaf3;--bg:#f3eee6;--teal:#0f6e6b;--teal-dark:#0b4f4d;--card:#fffdf9}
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
h1{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(30px,7vw,46px);line-height:1.05;letter-spacing:-.04em;margin:10px 0 12px}
.lead,.note{margin:0;color:var(--muted);font-size:16px;line-height:1.5;max-width:42rem}
.tools{display:flex;flex-direction:column;gap:10px;margin:18px 0 8px;padding:12px;background:var(--paper);border:1px solid var(--line);border-radius:18px}
.tools label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:800;color:var(--teal-dark)}
.tools input[type=search],.tools input[type=text]{border:1px solid var(--line);background:#fff;border-radius:10px;padding:10px 12px;font-size:16px;color:var(--ink);min-height:44px}
.tools .filter{flex-direction:row;align-items:center;gap:10px;min-height:44px;font-size:15px;color:var(--ink);padding:8px 10px;border:1px solid transparent;border-radius:12px}
.tools .filter input{width:20px;height:20px;accent-color:var(--teal)}
.tools .filter.selected{background:#e7f3f2;border-color:var(--teal);font-weight:800}
.filter-state{margin-left:auto;font-size:12px;font-weight:800;color:var(--teal-dark);letter-spacing:.06em;text-transform:uppercase}
.selected-filter-wrap{margin:12px 0 0}
.selected-filter{margin:0;padding:12px 14px;background:#e7f3f2;border:1px solid #b7d4d2;border-radius:14px;color:var(--teal-dark);font-size:15px;font-weight:750;line-height:1.45}
.match-count-wrap{margin:12px 0 0}
.match-count{margin:0;padding:12px 14px;background:#e7f3f2;border:1px solid #b7d4d2;border-radius:14px;color:var(--teal-dark);font-size:15px;font-weight:750;line-height:1.45}
.none-match-wrap{margin:12px 0 0}
.none-match{margin:0;padding:12px 14px;background:#fffaf3;border:1px dashed #c9c0b2;border-radius:14px;color:var(--ink);font-size:15px;font-weight:750;line-height:1.45}
.clear-filter{margin:10px 0 0}
.clear-filter a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 14px;border-radius:12px;background:var(--teal);color:#fff;font-weight:800;text-decoration:none}
.tools button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:0 18px;font-weight:800;min-height:48px;cursor:pointer}
.note{font-size:14px;margin:8px 0 0}
.rate-list{display:grid;gap:10px;margin-top:16px;scroll-margin-top:88px} .rate-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;min-width:0;max-width:100%}
.rate-card[hidden],.match-count-wrap[hidden]{display:none} .quote-row{padding-top:12px;margin-top:12px;border-top:1px solid var(--line)}
.rate-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.rate-top>div{min-width:0}
.place{margin:0;font-weight:800;font-size:18px} h2.place{font-size:18px} .product{margin:4px 0 0;color:var(--muted);font-size:14px}
.figure{margin:0;font-size:28px;font-weight:850;letter-spacing:-.04em;white-space:nowrap}
.label{margin:12px 0 0;font-size:13px;font-weight:800;color:var(--teal-dark);text-transform:capitalize;overflow-wrap:anywhere}
.label-plain{margin:4px 0 0;color:var(--muted);font-size:14px}
.stored{margin:10px 0 0;font-size:14px;font-weight:750;color:var(--teal-dark)}
.measure,.meta,.terms,.product,.place,.empty{overflow-wrap:anywhere}
.measure,.meta,.terms{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45} .meta a,.product a,.place a{font-weight:750;color:inherit;text-decoration:none} .product a:hover,.place a:hover{text-decoration:underline}
.history-link{margin:10px 0 0;font-size:14px;font-weight:750}
.empty{padding:18px;border:1px dashed #c9c0b2;border-radius:16px;color:var(--muted);background:#fffaf3;margin-top:10px}.empty[hidden]{display:none}
.footer{max-width:800px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
${freshnessCss}
${consumerA11yCss}
${consumerNavCss}
.selected-filter,.match-count,.none-match,.clear-filter{overflow-wrap:anywhere}
@media(max-width:640px){.top-inner{align-items:flex-start;flex-direction:column;padding:10px 14px;gap:8px}.figure{font-size:24px}.tools button,.clear-filter a{width:100%}.tools .filter{flex-wrap:wrap}.filter-state{margin-left:30px}.rate-list{scroll-margin-top:108px}}
`;

const listCount = (count: number) => `${count} ${count === 1 ? 'country is' : 'countries are'}`;

const FILTER_PHRASE = {
  mortgage: 'a stored published mortgage rate',
  cost: 'a stored cost-of-living figure',
  fx: 'a stored exchange rate against the US dollar'
};

const FILTER_LABEL = {
  mortgage: 'Show only countries with a stored published mortgage rate',
  fx: 'Show only countries with a stored exchange rate against the US dollar',
  cost: 'Show only countries with a stored cost-of-living figure'
};

function selectedFilterLabels(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean): string[] {
  return [
    mortgageOnly ? FILTER_LABEL.mortgage : '',
    fxOnly ? FILTER_LABEL.fx : '',
    costOnly ? FILTER_LABEL.cost : ''
  ].filter(Boolean);
}

function joinSelectedFilterLabels(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean): string {
  const parts = selectedFilterLabels(mortgageOnly, costOnly, fxOnly);
  if (parts.length <= 1) return parts[0] || '';
  if (parts.length === 2) return `${parts[0]}, and ${parts[1]}`;
  return `${parts[0]}, ${parts[1]}, and ${parts[2]}`;
}

export function selectedCountryListFilterText(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean): string {
  const labels = selectedFilterLabels(mortgageOnly, costOnly, fxOnly);
  if (!labels.length) return '';
  const lead = labels.length === 1
    ? 'This shared country-list link opened with this filter selected'
    : 'This shared country-list link opened with these filters selected';
  return `${lead}: ${joinSelectedFilterLabels(mortgageOnly, costOnly, fxOnly)}. Each shown figure keeps its source, date, and what it measures.`;
}

export function clearCountryListFilterText(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean): string {
  const selected = [mortgageOnly, costOnly, fxOnly].filter(Boolean).length;
  if (!selected) return '';
  return selected === 1
    ? 'Clear this filter and show every country'
    : 'Clear these filters and show every country';
}

export function sharedCountryListFilterNoneMatchText(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, q = ''): string {
  const selected = [mortgageOnly, costOnly, fxOnly].filter(Boolean).length;
  if (!selected) return '';
  const query = String(q ?? '').trim();
  const phrases = joinFilterPhrases(mortgageOnly, costOnly, fxOnly);
  const none = query
    ? `No countries with ${phrases} matched “${query}”.`
    : `No countries with ${phrases} match ${selected === 1 ? 'this filter' : 'these filters'}.`;
  const clear = selected === 1
    ? 'You can clear this filter and show every country.'
    : 'You can clear these filters and show every country.';
  const lead = selected === 1
    ? 'This shared country-list link keeps a filter that matches no countries.'
    : 'This shared country-list link keeps filters that match no countries.';
  return `${lead} ${none} ${missingInventText(mortgageOnly, costOnly, fxOnly)} ${clear}`;
}

export function sharedCountryListFilterMatchCountText(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, matchCount: number, q = ''): string {
  const selected = [mortgageOnly, costOnly, fxOnly].filter(Boolean).length;
  const count = Number(matchCount);
  if (!selected || !Number.isFinite(count) || count <= 0) return '';
  const query = String(q ?? '').trim();
  const phrases = joinFilterPhrases(mortgageOnly, costOnly, fxOnly);
  const countries = count === 1 ? '1 country matches' : `${count} countries match`;
  const filterWord = selected === 1 ? 'this shared country-list filter' : 'these shared country-list filters';
  const match = query ? ` that match “${query}”` : '';
  return `${countries} ${filterWord}. Showing only countries with ${phrases}${match}. Each shown figure keeps its source, date, and what it measures.`;
}

function clearFilterControl(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean): string {
  const clearText = clearCountryListFilterText(mortgageOnly, costOnly, fxOnly);
  if (!clearText) return '';
  return `<p class="clear-filter"><a id="clear-filter" href="${esc(countryListClearFilterPath())}">${esc(clearText)}</a></p>`;
}

function selectedFilterNotice(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, includeClear = true): string {
  const text = selectedCountryListFilterText(mortgageOnly, costOnly, fxOnly);
  if (!text) return '';
  return `<div class="selected-filter-wrap" id="selected-filter-wrap"><p class="selected-filter" id="selected-filter" role="status">${esc(text)}</p>${includeClear ? clearFilterControl(mortgageOnly, costOnly, fxOnly) : ''}</div>`;
}

function filterCheckbox(name: 'mortgage' | 'fx' | 'cost', selected: boolean): string {
  return `<label class="filter${selected ? ' selected' : ''}" data-filter="${name}"${selected ? ' data-filter-selected="1"' : ''}><input type="checkbox" name="${name}" value="1"${selected ? ' checked' : ''}> ${esc(FILTER_LABEL[name])}${selected ? ' <span class="filter-state">Selected</span>' : ''}</label>`;
}

function joinFilterPhrases(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean): string {
  const parts = [
    mortgageOnly ? FILTER_PHRASE.mortgage : '',
    costOnly ? FILTER_PHRASE.cost : '',
    fxOnly ? FILTER_PHRASE.fx : ''
  ].filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts[0]}, ${parts[1]}, and ${parts[2]}`;
}

function missingInventText(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean): string {
  if (mortgageOnly && costOnly && fxOnly) {
    return 'PriceMCP does not invent a missing rate, a missing cost-of-living figure, or a missing exchange rate.';
  }
  if (mortgageOnly && costOnly) {
    return 'PriceMCP does not invent a missing rate or a missing cost-of-living figure.';
  }
  if (mortgageOnly && fxOnly) {
    return 'PriceMCP does not invent a missing rate or a missing exchange rate.';
  }
  if (costOnly && fxOnly) {
    return 'PriceMCP does not invent a missing figure or a missing exchange rate.';
  }
  if (mortgageOnly) return 'PriceMCP does not invent a missing rate.';
  if (costOnly) return 'PriceMCP does not invent a missing figure.';
  if (fxOnly) return 'PriceMCP does not invent a missing exchange rate.';
  return 'PriceMCP does not invent a missing rate.';
}

function filterCaveats(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean): string {
  const parts: string[] = [];
  if (mortgageOnly) parts.push('A central-bank policy rate is not shown as a mortgage rate.');
  if (costOnly) parts.push('A cost-of-living figure is a national comparison, not a precise personal budget.');
  if (fxOnly) parts.push('Each exchange rate keeps its source and date.');
  if (costOnly && !mortgageOnly) {
    return ' Each figure keeps its measure, year, and source. This is a national comparison, not a precise personal budget.' + (fxOnly ? ' Each exchange rate keeps its source and date.' : '');
  }
  return parts.length ? ` ${parts.join(' ')}` : '';
}

function emptyFilterText(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, q: string): string {
  const phrases = joinFilterPhrases(mortgageOnly, costOnly, fxOnly);
  if (phrases) {
    const matched = q
      ? ` matched “${esc(q)}”`
      : ` match this ${[mortgageOnly, costOnly, fxOnly].filter(Boolean).length === 1 ? 'filter' : 'filters'}`;
    return `No countries with ${phrases}${matched}. ${missingInventText(mortgageOnly, costOnly, fxOnly)}`;
  }
  return `No countries matched “${esc(q)}”. PriceMCP does not invent a missing rate.`;
}

function resultNoteText(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, q: string, visibleCount: number, storedMortgageCount: number, storedCostCount: number, storedFxCount: number, storedInflationCount: number): string {
  const match = q ? ` that match “${esc(q)}”` : '';
  const phrases = joinFilterPhrases(mortgageOnly, costOnly, fxOnly);
  if (phrases && visibleCount === 0) {
    const selected = [mortgageOnly, costOnly, fxOnly].filter(Boolean).length;
    return `No countries match ${selected === 1 ? 'this shared country-list filter' : 'these shared country-list filters'}. ${missingInventText(mortgageOnly, costOnly, fxOnly)}`;
  }
  if (phrases) {
    return `Showing only countries with ${phrases}${match}. ${listCount(visibleCount)} listed by name, without ranking one above another.${filterCaveats(mortgageOnly, costOnly, fxOnly)}`;
  }
  return `${q ? `Showing countries that match “${esc(q)}”. ` : ''}Countries are listed by name, without ranking one above another. ${storedMortgageCount} ${storedMortgageCount === 1 ? 'country has' : 'countries have'} a stored published mortgage rate. ${storedFxCount} ${storedFxCount === 1 ? 'country has' : 'countries have'} a stored exchange rate against the US dollar. ${storedInflationCount} ${storedInflationCount === 1 ? 'country has' : 'countries have'} a stored inflation figure. ${storedCostCount} ${storedCostCount === 1 ? 'country has' : 'countries have'} a stored cost-of-living figure. If a country has none, PriceMCP says so instead of inventing one. Each stored inflation figure shows what it measures, its source, and its date. Each stored cost-of-living figure shows the measure and year used, and its source.`;
}

function noneMatchNotice(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, q: string, visibleCount: number): string {
  if (visibleCount > 0) return '';
  const text = sharedCountryListFilterNoneMatchText(mortgageOnly, costOnly, fxOnly, q);
  if (!text) return '';
  return `<div class="none-match-wrap" id="none-match-wrap"><p class="none-match" id="shared-filter-none" role="status">${esc(text)}</p></div>`;
}

function matchCountNotice(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, q: string, visibleCount: number): string {
  const text = sharedCountryListFilterMatchCountText(mortgageOnly, costOnly, fxOnly, visibleCount, q);
  if (!text) return '';
  return `<div class="match-count-wrap" id="match-count-wrap"><p class="match-count" id="shared-filter-count" role="status" data-match-count="${esc(String(visibleCount))}">${esc(text)}</p></div>`;
}

function shareHeading(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, q: string): string {
  return mortgageOnly || costOnly || fxOnly || q ? 'Share this filtered country list' : 'Share this country list';
}

function shareNote(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, q: string, visibleCount = 1): string {
  const phrases = joinFilterPhrases(mortgageOnly, costOnly, fxOnly);
  const match = q ? ` that match “${q}”` : '';
  if (phrases && visibleCount === 0) {
    return `Anyone with this link can open the same filtered country list, showing only countries with ${phrases}${match}. PriceMCP says plainly that none match. Each shown figure keeps its source, date, and what it measures.`;
  }
  if (phrases) {
    const selected = [mortgageOnly, costOnly, fxOnly].filter(Boolean).length;
    const count = visibleCount === 1 ? '1 country matches' : `${visibleCount} countries match`;
    const filterWord = selected === 1 ? 'this shared country-list filter' : 'these shared country-list filters';
    return `Anyone with this link can open the same filtered country list, showing only countries with ${phrases}${match}. ${count} ${filterWord}. Each shown figure keeps its source, date, and what it measures.`;
  }
  if (q) {
    return `Anyone with this link can open the same country list, showing countries that match “${q}”. Each shown figure keeps its source, date, and what it measures.`;
  }
  return 'Anyone with this link can open the same country list. Each shown figure keeps its source, date, and what it measures.';
}

function shareDescription(mortgageOnly: boolean, costOnly: boolean, fxOnly: boolean, q: string, visibleCount = 1): string {
  const phrases = joinFilterPhrases(mortgageOnly, costOnly, fxOnly);
  const match = q ? ` that match “${q}”` : '';
  if (phrases && visibleCount === 0) {
    return sharedCountryListFilterNoneMatchText(mortgageOnly, costOnly, fxOnly, q);
  }
  if (phrases) {
    const countText = sharedCountryListFilterMatchCountText(mortgageOnly, costOnly, fxOnly, visibleCount, q);
    return countText || `Countries with ${phrases}${match}. Each shown figure keeps its source, date, and what it measures.`;
  }
  if (q) {
    return `Countries that match “${q}”. Each shown figure keeps its source, date, and what it measures.`;
  }
  return 'Browse countries with stored official mortgage rates, exchange rates, inflation, and cost of living. Show only countries that have a stored published mortgage rate, a stored exchange rate against the US dollar, or a stored cost-of-living figure. If a country has none, PriceMCP says so instead of inventing one.';
}

export function countryListPage(snapshots: CountryPageSnapshots, query: CountryListQuery = {}, context: ConsumerPageContext = {}): string {
  const q = String(query.q ?? '').trim();
  const mortgageOnly = parseMortgageOnlyFilter(query.mortgage);
  const costOnly = parseCostOnlyFilter(query.cost);
  const fxOnly = parseFxOnlyFilter(query.fx);
  const withMortgage = countriesWithStoredMortgageRates(snapshots.mortgages);
  const withCost = countriesWithStoredCostOfLivingFigures(snapshots.costOfLiving);
  const withFx = countriesWithStoredUsdExchangeRates(snapshots);
  const withInflation = countriesWithStoredInflationFigures(snapshots.inflation);
  const catalog = knownCountries(snapshots);
  const visible = catalog.filter((country) => {
    if (mortgageOnly && !withMortgage.has(country.code)) return false;
    if (costOnly && !withCost.has(country.code)) return false;
    if (fxOnly && !withFx.has(country.code)) return false;
    return matchesRatesQuery(countrySearchText(country.code, country.name), q, country.code);
  });
  const cards = visible.map((country) => countryCard(country, snapshots)).join('');
  const empty = catalog.length
    ? `<div class="empty">${emptyFilterText(mortgageOnly, costOnly, fxOnly, q)}</div>`
    : `<div class="empty">No official country figures are stored right now. PriceMCP does not invent missing rates.</div>`;
  const storedMortgageCount = catalog.filter((country) => withMortgage.has(country.code)).length;
  const storedCostCount = catalog.filter((country) => withCost.has(country.code)).length;
  const storedFxCount = catalog.filter((country) => withFx.has(country.code)).length;
  const storedInflationCount = catalog.filter((country) => withInflation.has(country.code)).length;
  const resultNote = `<p class="note" id="list-status" role="status" aria-live="polite">${resultNoteText(mortgageOnly, costOnly, fxOnly, q, visible.length, storedMortgageCount, storedCostCount, storedFxCount, storedInflationCount)}</p>`;
  const sharePath = countryListPath({ q, mortgage: mortgageOnly ? '1' : '', cost: costOnly ? '1' : '', fx: fxOnly ? '1' : '' });
  const noneMatch = noneMatchNotice(mortgageOnly, costOnly, fxOnly, q, visible.length);
  const matchCount = noneMatch ? '' : matchCountNotice(mortgageOnly, costOnly, fxOnly, q, visible.length);
  const selectedFilter = selectedFilterNotice(mortgageOnly, costOnly, fxOnly, !noneMatch);
  const emptyClear = noneMatch ? clearFilterControl(mortgageOnly, costOnly, fxOnly) : '';
  const pageTitle = noneMatch
    ? 'Countries — no matching countries — PriceMCP'
    : selectedFilter ? 'Countries — selected filter — PriceMCP' : 'Countries — PriceMCP';

  return `<!doctype html><html lang="en"><head>${consumerHead({ title: pageTitle, description: shareDescription(mortgageOnly, costOnly, fxOnly, q, visible.length), path: sharePath, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="/">Rates</a><a href="/countries">Countries</a><a href="/guide">Labels</a><a href="/#favorites">Favorites</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="/convert">Convert</a><a href="/dollar">Dollar worth</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<p class="kicker">Country list</p>
<h1>Browse countries and their published mortgage rates.</h1>
<p class="lead">Open a country to see its mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power. You can show only countries that have a stored published mortgage rate, only countries that have a stored exchange rate against the US dollar, or only countries that have a stored cost-of-living figure. If a filter is selected, you can clear it and see every country again. If a shared country-list link keeps a filter that matches countries, PriceMCP shows how many countries match. If a shared country-list link keeps a filter that matches no countries, PriceMCP says that none match, and you can clear the filter. If a country has none, PriceMCP says so instead of inventing one. A stored mortgage rate is not a central-bank policy rate. A stored exchange rate keeps its source and date. Next to each stored inflation figure, PriceMCP shows what it measures, its source, and its date. If no stored inflation figure is available, PriceMCP says so instead of inventing one. Next to each stored cost-of-living figure, PriceMCP shows the measure and year used and its source. That figure is a national comparison, not a precise personal budget.</p>
<form class="tools" action="/countries" method="get" role="search">
<label>Find a country or currency<input type="search" name="q" value="${esc(q)}" placeholder="Country or currency, like yen or Japan" aria-label="Search a country or currency" autocomplete="off"></label>
${filterCheckbox('mortgage', mortgageOnly)}
${filterCheckbox('fx', fxOnly)}
${filterCheckbox('cost', costOnly)}
<button type="submit">Show countries</button>
</form>
${selectedFilter}
${matchCount}
${noneMatch}
${emptyClear}
${resultNote}
${sharePanel(sharePath, shareHeading(mortgageOnly, costOnly, fxOnly, q), shareNote(mortgageOnly, costOnly, fxOnly, q, visible.length), context.origin)}
<div class="rate-list" id="results">${cards || empty}<div class="empty live-empty" hidden>No countries match that search.</div></div>
</main>
<footer class="footer">PriceMCP shows official published figures with source, date, and terms. A stored mortgage figure is a published housing-loan rate, not a central-bank policy rate and not a personal mortgage offer. A stored exchange rate is a quoted conversion against the US dollar, not a bank’s customer price. An inflation figure shows what it measures, such as headline CPI year over year or an annual average, and keeps its source and date. A cost-of-living figure shows the measure and year used, keeps its source, and is a national comparison, not a precise personal budget. This is general information, not personal financial advice. Back to <a href="/">worldwide rates</a>.</footer>
<script>
(()=>{
  const form=document.querySelector('.tools');
  const input=form&&form.querySelector('input[name=q]');
  const mortgage=form&&form.querySelector('input[name=mortgage]');
  const fx=form&&form.querySelector('input[name=fx]');
  const cost=form&&form.querySelector('input[name=cost]');
  const cards=[...document.querySelectorAll('.rate-card')];
  const status=document.getElementById('list-status');
  if(!form||!input)return;
  ${ratesSearchClientHelpers}
  const joinPhrases=(onlyMortgage,onlyCost,onlyFx)=>{
    const parts=[];
    if(onlyMortgage)parts.push('a stored published mortgage rate');
    if(onlyCost)parts.push('a stored cost-of-living figure');
    if(onlyFx)parts.push('a stored exchange rate against the US dollar');
    if(parts.length<=1)return parts[0]||'';
    if(parts.length===2)return parts[0]+' and '+parts[1];
    return parts[0]+', '+parts[1]+', and '+parts[2];
  };
  const inventText=(onlyMortgage,onlyCost,onlyFx)=>{
    if(onlyMortgage&&onlyCost&&onlyFx)return 'PriceMCP does not invent a missing rate, a missing cost-of-living figure, or a missing exchange rate.';
    if(onlyMortgage&&onlyCost)return 'PriceMCP does not invent a missing rate or a missing cost-of-living figure.';
    if(onlyMortgage&&onlyFx)return 'PriceMCP does not invent a missing rate or a missing exchange rate.';
    if(onlyCost&&onlyFx)return 'PriceMCP does not invent a missing figure or a missing exchange rate.';
    if(onlyMortgage)return 'PriceMCP does not invent a missing rate.';
    if(onlyCost)return 'PriceMCP does not invent a missing figure.';
    if(onlyFx)return 'PriceMCP does not invent a missing exchange rate.';
    return 'PriceMCP does not invent a missing rate.';
  };
  const caveats=(onlyMortgage,onlyCost,onlyFx)=>{
    if(onlyCost&&!onlyMortgage)return ' Each figure keeps its measure, year, and source. This is a national comparison, not a precise personal budget.'+(onlyFx?' Each exchange rate keeps its source and date.':'');
    const parts=[];
    if(onlyMortgage)parts.push('A central-bank policy rate is not shown as a mortgage rate.');
    if(onlyCost)parts.push('A cost-of-living figure is a national comparison, not a precise personal budget.');
    if(onlyFx)parts.push('Each exchange rate keeps its source and date.');
    return parts.length?(' '+parts.join(' ')):'';
  };
  const apply=()=>{
    const query=input.value.trim();
    const onlyMortgage=Boolean(mortgage&&mortgage.checked);
    const onlyFx=Boolean(fx&&fx.checked);
    const onlyCost=Boolean(cost&&cost.checked);
    let visible=0;
    cards.forEach(card=>{
      const matchesQuery=matches(card.dataset.search||'',query);
      const matchesMortgage=!onlyMortgage||card.dataset.mortgage==='1';
      const matchesFx=!onlyFx||card.dataset.fx==='1';
      const matchesCost=!onlyCost||card.dataset.cost==='1';
      const show=matchesQuery&&matchesMortgage&&matchesFx&&matchesCost;
      card.hidden=!show;
      if(show)visible++;
    });
    const empty=document.querySelector('.live-empty');
    if(empty)empty.hidden=!(query&&cards.length&&visible===0);
    const countWrap=document.getElementById('match-count-wrap');
    const countText=document.getElementById('shared-filter-count');
    const selectedCount=((onlyMortgage?1:0)+(onlyCost?1:0)+(onlyFx?1:0));
    if(countWrap&&countText&&selectedCount){
      if(visible){
        const phrases=joinPhrases(onlyMortgage,onlyCost,onlyFx);
        const match=query?(' that match “'+query+'”'):'';
        countText.setAttribute('data-match-count',String(visible));
        countText.textContent=(visible===1?'1 country matches ':(visible+' countries match '))+(selectedCount===1?'this shared country-list filter':'these shared country-list filters')+'. Showing only countries with '+phrases+match+'. Each shown figure keeps its source, date, and what it measures.';
        countWrap.hidden=false;
      }else{
        countWrap.hidden=true;
      }
    }
    if(status&&query){
      const phrases=joinPhrases(onlyMortgage,onlyCost,onlyFx);
      if(phrases)status.textContent=visible?('Showing only countries with '+phrases+' that match “'+query+'”. '+visible+' '+(visible===1?'country is':'countries are')+' listed by name, without ranking one above another.'+caveats(onlyMortgage,onlyCost,onlyFx)):('No countries match '+(((onlyMortgage?1:0)+(onlyCost?1:0)+(onlyFx?1:0)===1)?'this shared country-list filter':'these shared country-list filters')+'. No countries with '+phrases+' matched “'+query+'”. '+inventText(onlyMortgage,onlyCost,onlyFx)+' You can clear '+(((onlyMortgage?1:0)+(onlyCost?1:0)+(onlyFx?1:0)===1)?'this filter':'these filters')+' and show every country.');
      else status.textContent=visible?('Showing countries that match “'+query+'”. Countries are listed by name, without ranking one above another. If a country has no stored published mortgage rate, no stored exchange rate against the US dollar, no stored inflation figure, or no stored cost-of-living figure, PriceMCP says so instead of inventing one. Each stored inflation figure shows what it measures, its source, and its date.'):('No countries matched “'+query+'”. PriceMCP does not invent a missing rate.');
    }
  };
  input.addEventListener('input',apply);
  if(mortgage)mortgage.addEventListener('change',()=>form.submit());
  if(fx)fx.addEventListener('change',()=>form.submit());
  if(cost)cost.addEventListener('change',()=>form.submit());
})();
</script>
${shareClientScript}
<script>
(()=>{
  if(!location.search)return;
  const none=document.getElementById('none-match-wrap');
  const wrap=document.getElementById('selected-filter-wrap');
  const selected=document.getElementById('selected-filter');
  const noneText=document.getElementById('shared-filter-none');
  const target=none||wrap||selected||document.getElementById('results')||document.getElementById('search-status')||document.getElementById('definition-flag');
  if(!target)return;
  const header=document.querySelector('.top');
  const offset=(header?header.getBoundingClientRect().height:0)+12;
  const top=Math.max(0,window.scrollY+target.getBoundingClientRect().top-offset);
  window.scrollTo({top,behavior:'smooth'});
  const focusTarget=noneText||selected||target;
  if(typeof focusTarget.focus==='function')focusTarget.setAttribute('tabindex','-1'),focusTarget.focus({preventScroll:true});
})();
</script>
${webMcpClientScript}
</body></html>`;
}
