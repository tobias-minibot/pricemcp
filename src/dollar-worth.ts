import { webMcpClientScript } from './webmcp.js';
import { costOfLivingQuotes, type CostOfLivingQuote, type RatesSnapshot } from './rates.js';
import { favoritesClientScript, favoritesCss, followButton, followRow } from './favorites.js';
import { freshnessCss, quoteFreshnessHtml, snapshotFreshnessHtml } from './rates-freshness-html.js';
import { ratePath } from './rate-history.js';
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

export const DEFAULT_USD_AMOUNT = 1;
export const MAX_USD_AMOUNT = 1_000_000_000;
export const DOLLAR_SORTS = ['name', 'name-desc', 'worth-desc', 'worth-asc'] as const;
export type DollarSort = (typeof DOLLAR_SORTS)[number];

export interface DollarWorthQuery {
  amount?: string;
  q?: string;
  sort?: string;
}

export interface ParsedUsdAmount {
  amount: number;
  raw: string;
  valid: boolean;
  error: string | null;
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

const COUNTRY_CURRENCY: Record<string, string> = {
  AD: 'EUR', AE: 'AED', AF: 'AFN', AG: 'XCD', AL: 'ALL', AM: 'AMD', AO: 'AOA', AR: 'ARS', AT: 'EUR', AU: 'AUD',
  AZ: 'AZN', BA: 'BAM', BB: 'BBD', BD: 'BDT', BE: 'EUR', BF: 'XOF', BG: 'BGN', BH: 'BHD', BI: 'BIF', BJ: 'XOF',
  BN: 'BND', BO: 'BOB', BR: 'BRL', BS: 'BSD', BT: 'BTN', BW: 'BWP', BY: 'BYN', BZ: 'BZD', CA: 'CAD', CD: 'CDF',
  CF: 'XAF', CG: 'XAF', CH: 'CHF', CI: 'XOF', CL: 'CLP', CM: 'XAF', CN: 'CNY', CO: 'COP', CR: 'CRC', CU: 'CUP',
  CV: 'CVE', CY: 'EUR', CZ: 'CZK', DE: 'EUR', DJ: 'DJF', DK: 'DKK', DM: 'XCD', DO: 'DOP', DZ: 'DZD', EC: 'USD',
  EE: 'EUR', EG: 'EGP', ER: 'ERN', ES: 'EUR', ET: 'ETB', FI: 'EUR', FJ: 'FJD', FM: 'USD', FR: 'EUR', GA: 'XAF',
  GB: 'GBP', GD: 'XCD', GE: 'GEL', GH: 'GHS', GM: 'GMD', GN: 'GNF', GQ: 'XAF', GR: 'EUR', GT: 'GTQ', GW: 'XOF',
  GY: 'GYD', HK: 'HKD', HN: 'HNL', HR: 'EUR', HT: 'HTG', HU: 'HUF', ID: 'IDR', IE: 'EUR', IL: 'ILS', IN: 'INR',
  IQ: 'IQD', IR: 'IRR', IS: 'ISK', IT: 'EUR', JM: 'JMD', JO: 'JOD', JP: 'JPY', KE: 'KES', KG: 'KGS', KH: 'KHR',
  KM: 'KMF', KN: 'XCD', KR: 'KRW', KW: 'KWD', KZ: 'KZT', LA: 'LAK', LB: 'LBP', LC: 'XCD', LK: 'LKR', LR: 'LRD',
  LS: 'LSL', LT: 'EUR', LU: 'EUR', LV: 'EUR', LY: 'LYD', MA: 'MAD', MD: 'MDL', ME: 'EUR', MG: 'MGA', MK: 'MKD',
  ML: 'XOF', MM: 'MMK', MN: 'MNT', MO: 'MOP', MR: 'MRU', MT: 'EUR', MU: 'MUR', MV: 'MVR', MW: 'MWK', MX: 'MXN',
  MY: 'MYR', MZ: 'MZN', NA: 'NAD', NE: 'XOF', NG: 'NGN', NI: 'NIO', NL: 'EUR', NO: 'NOK', NP: 'NPR', NZ: 'NZD',
  OM: 'OMR', PA: 'PAB', PE: 'PEN', PG: 'PGK', PH: 'PHP', PK: 'PKR', PL: 'PLN', PT: 'EUR', PY: 'PYG', QA: 'QAR',
  RO: 'RON', RS: 'RSD', RU: 'RUB', RW: 'RWF', SA: 'SAR', SB: 'SBD', SC: 'SCR', SD: 'SDG', SE: 'SEK', SG: 'SGD',
  SI: 'EUR', SK: 'EUR', SL: 'SLE', SN: 'XOF', SO: 'SOS', SR: 'SRD', SS: 'SSP', ST: 'STN', SV: 'USD', SY: 'SYP',
  SZ: 'SZL', TD: 'XAF', TG: 'XOF', TH: 'THB', TJ: 'TJS', TL: 'USD', TM: 'TMT', TN: 'TND', TO: 'TOP', TR: 'TRY',
  TT: 'TTD', TW: 'TWD', TZ: 'TZS', UA: 'UAH', UG: 'UGX', US: 'USD', UY: 'UYU', UZ: 'UZS', VC: 'XCD', VE: 'VES',
  VN: 'VND', VU: 'VUV', WS: 'WST', YE: 'YER', ZA: 'ZAR', ZM: 'ZMW', ZW: 'ZWG', EA: 'EUR', EU: 'EUR'
};

const CURRENCY_NAMES: Record<string, string> = {
  AED: 'UAE dirham', AUD: 'Australian dollar', BRL: 'Brazilian real', CAD: 'Canadian dollar', CHF: 'Swiss franc',
  CNY: 'Chinese yuan', EUR: 'euro', GBP: 'British pound', INR: 'Indian rupee', JPY: 'Japanese yen', KRW: 'South Korean won',
  MXN: 'Mexican peso', USD: 'US dollar', ZAR: 'South African rand'
};

const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'date unknown';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

export const formatUsd = (value: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);

export function parseUsdAmount(raw: unknown): ParsedUsdAmount {
  const text = String(raw ?? '').trim();
  if (!text) return { amount: DEFAULT_USD_AMOUNT, raw: '', valid: true, error: null };
  const cleaned = text.replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return { amount: DEFAULT_USD_AMOUNT, raw: text, valid: false, error: 'Enter a dollar amount greater than zero, such as 100.' };
  }
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { amount: DEFAULT_USD_AMOUNT, raw: text, valid: false, error: 'Enter a dollar amount greater than zero, such as 100.' };
  }
  if (amount > MAX_USD_AMOUNT) {
    return { amount: DEFAULT_USD_AMOUNT, raw: text, valid: false, error: 'Enter a dollar amount of 1 billion or less.' };
  }
  return { amount, raw: text, valid: true, error: null };
}

export function parseDollarSort(raw: unknown): DollarSort {
  const value = String(raw ?? '').trim();
  return (DOLLAR_SORTS as readonly string[]).includes(value) ? value as DollarSort : 'name';
}

export function purchasingPowerWorth(amount: number, usdPurchasingPower: number) {
  return amount * usdPurchasingPower;
}

const matchesQuery = (haystack: string, query: string) => {
  const q = normalize(query);
  if (!q) return true;
  const text = normalize(haystack);
  if (q.length <= 3) {
    const tokens = text.split(/[^a-z0-9]+/).filter(Boolean);
    return tokens.includes(q);
  }
  return text.includes(q);
};

const countrySearchText = (quote: CostOfLivingQuote) => {
  const currency = COUNTRY_CURRENCY[quote.country] || '';
  return [quote.country, quote.country_name, currency, CURRENCY_NAMES[currency] || '', quote.measure, quote.period, quote.source_name, 'purchasing power', 'cost of living'].join(' ');
};

const compareQuotes = (sort: DollarSort, amount: number) => (a: CostOfLivingQuote, b: CostOfLivingQuote) => {
  const worthA = purchasingPowerWorth(amount, a.usd_purchasing_power);
  const worthB = purchasingPowerWorth(amount, b.usd_purchasing_power);
  if (sort === 'name-desc') return b.country_name.localeCompare(a.country_name) || a.source.localeCompare(b.source) || a.period.localeCompare(b.period);
  if (sort === 'worth-desc') return worthB - worthA || a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source);
  if (sort === 'worth-asc') return worthA - worthB || a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source);
  return a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source) || a.period.localeCompare(b.period);
};

const sourceLine = (quote: CostOfLivingQuote) => {
  const safe = safeSourceUrl(quote.source_url);
  return `<p class="meta">${sourceAnchor(quote.source_name, safe)} · ${esc(formatDate(quote.observed_at))} · year ${esc(quote.period)}</p>`;
};

const sortLabel: Record<DollarSort, string> = {
  name: 'Country name, A to Z',
  'name-desc': 'Country name, Z to A',
  'worth-desc': 'Purchasing power, high to low',
  'worth-asc': 'Purchasing power, low to high'
};

const shortMeasure = (measure: string) => measure.split('. One US dollar is worth')[0] || measure;

function quoteBody(quote: CostOfLivingQuote, amount: number, showWorth: boolean, snapshot: RatesSnapshot) {
  const worth = purchasingPowerWorth(amount, quote.usd_purchasing_power);
  return `<div class="quote-row" data-ppp="${esc(String(quote.usd_purchasing_power))}">
    <div class="rate-top">
      <div>
        <p class="product worth-label">${showWorth ? `${esc(formatUsd(amount))} is worth this much here in purchasing power` : 'Enter a valid dollar amount to see the purchasing-power value'}</p>
      </div>
      <p class="figure worth">${showWorth ? esc(formatUsd(worth)) : '—'}</p>
    </div>
    <p class="label">Year ${esc(quote.period)} · purchasing-power comparison with the United States</p>
    <p class="measure">${esc(shortMeasure(quote.measure))}</p>
    ${sourceLine(quote)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="history-link"><a href="${esc(ratePath(quote))}">Open a shareable link for this figure</a></p>
  </div>`;
}

function quoteCard(quote: CostOfLivingQuote, amount: number, showWorth: boolean, snapshot: RatesSnapshot) {
  const search = countrySearchText(quote);
  return `<article class="rate-card" data-search="${esc(search)}" data-country="${esc(quote.country_name)}" data-code="${esc(quote.country)}" data-source="${esc(quote.source)}" data-follow-kind="country" data-name="${esc(quote.country_name)}">
    <h2 class="place">${esc(quote.country_name)}</h2>
    ${quoteBody(quote, amount, showWorth, snapshot)}
    ${followRow(followButton('country', quote.country, quote.country_name))}
  </article>`;
}

function countryCard(quotes: CostOfLivingQuote[], amount: number, showWorth: boolean, snapshot: RatesSnapshot) {
  const first = quotes[0]!;
  const search = quotes.map((quote) => countrySearchText(quote)).join(' ');
  return `<article class="rate-card" data-search="${esc(search)}" data-country="${esc(first.country_name)}" data-code="${esc(first.country)}" data-source="${esc(quotes.map((quote) => quote.source).join(' '))}" data-follow-kind="country" data-name="${esc(first.country_name)}">
    <h2 class="place">${esc(first.country_name)}</h2>
    ${quotes.map((quote) => quoteBody(quote, amount, showWorth, snapshot)).join('')}
    ${followRow(followButton('country', first.country, first.country_name))}
  </article>`;
}

const groupByCountry = (quotes: CostOfLivingQuote[]) => {
  const groups = new Map<string, CostOfLivingQuote[]>();
  for (const quote of quotes) {
    const list = groups.get(quote.country) || [];
    list.push(quote);
    groups.set(quote.country, list);
  }
  return [...groups.values()];
};

const css = `
:root{--ink:#1d2433;--muted:#5d6778;--line:#e4ddd2;--paper:#fffaf3;--bg:#f3eee6;--teal:#0f6e6b;--teal-dark:#0b4f4d;--card:#fffdf9}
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
.lead,.explain p,.note{margin:0;color:var(--muted);font-size:16px;line-height:1.45;max-width:46rem}
.explain{margin:12px 0 0;padding:14px 16px;background:var(--paper);border:1px solid var(--line);border-radius:18px}
.explain h2{font-family:Georgia,"Iowan Old Style",serif;font-size:20px;margin:0 0 6px}
.explain p+p{margin-top:8px}
.amount-form,.tools{display:flex;gap:8px;margin:12px 0 8px;padding:8px;background:var(--paper);border:1px solid var(--line);border-radius:18px;box-shadow:0 10px 28px #1d243314}
.amount-form label,.tools label{display:flex;flex-direction:column;gap:6px;flex:1;min-width:0;padding:8px 10px;font-size:13px;font-weight:800;color:var(--teal-dark)}
.amount-form input,.tools input,.tools select{border:1px solid var(--line);background:#fff;border-radius:10px;padding:10px 12px;font-size:16px;color:var(--ink);min-width:0;min-height:44px}
.amount-form input:focus,.tools input:focus,.tools select:focus{outline:0}
.amount-form:focus-within,.tools:focus-within{outline:3px solid #0f6e6b55;outline-offset:2px}
.amount-form button,.tools button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:0 18px;font-weight:800;min-height:48px;cursor:pointer;align-self:stretch;white-space:nowrap}
.tools{flex-wrap:wrap;box-shadow:none}
.note{font-size:14px;margin:8px 0 0}
.error{margin:10px 0 0;padding:12px 14px;border-radius:14px;background:#f8e6dc;color:#7a3414;font-weight:700;scroll-margin-top:84px}
.rate-list{display:grid;gap:10px;margin-top:12px;scroll-margin-top:84px} .rate-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.rate-card[hidden]{display:none} .quote-row{padding-top:12px;margin-top:12px;border-top:1px solid var(--line)} .quote-row:first-of-type{border-top:0;margin-top:8px;padding-top:0}
.rate-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.place{margin:0;font-weight:800;font-size:18px} h2.place{font-size:18px} .product{margin:4px 0 0;color:var(--muted);font-size:14px}
.history-link{margin:10px 0 0;font-size:14px;font-weight:750}
.figure{margin:0;font-size:28px;font-weight:850;letter-spacing:-.04em;white-space:nowrap}
.label{margin:12px 0 0;font-size:13px;font-weight:800;color:var(--teal-dark)}
.measure,.meta{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45} .meta a{font-weight:750}
.empty{padding:18px;border:1px dashed #c9c0b2;border-radius:16px;color:var(--muted);background:#fffaf3}.empty[hidden]{display:none}
.footer{max-width:1080px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
${favoritesCss}
${freshnessCss}
${consumerA11yCss}
${consumerNavCss}
@media(max-width:640px){.top-inner{padding:10px 14px;align-items:flex-start;flex-direction:column}.wrap{padding-top:10px}h1{font-size:26px}.kicker,.lead{display:none}.amount-form{flex-wrap:nowrap}.tools{flex-direction:column}.amount-form label,.tools label{flex:1 1 auto}.amount-form button{width:auto;min-width:108px}.tools button{width:100%}.figure{font-size:24px}.explain{padding:12px}.explain h2{font-size:18px}}
`;

export function dollarWorthPage(snapshot: RatesSnapshot, query: DollarWorthQuery = {}, context: ConsumerPageContext = {}) {
  const parsed = parseUsdAmount(query.amount);
  const q = String(query.q ?? '').trim();
  const sort = parseDollarSort(query.sort);
  const quotes = costOfLivingQuotes(snapshot)
    .slice()
    .sort(compareQuotes(sort, parsed.valid ? parsed.amount : DEFAULT_USD_AMOUNT));
  const hits = quotes.filter((quote) => matchesQuery(countrySearchText(quote), q));
  const years = [...new Set(quotes.map((quote) => quote.period))].sort();
  const yearText = years.length === 1 ? years[0]! : years.length ? `${years[0]} to ${years.at(-1)}` : '';
  const amountValue = parsed.valid ? String(parsed.amount) : parsed.raw;
  const grouped = sort === 'name' || sort === 'name-desc';
  const cards = grouped
    ? groupByCountry(hits).map((quotes) => countryCard(quotes, parsed.amount, parsed.valid, snapshot)).join('')
    : hits.map((quote) => quoteCard(quote, parsed.amount, parsed.valid, snapshot)).join('');
  const empty = quotes.length
    ? `<div class="empty">No countries matched “${esc(q)}”.</div>`
    : `<div class="empty">No official cost-of-living snapshot is available right now. PriceMCP does not invent missing figures.</div>`;
  const browseNote = sort === 'name' || sort === 'name-desc'
    ? 'Countries are listed by name. Figures from different sources stay together for each country. No country or source is ranked above another.'
    : `You chose to sort by ${sortLabel[sort].toLowerCase()}. This is a browse order, not a ranking of countries or sources.`;
  const resultNote = parsed.valid
    ? `<p class="note" id="result-status" role="status" aria-live="polite">${esc(formatUsd(parsed.amount))} in each country, using official purchasing-power figures${yearText ? ` from ${esc(yearText)}` : ''}. ${esc(browseNote)}</p>`
    : `<p class="note" id="result-status" role="status" aria-live="polite">${esc(browseNote)}</p>`;
  const sharePath = context.path || '/dollar';
  const exampleAmount = parsed.valid ? parsed.amount : DEFAULT_USD_AMOUNT;
  const exampleWorth = exampleAmount * 1.45;

  return `<!doctype html><html lang="en"><head>${consumerHead({ title: 'What a dollar is worth — PriceMCP', description: 'Enter a US dollar amount and see what it is worth in purchasing power in each country. Every figure keeps its source, year, and measure.', path: sharePath, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="/">Rates</a><a href="/#favorites">Favorites</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="/convert">Convert</a><a href="/dollar">Dollar worth</a><a href="/#cost-of-living">Cost of living</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<section class="hero">
<p class="kicker">Purchasing power by country</p>
<h1>See what your dollars are worth around the world.</h1>
<p class="lead">Enter an amount in US dollars. For each country, this shows what that amount is worth in purchasing power, using official price levels.</p>
<form class="amount-form" action="/dollar" method="get">
<label>Amount in US dollars<input name="amount" inputmode="decimal" value="${esc(amountValue || String(DEFAULT_USD_AMOUNT))}" aria-label="Amount in US dollars" autocomplete="off"></label>
<input type="hidden" name="q" value="${esc(q)}">
<input type="hidden" name="sort" value="${esc(sort)}">
<button type="submit">Show worth</button>
</form>
${parsed.valid ? '' : `<p class="error" id="amount-error" role="alert">${esc(parsed.error)}</p>`}
${snapshotFreshnessHtml(snapshot)}
<form class="tools" action="/dollar" method="get">
<label>Find a country<input name="q" value="${esc(q)}" placeholder="Search a country, like Japan" aria-label="Search a country" autocomplete="off"></label>
<label>Sort countries<select name="sort" aria-label="Sort countries">
<option value="name"${sort === 'name' ? ' selected' : ''}>Country name, A to Z</option>
<option value="name-desc"${sort === 'name-desc' ? ' selected' : ''}>Country name, Z to A</option>
<option value="worth-desc"${sort === 'worth-desc' ? ' selected' : ''}>Purchasing power, high to low</option>
<option value="worth-asc"${sort === 'worth-asc' ? ' selected' : ''}>Purchasing power, low to high</option>
</select></label>
<input type="hidden" name="amount" value="${esc(parsed.valid ? String(parsed.amount) : amountValue)}">
<button type="submit">Browse</button>
</form>
<div class="explain">
<h2>What this number means</h2>
<p>If one US dollar is worth $1.45 of purchasing power in a country, then ${esc(formatUsd(exampleAmount))} is worth ${esc(formatUsd(exampleWorth))} there compared with the United States. This is not a currency conversion. Each figure uses a purchasing-power parity price level for the year on that card${yearText ? `, from official data for ${esc(yearText)}` : ''}. It is a national comparison, not a precise personal budget, and not financial advice.</p>
</div>
${resultNote}
${sharePanel(sharePath, 'Share this page', 'Anyone with this link can open the same purchasing-power figures, with source, year, and measure.', context.origin)}
</section>
<div class="rate-list" id="results">${cards || empty}<div class="empty live-empty" hidden>No countries match that search.</div></div>
</main>
<footer class="footer">PriceMCP shows official published purchasing-power figures with source, year, and terms. Confirm details with the original source before making a decision. This is general information, not personal financial advice. Back to <a href="/">worldwide rates</a>.</footer>
<script>
(()=>{
  const amountInput=document.querySelector('.amount-form input[name=amount]');
  const hiddenAmount=document.querySelector('.tools input[name=amount]');
  const searchInput=document.querySelector('.tools input[name=q]');
  const sortSelect=document.querySelector('.tools select[name=sort]');
  const toolsForm=document.querySelector('.tools');
  const cards=[...document.querySelectorAll('.rate-card')];
  const status=document.getElementById('result-status');
  const format=value=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(value);
  const parseAmount=raw=>{const cleaned=String(raw||'').trim().replace(/[$,\\s]/g,'');if(!cleaned)return 1;if(!/^\\d+(\\.\\d+)?$/.test(cleaned))return null;const amount=Number(cleaned);return Number.isFinite(amount)&&amount>0&&amount<=1e9?amount:null};
  const normalize=value=>String(value||'').normalize('NFKD').replace(/\\p{M}/gu,'').toLowerCase().trim();
  const matches=(haystack,query)=>{const q=normalize(query);if(!q)return true;const text=normalize(haystack);if(q.length<=3)return text.split(/[^a-z0-9]+/).filter(Boolean).includes(q);return text.includes(q)};
  const apply=()=>{
    const amount=parseAmount(amountInput&&amountInput.value);
    if(hiddenAmount&&amountInput)hiddenAmount.value=amountInput.value;
    const query=searchInput?searchInput.value.trim():'';
    let visible=0;
    cards.forEach(card=>{
      const show=matches(card.dataset.search||'',query);
      card.hidden=!show;
      if(show)visible++;
      card.querySelectorAll('.quote-row').forEach(row=>{
        const figure=row.querySelector('.worth');
        const label=row.querySelector('.worth-label');
        const ppp=Number(row.dataset.ppp);
        if(figure&&label&&Number.isFinite(ppp)){
          if(amount==null){figure.textContent='—';label.textContent='Enter a valid dollar amount to see the purchasing-power value'}
          else{figure.textContent=format(amount*ppp);label.textContent=format(amount)+' is worth this much here in purchasing power'}
        }
      });
    });
    const empty=document.querySelector('.live-empty');
    if(empty)empty.hidden=!(query&&cards.length&&cards.every(card=>card.hidden));
    if(status&&amount!=null)status.textContent=format(amount)+' in each country, using official purchasing-power figures. Countries stay easy to browse and sort.';
  };
  if(amountInput)amountInput.addEventListener('input',apply);
  if(searchInput)searchInput.addEventListener('input',apply);
  if(sortSelect&&toolsForm)sortSelect.addEventListener('change',()=>toolsForm.submit());
  const amountError=document.getElementById('amount-error');
  if(amountError)amountError.scrollIntoView({block:'center'});
})();
</script>
${favoritesClientScript}
${shareClientScript}
${scrollToResultsScript}
${webMcpClientScript}
</body></html>`;
}
