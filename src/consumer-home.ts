import { webMcpClientScript } from './webmcp.js';
import {
  costOfLivingQuotes,
  exchangeQuotes,
  inflationQuotes,
  mortgageQuotes,
  type CostOfLivingQuote,
  type ExchangeRateQuote,
  type InflationQuote,
  type MortgageRateQuote,
  type RateQuote,
  type RatesSnapshot
} from './rates.js';
import {
  changeVersusPreviousObservation,
  currentQuoteValue,
  findHistorySeries,
  ratePath,
  type RateHistorySnapshot
} from './rate-history.js';
import { loadRateHistorySnapshot } from './rate-history-snapshot.js';
import { countryPath, knownCountries, type CountryIdentity } from './country-page.js';
import {
  favoritesCatalogJson,
  favoritesClientScript,
  favoritesCss,
  favoritesHomeSection,
  followButton,
  followRow,
  type FavoriteFigure,
  type FavoritesCatalog
} from './favorites.js';
import { quoteFreshness } from './rates-freshness.js';
import { freshnessCss, quoteFreshnessHtml, ratesFreshnessBanner } from './rates-freshness-html.js';
import {
  CONSUMER_PRODUCT_DESCRIPTION,
  CONSUMER_PRODUCT_TITLE,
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
  countrySearchText,
  currencyDisplayName,
  matchesRatesQuery,
  ratesSearchClientHelpers
} from './rates-search.js';

export interface ConsumerHomeSnapshots {
  fx: RatesSnapshot;
  mortgages: RatesSnapshot;
  inflation: RatesSnapshot;
  costOfLiving: RatesSnapshot;
  history?: RateHistorySnapshot;
}

export const NO_EARLIER_OBSERVATION_CHANGE =
  'No earlier published observation is stored for this figure. PriceMCP does not invent a change.';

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

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'date unknown';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const formatPercent = (value: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)}%`;
const formatRate = (value: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(value);
const formatPurchasingPower = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
const formatPercentagePoints = (value: number) =>
  `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)} percentage points`;

const formatQuoteValue = (quote: RateQuote, value: number) => {
  if (quote.kind === 'exchange_rate') return formatRate(value);
  if (quote.kind === 'cost_of_living') return formatPurchasingPower(value);
  if (quote.kind === 'inflation' && quote.unit !== 'percent') return formatRate(value);
  return formatPercent(value);
};

const formatChangeAmount = (quote: RateQuote, value: number) => {
  if (quote.kind === 'exchange_rate') return formatRate(value);
  if (quote.kind === 'cost_of_living') return formatPurchasingPower(value);
  if (quote.kind === 'inflation' && quote.unit !== 'percent') return formatRate(value);
  return formatPercentagePoints(value);
};

export function favoriteFigureChange(quote: RateQuote, history: RateHistorySnapshot): string {
  const series = findHistorySeries(history, quote);
  const change = series
    ? changeVersusPreviousObservation(series.points, { observed_at: quote.observed_at, value: currentQuoteValue(quote) })
    : null;
  if (!change) return NO_EARLIER_OBSERVATION_CHANGE;
  const previousValue = formatQuoteValue(quote, change.previous.value);
  const when = change.previous.period || formatDate(change.previous.observed_at);
  if (change.change === 0) {
    return `Unchanged from ${previousValue}, the previous published observation (${when}).`;
  }
  const direction = change.change > 0 ? 'Up' : 'Down';
  return `${direction} ${formatChangeAmount(quote, Math.abs(change.change))} from ${previousValue}, the previous published observation (${when}).`;
}

const fxSearchText = (quote: ExchangeRateQuote) =>
  [quote.base, quote.quote, currencyDisplayName(quote.base), currencyDisplayName(quote.quote), quote.source_name, quote.source].join(' ');

const sourceLine = (name: string, url: string, observedAt: string, extra = '') => {
  const safe = safeSourceUrl(url);
  return `<p class="meta">${sourceAnchor(name, safe)} · ${esc(formatDate(observedAt))}${extra ? ` · ${esc(extra)}` : ''}</p>`;
};

const emptyState = (label: string) =>
  `<div class="empty">No official ${esc(label)} snapshot is available right now. PriceMCP does not invent missing rates.</div>`;

const noMatch = (label: string, query: string) =>
  `<div class="empty">No ${esc(label)} matched “${esc(query)}”.</div>`;

const groupByCountry = <T extends { country: string; country_name: string }>(quotes: T[]) => {
  const groups = new Map<string, T[]>();
  for (const quote of quotes) {
    const list = groups.get(quote.country) || [];
    list.push(quote);
    groups.set(quote.country, list);
  }
  return [...groups.values()];
};

function mortgageQuote(quote: MortgageRateQuote, snapshot: RatesSnapshot) {
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.product)}</a></p></div><p class="figure">${esc(formatPercent(quote.rate))}</p></div>
    <p class="label">${esc(quote.rate_type)} · ${esc(FIGURE_KIND_LABEL[quote.figure_kind] || quote.figure_kind.replace(/_/g, ' '))} · ${esc(quote.loan_type)}</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this rate has changed</a></p>
  </div>`;
}

function mortgageCard(quotes: MortgageRateQuote[], snapshot: RatesSnapshot) {
  const first = quotes[0]!;
  const search = quotes.map((quote) => [countrySearchText(quote.country, quote.country_name), quote.product, quote.loan_type, quote.rate_type, quote.figure_kind, quote.measure, quote.source_name].join(' ')).join(' ');
  return `<article class="rate-card" data-kind="mortgage" data-country="${esc(first.country)}" data-follow-kind="country" data-name="${esc(first.country_name)}" data-search="${esc(search)}">
    <h3 class="place"><a href="${esc(countryPath(first.country))}">${esc(first.country_name)}</a></h3>
    ${quotes.map((quote) => mortgageQuote(quote, snapshot)).join('')}
    <p class="history-link"><a href="${esc(countryPath(first.country))}">See rates for ${esc(first.country_name)} together</a></p>
    ${followRow(followButton('country', first.country, first.country_name))}
  </article>`;
}

function fxCard(quote: ExchangeRateQuote, snapshot: RatesSnapshot, hidden = false) {
  const search = fxSearchText(quote);
  const unit = quote.published_unit && quote.published_unit !== 1 ? `${quote.published_unit} ` : '1 ';
  const follows = [...new Set([quote.base, quote.quote])].map((code) => followButton('currency', code, currencyDisplayName(code))).join('');
  const usdPair = quote.base === 'USD' || quote.quote === 'USD';
  return `<article class="rate-card" data-kind="fx" data-usd="${usdPair ? '1' : '0'}" data-base="${esc(quote.base)}" data-quote="${esc(quote.quote)}" data-follow-kind="currency" data-search="${esc(search)}"${hidden ? ' hidden' : ''}>
    <div class="rate-top"><div><p class="place"><a href="${esc(ratePath(quote))}">${esc(quote.base)} → ${esc(quote.quote)}</a></p><p class="product">${esc(currencyDisplayName(quote.base))} to ${esc(currencyDisplayName(quote.quote))}</p></div><p class="figure">${esc(formatRate(quote.rate))}</p></div>
    <p class="label">${esc(unit)}${esc(quote.base)} = ${esc(formatRate(quote.rate))} ${esc(quote.quote)}</p>
    <p class="measure">Official published exchange rate. This is a quoted conversion, not a bank’s customer price.</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this rate has changed</a></p>
    ${followRow(follows)}
  </article>`;
}

function inflationQuote(quote: InflationQuote, snapshot: RatesSnapshot) {
  const value = quote.unit === 'percent' ? formatPercent(quote.value) : formatRate(quote.value);
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">${esc(quote.index)} · ${esc(quote.period)}</a></p></div><p class="figure">${esc(value)}</p></div>
    <p class="label">What this measures</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at, `published ${formatDate(quote.published_at)}`)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this rate has changed</a></p>
  </div>`;
}

function inflationCard(quotes: InflationQuote[], snapshot: RatesSnapshot) {
  const first = quotes[0]!;
  const search = quotes.map((quote) => [countrySearchText(quote.country, quote.country_name), quote.index, quote.measure, quote.period, quote.source_name].join(' ')).join(' ');
  return `<article class="rate-card" data-kind="inflation" data-country="${esc(first.country)}" data-follow-kind="country" data-name="${esc(first.country_name)}" data-search="${esc(search)}">
    <h3 class="place"><a href="${esc(countryPath(first.country))}">${esc(first.country_name)}</a></h3>
    ${quotes.map((quote) => inflationQuote(quote, snapshot)).join('')}
    <p class="history-link"><a href="${esc(countryPath(first.country))}">See rates for ${esc(first.country_name)} together</a></p>
    ${followRow(followButton('country', first.country, first.country_name))}
  </article>`;
}

function costQuote(quote: CostOfLivingQuote, snapshot: RatesSnapshot) {
  return `<div class="quote-row">
    <div class="rate-top"><div><p class="product"><a href="${esc(ratePath(quote))}">What 1 US dollar is worth here · ${esc(quote.period)}</a></p></div><p class="figure">${esc(formatPurchasingPower(quote.usd_purchasing_power))}</p></div>
    <p class="label">Purchasing power compared with the United States</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote.source_name, quote.source_url, quote.observed_at, `year ${quote.period}`)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">See how this figure has changed</a></p>
  </div>`;
}

function costCard(quotes: CostOfLivingQuote[], snapshot: RatesSnapshot) {
  const first = quotes[0]!;
  const search = quotes.map((quote) => [countrySearchText(quote.country, quote.country_name), quote.measure, quote.period, quote.source_name, 'purchasing power', 'cost of living'].join(' ')).join(' ');
  return `<article class="rate-card" data-kind="cost" data-country="${esc(first.country)}" data-follow-kind="country" data-name="${esc(first.country_name)}" data-search="${esc(search)}">
    <h3 class="place"><a href="${esc(countryPath(first.country))}">${esc(first.country_name)}</a></h3>
    ${quotes.map((quote) => costQuote(quote, snapshot)).join('')}
    <p class="history-link"><a href="${esc(countryPath(first.country))}">See rates for ${esc(first.country_name)} together</a></p>
    ${followRow(followButton('country', first.country, first.country_name))}
  </article>`;
}

const figureFromQuote = (
  value: string,
  label: string,
  source: string,
  date: string,
  href: string,
  change: string,
  notice: string | null = null
): FavoriteFigure => ({
  value,
  label,
  source,
  date: formatDate(date),
  href,
  notice,
  change
});

export function favoritesCatalog(snapshots: ConsumerHomeSnapshots, history: RateHistorySnapshot = snapshots.history || loadRateHistorySnapshot()): FavoritesCatalog {
  const mortgages = mortgageQuotes(snapshots.mortgages)
    .slice()
    .sort((a, b) => a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source) || a.product.localeCompare(b.product));
  const inflation = inflationQuotes(snapshots.inflation)
    .slice()
    .sort((a, b) => a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source) || a.period.localeCompare(b.period));
  const cost = costOfLivingQuotes(snapshots.costOfLiving)
    .slice()
    .sort((a, b) => a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source) || a.period.localeCompare(b.period));
  const fx = exchangeQuotes(snapshots.fx)
    .slice()
    .sort((a, b) => a.source.localeCompare(b.source) || a.base.localeCompare(b.base) || a.quote.localeCompare(b.quote));

  const countries = new Map<string, FavoritesCatalog['countries'][number]>();
  const ensureCountry = (code: string, name: string) => {
    const existing = countries.get(code);
    if (existing) return existing;
    const created = { code, name, mortgage: null, inflation: null, cost: null };
    countries.set(code, created);
    return created;
  };

  for (const quote of mortgages) {
    const entry = ensureCountry(quote.country, quote.country_name);
    if (entry.mortgage) continue;
    entry.mortgage = figureFromQuote(
      formatPercent(quote.rate),
      `${quote.product} · ${quote.rate_type} · ${FIGURE_KIND_LABEL[quote.figure_kind] || quote.figure_kind.replace(/_/g, ' ')}`,
      quote.source_name,
      quote.observed_at,
      ratePath(quote),
      favoriteFigureChange(quote, history),
      quoteFreshness(snapshots.mortgages, quote).notice
    );
  }
  for (const quote of inflation) {
    const entry = ensureCountry(quote.country, quote.country_name);
    if (entry.inflation) continue;
    entry.inflation = figureFromQuote(
      quote.unit === 'percent' ? formatPercent(quote.value) : formatRate(quote.value),
      `${quote.measure} · ${quote.period}`,
      quote.source_name,
      quote.observed_at,
      ratePath(quote),
      favoriteFigureChange(quote, history),
      quoteFreshness(snapshots.inflation, quote).notice
    );
  }
  for (const quote of cost) {
    const entry = ensureCountry(quote.country, quote.country_name);
    if (entry.cost) continue;
    const budgetNote = quote.measure.includes('not a precise personal budget') ? '' : ' This is a national comparison, not a precise personal budget.';
    entry.cost = figureFromQuote(
      formatPurchasingPower(quote.usd_purchasing_power),
      `${quote.measure} · year ${quote.period}${budgetNote}`,
      quote.source_name,
      quote.observed_at,
      ratePath(quote),
      favoriteFigureChange(quote, history),
      quoteFreshness(snapshots.costOfLiving, quote).notice
    );
  }

  const currencies = new Map<string, FavoritesCatalog['currencies'][number]>();
  for (const quote of fx) {
    for (const code of [quote.base, quote.quote]) {
      if (!currencies.has(code)) currencies.set(code, { code, name: currencyDisplayName(code), usd: null });
    }
    const other = quote.base === 'USD' ? quote.quote : quote.quote === 'USD' ? quote.base : null;
    if (!other) continue;
    const entry = currencies.get(other)!;
    if (entry.usd) continue;
    const unit = quote.published_unit && quote.published_unit !== 1 ? `${quote.published_unit} ` : '1 ';
    entry.usd = figureFromQuote(
      formatRate(quote.rate),
      `${unit}${quote.base} = ${formatRate(quote.rate)} ${quote.quote}. Official published exchange rate, not a bank’s customer price.`,
      quote.source_name,
      quote.observed_at,
      ratePath(quote),
      favoriteFigureChange(quote, history),
      quoteFreshness(snapshots.fx, quote).notice
    );
  }

  return {
    countries: [...countries.values()].sort((a, b) => a.name.localeCompare(b.name)),
    currencies: [...currencies.values()].sort((a, b) => a.code.localeCompare(b.code))
  };
}

function section(id: string, title: string, lead: string, cards: string, empty: string, browseLabel: string, open: boolean) {
  const body = `<div class="rate-list" data-favorites-order>${cards || empty}<div class="empty live-empty" hidden>No rates in this section match that search.</div></div>`;
  const content = open ? body : `<details class="browse"><summary>${esc(browseLabel)}</summary>${body}</details>`;
  return `<section class="rates-section" id="${id}" aria-labelledby="${id}-title"><div class="section-head"><h2 id="${id}-title">${title}</h2><p>${lead}</p></div>${content}</section>`;
}

function glanceCard(title: string, value: string, detail: string, source: string, date: string, href: string, notice: string | null = null) {
  const meta = source && date ? `<p class="meta">${esc(source)} · ${esc(formatDate(date))}</p>` : '';
  const freshness = notice ? `<p class="freshness">${esc(notice)}</p>` : '';
  return `<a class="glance-card" href="${esc(href)}"><p class="glance-kicker">${esc(title)}</p><p class="glance-value">${esc(value)}</p><p class="glance-detail">${esc(detail)}</p>${meta}${freshness}</a>`;
}

const css = `
:root{--ink:#1d2433;--muted:#5d6778;--line:#e4ddd2;--paper:#fffaf3;--bg:#f3eee6;--teal:#0f6e6b;--teal-dark:#0b4f4d;--coral:#c45c26;--card:#fffdf9}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font-family:"Avenir Next","Segoe UI",ui-sans-serif,system-ui,sans-serif}
a{color:var(--teal-dark)}button,input{font:inherit}
.top{position:sticky;top:0;z-index:8;background:#123c3b;color:#f7f1e8}
.top-inner{max-width:1080px;margin:auto;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px}
.brand{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:800;letter-spacing:-.04em;font-size:22px}
.mark{width:34px;height:34px;border-radius:12px;background:#f0c36a;color:#123c3b;display:grid;place-items:center;font-size:18px}
.top nav{display:flex;gap:14px;flex-wrap:wrap} .top nav a{color:#d7ebe8;text-decoration:none;font-size:14px;font-weight:700;white-space:nowrap}
#webmcp-status{display:none!important}
.wrap{max-width:1080px;margin:auto;padding:22px 16px 72px}
.hero{padding:18px 0 8px} .kicker{margin:0;color:var(--teal);font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
h1{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(34px,8vw,58px);line-height:1.02;letter-spacing:-.04em;margin:10px 0 12px}
.lead{margin:0;color:var(--muted);font-size:18px;line-height:1.5;max-width:40rem}
.search{display:flex;gap:8px;margin:22px 0 12px;padding:8px;background:var(--paper);border:1px solid var(--line);border-radius:18px;box-shadow:0 10px 28px #1d243314}
.search input{flex:1;min-width:0;border:0;background:transparent;padding:14px 12px;font-size:16px}
.search input:focus{outline:0} .search:focus-within{outline:3px solid #0f6e6b55;outline-offset:2px}
.search button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:0 18px;font-weight:800;min-height:48px;cursor:pointer}
.chips{display:flex;gap:8px;flex-wrap:wrap;padding:4px 0 8px} .chip{flex:0 0 auto;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:999px;padding:10px 14px;text-decoration:none;font-size:14px;font-weight:750}
.note{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.5}
.glance{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:22px 0 8px}.glance[hidden]{display:none}
.glance-card{display:block;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;text-decoration:none;color:inherit}
.glance-kicker{margin:0;color:var(--teal);font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.glance-value{margin:8px 0 0;font-size:28px;font-weight:850;letter-spacing:-.04em}
.glance-detail{margin:6px 0 0;color:var(--muted);font-size:14px;line-height:1.4}
.browse{margin-top:8px} .browse summary{cursor:pointer;font-weight:800;padding:12px 0}
@media(max-width:900px){.glance{grid-template-columns:1fr 1fr}}
.rates-section,#results{margin-top:34px;scroll-margin-top:88px} .section-head h2{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(26px,5vw,36px);margin:0 0 8px;letter-spacing:-.03em}
.section-head p{margin:0 0 14px;color:var(--muted);line-height:1.5}
.rate-list{display:grid;gap:10px} .rate-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.rate-card[hidden]{display:none} .quote-row{padding-top:12px;margin-top:12px;border-top:1px solid var(--line)} .quote-row:first-of-type{border-top:0;margin-top:8px;padding-top:0}
.rate-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.place{margin:0;font-weight:800;font-size:18px} .product{margin:4px 0 0;color:var(--muted);font-size:14px}
h3.place{font-size:18px}
.figure{margin:0;font-size:28px;font-weight:850;letter-spacing:-.04em;white-space:nowrap}
.label{margin:12px 0 0;font-size:13px;font-weight:800;color:var(--teal-dark);text-transform:capitalize}
.measure,.meta{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45} .meta a,.product a,.place a{font-weight:750;color:inherit;text-decoration:none} .product a:hover,.place a:hover{text-decoration:underline}
.history-link{margin:10px 0 0;font-size:14px;font-weight:750}
.empty{padding:18px;border:1px dashed #c9c0b2;border-radius:16px;color:var(--muted);background:#fffaf3}.empty[hidden]{display:none}
.footer{max-width:1080px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
${favoritesCss}
${freshnessCss}
${consumerA11yCss}
${consumerNavCss}
@media(max-width:640px){.search{flex-direction:column}.search button{width:100%}.figure,.glance-value{font-size:24px}.top-inner{align-items:flex-start;flex-direction:column;padding:10px 14px;gap:8px}.glance{grid-template-columns:1fr}.chips{padding-bottom:4px}.rates-section{scroll-margin-top:108px}}
`;

export function consumerHomePage(snapshots: ConsumerHomeSnapshots, query = '', context: ConsumerPageContext = {}) {
  const q = query.trim();
  const mortgages = mortgageQuotes(snapshots.mortgages)
    .slice()
    .sort((a, b) => a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source) || a.product.localeCompare(b.product));
  const fx = exchangeQuotes(snapshots.fx)
    .slice()
    .sort((a, b) => a.source.localeCompare(b.source) || a.base.localeCompare(b.base) || a.quote.localeCompare(b.quote));
  const inflation = inflationQuotes(snapshots.inflation)
    .slice()
    .sort((a, b) => a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source) || a.period.localeCompare(b.period));
  const cost = costOfLivingQuotes(snapshots.costOfLiving)
    .slice()
    .sort((a, b) => a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source) || a.period.localeCompare(b.period));
  const usdFx = fx.filter((quote) => quote.base === 'USD' || quote.quote === 'USD');

  const mortgageHits = mortgages.filter((quote) => matchesRatesQuery([countrySearchText(quote.country, quote.country_name), quote.product, quote.loan_type, quote.rate_type, quote.figure_kind, quote.measure, quote.source_name].join(' '), q, quote.country));
  const fxHits = fx.filter((quote) => matchesRatesQuery(fxSearchText(quote), q));
  const inflationHits = inflation.filter((quote) => matchesRatesQuery([countrySearchText(quote.country, quote.country_name), quote.index, quote.measure, quote.period, quote.source_name].join(' '), q, quote.country));
  const costHits = cost.filter((quote) => matchesRatesQuery([countrySearchText(quote.country, quote.country_name), quote.measure, quote.period, quote.source_name, 'purchasing power', 'cost of living'].join(' '), q, quote.country));
  const matchCount = mortgageHits.length + fxHits.length + inflationHits.length + costHits.length;
  const countryHits = q
    ? knownCountries(snapshots).filter((country) => matchesRatesQuery(countrySearchText(country.code, country.name), q, country.code))
    : [];
  const countryLinks = countryHits.length
    ? `<p class="note" id="country-pages">Open one country to see its rates together: ${countryHits.slice(0, 8).map((country: CountryIdentity) => `<a href="${esc(countryPath(country.code))}">${esc(country.name)}</a>`).join(', ')}${countryHits.length > 8 ? ', and more on the country cards below' : ''}.</p>`
    : '';

  const mortgageCards = groupByCountry(mortgageHits).map((quotes) => mortgageCard(quotes, snapshots.mortgages)).join('');
  const fxCards = fxHits.map((quote) => fxCard(quote, snapshots.fx, !q && quote.base !== 'USD' && quote.quote !== 'USD')).join('');
  const inflationCards = groupByCountry(inflationHits).map((quotes) => inflationCard(quotes, snapshots.inflation)).join('');
  const costCards = groupByCountry(costHits).map((quotes) => costCard(quotes, snapshots.costOfLiving)).join('');

  const mortgageEmpty = mortgages.length ? noMatch('mortgage rates', q) : emptyState('mortgage-rate');
  const fxEmpty = fx.length ? noMatch('exchange rates', q) : emptyState('exchange-rate');
  const inflationEmpty = inflation.length ? noMatch('inflation figures', q) : emptyState('inflation');
  const costEmpty = cost.length ? noMatch('cost-of-living figures', q) : emptyState('cost-of-living');

  const usMortgage = mortgages.find((quote) => quote.country === 'US' && /30-year/i.test(quote.product)) || mortgages.find((quote) => quote.country === 'US');
  const usdEur = usdFx.find((quote) => (quote.base === 'EUR' && quote.quote === 'USD') || (quote.base === 'USD' && quote.quote === 'EUR'));
  const usInflation = inflation.find((quote) => quote.country === 'US' && /year over year|year-over-year/i.test(quote.measure)) || inflation.find((quote) => quote.country === 'US');
  const usCost = cost.find((quote) => quote.country === 'US');
  const glance = q ? '' : `<section class="glance" aria-label="A few published rates to start with">
    ${usMortgage ? glanceCard('US mortgage', formatPercent(usMortgage.rate), `${usMortgage.product} · ${usMortgage.rate_type} · ${FIGURE_KIND_LABEL[usMortgage.figure_kind] || usMortgage.figure_kind}`, usMortgage.source_name, usMortgage.observed_at, ratePath(usMortgage), quoteFreshness(snapshots.mortgages, usMortgage).notice) : ''}
    ${usdEur ? glanceCard('US dollar / euro', formatRate(usdEur.rate), `1 ${usdEur.base} = ${formatRate(usdEur.rate)} ${usdEur.quote}`, usdEur.source_name, usdEur.observed_at, ratePath(usdEur), quoteFreshness(snapshots.fx, usdEur).notice) : ''}
    ${usInflation ? glanceCard('US inflation', usInflation.unit === 'percent' ? formatPercent(usInflation.value) : formatRate(usInflation.value), `Headline CPI, year over year · ${usInflation.period}`, usInflation.source_name, usInflation.observed_at, ratePath(usInflation), quoteFreshness(snapshots.inflation, usInflation).notice) : ''}
    ${usCost ? glanceCard('Dollar worth', 'Enter an amount', 'See what your US dollars are worth in purchasing power in each country. A national comparison, not a personal budget.', '', '', '/dollar') : ''}
  </section>`;

  const resultNote = q
    ? matchCount
      ? `<p class="note" id="search-status" role="status" aria-live="polite">Showing official rates that match “${esc(q)}”. Countries and currencies are listed without ranking one above another.</p>`
      : `<p class="note" id="search-status" role="status" aria-live="polite">No official rates matched “${esc(q)}”. PriceMCP does not invent missing rates.</p>`
    : `<p class="note" id="search-status" role="status" aria-live="polite">Official published figures from central banks and statistics agencies. Each rate keeps its source and date. This is general information, not personal financial advice.</p>`;
  const sharePath = context.path || (q ? `/?q=${encodeURIComponent(q)}` : '/');

  return `<!doctype html><html lang="en"><head>${consumerHead({ title: CONSUMER_PRODUCT_TITLE, description: CONSUMER_PRODUCT_DESCRIPTION, path: sharePath, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="#favorites">Favorites</a><a href="/countries">Countries</a><a href="/guide">Labels</a><a href="#mortgages">Mortgages</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="#currencies">Currencies</a><a href="/convert">Convert</a><a href="#inflation">Inflation</a><a href="#cost-of-living">Cost of living</a><a href="/dollar">Dollar worth</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<section class="hero"><p class="kicker">Worldwide official rates</p><h1>Look up the rates that shape everyday money.</h1><p class="lead">Search a country or currency to compare mortgage rates, exchange rates, inflation, and what one US dollar is worth in purchasing power. Every figure shows its date and source.</p>
<form class="search" action="/" method="get" role="search"><label class="visually-hidden" for="rate-search">Search a country or currency</label><input id="rate-search" name="q" value="${esc(q)}" placeholder="Country or currency, like yen or Japan" autocomplete="off"><button type="submit">Search</button></form>
<nav class="chips" aria-label="Jump to a rate type"><a class="chip" href="#favorites">Favorites</a><a class="chip" href="/countries">Browse countries</a><a class="chip" href="#mortgages">Mortgage rates</a><a class="chip" href="/compare">Compare countries</a><a class="chip" href="/payment">Mortgage payment</a><a class="chip" href="#currencies">Exchange rates</a><a class="chip" href="/convert">Convert currency</a><a class="chip" href="#inflation">Inflation</a><a class="chip" href="#cost-of-living">Cost of living</a><a class="chip" href="/dollar">What a dollar is worth</a><a class="chip" href="/guide">What the labels mean</a></nav>
${resultNote}${countryLinks}${ratesFreshnessBanner([snapshots.fx, snapshots.mortgages, snapshots.inflation, snapshots.costOfLiving])}${glance}${favoritesHomeSection()}${sharePanel(sharePath, 'Share these rates', 'Anyone with this link can open the same official figures, with source and date.', context.origin)}</section>
<div id="results">
${section('mortgages', 'Mortgage rates', 'These are published housing-loan figures, labeled by term, whether they are fixed or variable, and whether they are a national average, survey, or posted rate. They are not central-bank policy rates and not a personal mortgage offer. Read <a href="/guide#mortgages">what these labels mean</a>. To estimate a monthly payment with a selected country’s stored rate, open <a href="/payment">the mortgage payment calculator</a>.', mortgageCards, mortgageEmpty, 'Browse all mortgage rates by country', Boolean(q))}
${section('currencies', 'Exchange rates', q ? 'Published currency quotes from official sources. Pairs are listed without ranking one source above another. Read <a href="/guide#exchange">what these labels mean</a>. To convert an amount, open <a href="/convert">the currency converter</a>.' : 'US dollar quotes are shown here so you can see common conversions quickly. Search a currency to see other published pairs. Sources are listed without ranking one above another. Read <a href="/guide#exchange">what these labels mean</a>. To convert an amount with a stored rate, open <a href="/convert">the currency converter</a>.', fxCards, fxEmpty, 'Browse US dollar exchange rates', Boolean(q))}
${section('inflation', 'Inflation', 'Each figure is labeled by what it measures, such as headline CPI year over year or an annual average, and the period it covers. Read <a href="/guide#inflation">what these labels mean</a>.', inflationCards, inflationEmpty, 'Browse inflation by country', Boolean(q))}
${section('cost-of-living', 'Cost of living', 'For each country, this shows what one US dollar is worth in purchasing power, using a stated purchasing-power price level and year. It is a national comparison, not a precise personal budget. Read <a href="/guide#cost-of-living">what these labels mean</a>. To enter your own dollar amount and browse every country, open <a href="/dollar">what a dollar is worth</a>.', costCards, costEmpty, 'Browse cost of living by country', Boolean(q))}
</div>
</main>
<footer class="footer">PriceMCP shows official published rates with source, date, and terms. Figures can differ by product, period, and country. Read <a href="/guide">what the rate labels mean</a>. Confirm details with the original source before making a decision. AI agents can still use the same data through <a href="/mcp">MCP</a> and the <a href="/developer">developer console</a>. The earlier Apple price pages remain at <a href="/apple">/apple</a> and <a href="/cheap-apples">Cheap Apples</a>.</footer>
<script>
(()=>{
  const form=document.querySelector('.search'),input=form&&form.querySelector('input[name=q]'),cards=[...document.querySelectorAll('.rate-card')],status=document.getElementById('search-status');
  if(!form||!input)return;
  ${ratesSearchClientHelpers}
  const apply=()=>{const query=input.value.trim();let visible=0;cards.forEach(card=>{const usdOnly=!query&&card.dataset.kind==='fx'&&card.dataset.usd!=='1';const show=!usdOnly&&matches(card.dataset.search||'',query);card.hidden=!show;if(show)visible++});document.querySelectorAll('details.browse').forEach(details=>{details.open=Boolean(query)});const glance=document.querySelector('.glance');if(glance)glance.hidden=Boolean(query);document.querySelectorAll('.rates-section').forEach(section=>{const sectionCards=[...section.querySelectorAll('.rate-card')],empty=section.querySelector('.live-empty');if(empty)empty.hidden=!(query&&sectionCards.length&&sectionCards.every(card=>card.hidden));});if(status)status.textContent=query?(visible?('Showing '+visible+' official rate'+(visible===1?'':'s')+' that match “'+query+'”. Countries and currencies are listed without ranking one above another.'):('No official rates matched “'+query+'”. PriceMCP does not invent missing rates.')):'';};
  input.addEventListener('input',apply);
  const openTarget=()=>{const id=location.hash.slice(1);const section=id&&document.getElementById(id);const details=section&&section.querySelector('details.browse');if(details)details.open=true};
  document.querySelectorAll('a[href^="#"]').forEach(link=>link.addEventListener('click',()=>{const id=link.getAttribute('href').slice(1);const section=document.getElementById(id);const details=section&&section.querySelector('details.browse');if(details)details.open=true}));
  openTarget();
})();
</script>
<script type="application/json" id="favorites-catalog">${favoritesCatalogJson(favoritesCatalog(snapshots))}</script>
${favoritesClientScript}
${shareClientScript}
${scrollToResultsScript}
${webMcpClientScript}
</body></html>`;
}
