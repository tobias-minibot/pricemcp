import { webMcpClientScript } from './webmcp.js';
import { exchangeQuotes, isIsoCurrency, type ExchangeRateQuote, type RatesSnapshot } from './rates.js';
import { favoritesClientScript, favoritesCss, followButton, followRow } from './favorites.js';
import { freshnessCss, quoteFreshnessHtml, snapshotFreshnessHtml } from './rates-freshness-html.js';
import { ratePath } from './rate-history.js';
import { countriesUsingCurrency } from './rates-search.js';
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

export const DEFAULT_CONVERT_AMOUNT = 100;
export const DEFAULT_FROM_CURRENCY = 'USD';
export const DEFAULT_TO_CURRENCY = 'EUR';
export const MAX_CONVERT_AMOUNT = 1_000_000_000;

export interface ConvertQuery {
  amount?: string;
  from?: string;
  to?: string;
}

export interface ParsedConvertAmount {
  amount: number;
  raw: string;
  valid: boolean;
  error: string | null;
}

export interface ParsedCurrency {
  code: string;
  raw: string;
  valid: boolean;
  error: string | null;
}

export interface ConversionResult {
  quote: ExchangeRateQuote;
  from: string;
  to: string;
  amount: number;
  converted: number;
  unit_rate: number;
  inverted: boolean;
}

export interface ConvertCountry {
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

const CURRENCY_NAMES: Record<string, string> = {
  AED: 'UAE dirham', AFN: 'Afghan afghani', ALL: 'Albanian lek', AMD: 'Armenian dram', AOA: 'Angolan kwanza',
  ARS: 'Argentine peso', AUD: 'Australian dollar', AWG: 'Aruban florin', AZN: 'Azerbaijani manat', BAM: 'Bosnia and Herzegovina convertible mark',
  BBD: 'Barbadian dollar', BDT: 'Bangladeshi taka', BGN: 'Bulgarian lev', BHD: 'Bahraini dinar', BIF: 'Burundian franc',
  BND: 'Brunei dollar', BOB: 'Bolivian boliviano', BRL: 'Brazilian real', BSD: 'Bahamian dollar', BTN: 'Bhutanese ngultrum',
  BWP: 'Botswana pula', BYN: 'Belarusian ruble', BZD: 'Belize dollar', CAD: 'Canadian dollar', CDF: 'Congolese franc',
  CHF: 'Swiss franc', CLP: 'Chilean peso', CNY: 'Chinese yuan', COP: 'Colombian peso', CRC: 'Costa Rican colon',
  CUP: 'Cuban peso', CVE: 'Cape Verdean escudo', CZK: 'Czech koruna', DJF: 'Djiboutian franc', DKK: 'Danish krone',
  DOP: 'Dominican peso', DZD: 'Algerian dinar', EGP: 'Egyptian pound', ERN: 'Eritrean nakfa', ETB: 'Ethiopian birr',
  EUR: 'euro', FJD: 'Fijian dollar', GBP: 'British pound', GEL: 'Georgian lari', GHS: 'Ghanaian cedi', GIP: 'Gibraltar pound',
  GMD: 'Gambian dalasi', GNF: 'Guinean franc', GTQ: 'Guatemalan quetzal', GYD: 'Guyanese dollar', HKD: 'Hong Kong dollar',
  HNL: 'Honduran lempira', HTG: 'Haitian gourde', HUF: 'Hungarian forint', IDR: 'Indonesian rupiah', ILS: 'Israeli shekel',
  INR: 'Indian rupee', IQD: 'Iraqi dinar', IRR: 'Iranian rial', ISK: 'Icelandic krona', JMD: 'Jamaican dollar',
  JOD: 'Jordanian dinar', JPY: 'Japanese yen', KES: 'Kenyan shilling', KGS: 'Kyrgyzstani som', KHR: 'Cambodian riel',
  KMF: 'Comorian franc', KRW: 'South Korean won', KWD: 'Kuwaiti dinar', KZT: 'Kazakhstani tenge', LAK: 'Lao kip',
  LBP: 'Lebanese pound', LKR: 'Sri Lankan rupee', LRD: 'Liberian dollar', LSL: 'Lesotho loti', LYD: 'Libyan dinar',
  MAD: 'Moroccan dirham', MDL: 'Moldovan leu', MGA: 'Malagasy ariary', MKD: 'Macedonian denar', MMK: 'Myanmar kyat',
  MNT: 'Mongolian tugrik', MOP: 'Macanese pataca', MRU: 'Mauritanian ouguiya', MUR: 'Mauritian rupee', MVR: 'Maldivian rufiyaa',
  MWK: 'Malawian kwacha', MXN: 'Mexican peso', MYR: 'Malaysian ringgit', MZN: 'Mozambican metical', NAD: 'Namibian dollar',
  NGN: 'Nigerian naira', NIO: 'Nicaraguan cordoba', NOK: 'Norwegian krone', NPR: 'Nepalese rupee', NZD: 'New Zealand dollar',
  OMR: 'Omani rial', PAB: 'Panamanian balboa', PEN: 'Peruvian sol', PGK: 'Papua New Guinean kina', PHP: 'Philippine peso',
  PKR: 'Pakistani rupee', PLN: 'Polish zloty', PYG: 'Paraguayan guarani', QAR: 'Qatari riyal', RON: 'Romanian leu',
  RSD: 'Serbian dinar', RUB: 'Russian ruble', RWF: 'Rwandan franc', SAR: 'Saudi riyal', SBD: 'Solomon Islands dollar',
  SCR: 'Seychellois rupee', SDG: 'Sudanese pound', SEK: 'Swedish krona', SGD: 'Singapore dollar', SLE: 'Sierra Leonean leone',
  SOS: 'Somali shilling', SRD: 'Surinamese dollar', SSP: 'South Sudanese pound', STN: 'Sao Tome and Principe dobra',
  SVC: 'Salvadoran colon', SYP: 'Syrian pound', SZL: 'Swazi lilangeni', THB: 'Thai baht', TJS: 'Tajikistani somoni',
  TMT: 'Turkmenistani manat', TND: 'Tunisian dinar', TOP: 'Tongan paanga', TRY: 'Turkish lira', TTD: 'Trinidad and Tobago dollar',
  TWD: 'New Taiwan dollar', TZS: 'Tanzanian shilling', UAH: 'Ukrainian hryvnia', UGX: 'Ugandan shilling', USD: 'US dollar',
  UYU: 'Uruguayan peso', UZS: 'Uzbekistani som', VES: 'Venezuelan bolivar', VND: 'Vietnamese dong', VUV: 'Vanuatu vatu',
  WST: 'Samoan tala', XAF: 'Central African CFA franc', XCD: 'East Caribbean dollar', XCG: 'Caribbean guilder',
  XDR: 'IMF special drawing right', XOF: 'West African CFA franc', XPF: 'CFP franc', YER: 'Yemeni rial',
  ZAR: 'South African rand', ZMW: 'Zambian kwacha', ZWG: 'Zimbabwe gold'
};

export const currencyName = (code: string) => CURRENCY_NAMES[code] || code;

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'date unknown';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const formatRate = (value: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(value);

export function formatMoney(value: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)} ${currency}`;
  }
}

export function parseConvertAmount(raw: unknown): ParsedConvertAmount {
  const text = String(raw ?? '').trim();
  if (!text) return { amount: DEFAULT_CONVERT_AMOUNT, raw: '', valid: true, error: null };
  const cleaned = text.replace(/[,\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return { amount: DEFAULT_CONVERT_AMOUNT, raw: text, valid: false, error: 'Enter an amount greater than zero, such as 100.' };
  }
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { amount: DEFAULT_CONVERT_AMOUNT, raw: text, valid: false, error: 'Enter an amount greater than zero, such as 100.' };
  }
  if (amount > MAX_CONVERT_AMOUNT) {
    return { amount: DEFAULT_CONVERT_AMOUNT, raw: text, valid: false, error: 'Enter an amount of 1 billion or less.' };
  }
  return { amount, raw: text, valid: true, error: null };
}

export function parseCurrencyCode(raw: unknown, fallback: string, label: string): ParsedCurrency {
  const text = String(raw ?? '').trim();
  if (!text) return { code: fallback, raw: '', valid: true, error: null };
  const code = text.toUpperCase();
  if (!isIsoCurrency(code)) {
    return { code: fallback, raw: text, valid: false, error: `Choose a 3-letter ${label} currency code, such as USD.` };
  }
  return { code, raw: text, valid: true, error: null };
}

const coversPair = (quote: ExchangeRateQuote, from: string, to: string) =>
  (quote.base === from && quote.quote === to) || (quote.base === to && quote.quote === from);

export function latestStoredQuotesForPair(snapshot: RatesSnapshot, from: string, to: string): ExchangeRateQuote[] {
  if (from === to) return [];
  const latest = new Map<string, ExchangeRateQuote>();
  for (const quote of exchangeQuotes(snapshot)) {
    if (!coversPair(quote, from, to) || !(quote.rate > 0)) continue;
    const current = latest.get(quote.source);
    if (!current || quote.observed_at > current.observed_at || (quote.observed_at === current.observed_at && quote.collected_at > current.collected_at)) {
      latest.set(quote.source, quote);
    }
  }
  return [...latest.values()].sort((a, b) => a.source.localeCompare(b.source) || a.source_name.localeCompare(b.source_name));
}

export function convertWithStoredQuote(amount: number, from: string, to: string, quote: ExchangeRateQuote): ConversionResult | null {
  if (!(amount > 0) || !(quote.rate > 0) || !coversPair(quote, from, to) || from === to) return null;
  const inverted = quote.base === to && quote.quote === from;
  const converted = inverted ? amount / quote.rate : amount * quote.rate;
  const unit_rate = inverted ? 1 / quote.rate : quote.rate;
  if (!Number.isFinite(converted) || !Number.isFinite(unit_rate)) return null;
  return { quote, from, to, amount, converted, unit_rate, inverted };
}

export function convertWithLatestStoredRates(snapshot: RatesSnapshot, amount: number, from: string, to: string): ConversionResult[] {
  return latestStoredQuotesForPair(snapshot, from, to)
    .map((quote) => convertWithStoredQuote(amount, from, to, quote))
    .filter((result): result is ConversionResult => result !== null);
}

export function reverseConversion(result: ConversionResult): ConversionResult | null {
  if (!(result.converted > 0)) return null;
  return convertWithStoredQuote(result.converted, result.to, result.from, result.quote);
}

export function snapshotCurrencies(snapshot: RatesSnapshot): string[] {
  return [...new Set(exchangeQuotes(snapshot).flatMap((quote) => [quote.base, quote.quote]))].sort((a, b) => a.localeCompare(b));
}

const sourceLine = (quote: ExchangeRateQuote) => {
  const safe = safeSourceUrl(quote.source_url);
  const source = sourceAnchor(quote.source_name, safe);
  return `<p class="meta">${source} · ${esc(formatDate(quote.observed_at))}</p>`;
};

const optionList = (currencies: string[], selected: string) =>
  currencies.map((code) => `<option value="${esc(code)}"${code === selected ? ' selected' : ''}>${esc(code)} — ${esc(currencyName(code))}</option>`).join('');

const countryPath = (code: string) => `/country/${encodeURIComponent(code.trim().toUpperCase())}`;

const countriesAnchor = (code: string) => `countries-${code}`;

function conversionCountryLinks(from: string, to: string) {
  const codes = from === to ? [from] : [from, to];
  const links = codes.map((code) => `<a href="#${esc(countriesAnchor(code))}">Open countries that use the ${esc(currencyName(code))}</a>`).join(' · ');
  return `<p class="history-link">${links}</p>`;
}

function reverseConversionBlock(result: ConversionResult) {
  const reverse = reverseConversion(result);
  if (!reverse) {
    return `<div class="reverse" data-reverse-conversion>
      <p class="label">Reverse conversion</p>
      <p class="measure">No stored official quote is available for the reverse conversion from ${esc(result.to)} to ${esc(result.from)}. PriceMCP does not invent a missing rate.</p>
    </div>`;
  }
  const reverseUsed = `1 ${reverse.from} = ${formatRate(reverse.unit_rate)} ${reverse.to}`;
  const reverseNote = reverse.inverted
    ? `This reverse conversion uses the inverse of the same published ${esc(result.quote.base)} to ${esc(result.quote.quote)} quote. PriceMCP did not invent a new rate.`
    : `This reverse conversion uses the same published ${esc(result.quote.base)} to ${esc(result.quote.quote)} quote.`;
  return `<div class="reverse" data-reverse-conversion>
      <p class="label">Reverse conversion</p>
      <div class="rate-top">
        <div>
          <p class="place">${esc(formatMoney(result.converted, result.to))}</p>
          <p class="product">${esc(currencyName(result.to))} to ${esc(currencyName(result.from))}</p>
        </div>
        <p class="figure">${esc(formatMoney(reverse.converted, reverse.to))}</p>
      </div>
      <p class="measure">${esc(reverseUsed)}</p>
      <p class="measure">${reverseNote}</p>
      ${sourceLine(result.quote)}
    </div>`;
}

function conversionCard(result: ConversionResult, snapshot: RatesSnapshot) {
  const published = `1 ${result.quote.base} = ${formatRate(result.quote.rate)} ${result.quote.quote}`;
  const used = `1 ${result.from} = ${formatRate(result.unit_rate)} ${result.to}`;
  const inverseNote = result.inverted
    ? `<p class="measure">This conversion uses the inverse of the published ${esc(result.quote.base)} to ${esc(result.quote.quote)} rate. PriceMCP did not invent a new rate.</p>`
    : `<p class="measure">This conversion uses the published ${esc(result.quote.base)} to ${esc(result.quote.quote)} rate.</p>`;
  return `<article class="rate-card" data-source="${esc(result.quote.source)}">
    <div class="rate-top">
      <div>
        <p class="place">${esc(formatMoney(result.amount, result.from))}</p>
        <p class="product">${esc(currencyName(result.from))} to ${esc(currencyName(result.to))}</p>
      </div>
      <p class="figure">${esc(formatMoney(result.converted, result.to))}</p>
    </div>
    <p class="label">Latest stored rate from this source</p>
    <p class="measure">${esc(used)}</p>
    <p class="measure">Published quote: ${esc(published)}</p>
    ${inverseNote}
    <p class="measure">Official published exchange rate. This is a quoted conversion, not a bank’s customer price.</p>
    ${sourceLine(result.quote)}
    ${quoteFreshnessHtml(snapshot, result.quote)}
    <p class="meta">${esc(result.quote.terms)}</p>
    ${reverseConversionBlock(result)}
    <p class="history-link"><a href="${esc(ratePath(result.quote))}">Open a shareable link for this rate</a></p>
    ${conversionCountryLinks(result.from, result.to)}
  </article>`;
}

function countryChips(countries: ConvertCountry[], currency: string) {
  if (!countries.length) {
    return `<div class="empty">No stored country page uses the ${esc(currencyName(currency))} (${esc(currency)}). PriceMCP does not invent a missing country or a missing rate.</div>`;
  }
  return `<nav class="chips" aria-label="Countries that use the ${esc(currencyName(currency))}">${countries.map((country) => `<a class="chip" href="${esc(countryPath(country.code))}">${esc(country.name)}</a>`).join('')}</nav>`;
}

function currencyCountriesPanel(from: string, to: string, catalog: ConvertCountry[], conversionAvailable: boolean) {
  const codes = from === to ? [from] : [from, to];
  const groups = codes.map((code) => {
    const countries = countriesUsingCurrency(code, catalog);
    return `<div class="country-group" id="${esc(countriesAnchor(code))}">
      <h3>Countries that use the ${esc(currencyName(code))} (${esc(code)})</h3>
      ${countryChips(countries, code)}
    </div>`;
  }).join('');
  const conversionNote = conversionAvailable
    ? 'Each conversion above still shows the stored official rate, with its source and date.'
    : 'If this conversion has no stored official rate, PriceMCP does not invent one.';
  return `<section class="explain currency-countries" id="currency-countries" aria-labelledby="currency-countries-title">
    <h2 id="currency-countries-title">Countries that use these currencies</h2>
    <p>Open a country to see its mortgage rates, inflation, cost of living, and what one US dollar is worth there in purchasing power. Countries are listed without ranking one above another. ${conversionNote}</p>
    ${groups}
  </section>`;
}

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
.convert-form{display:grid;grid-template-columns:1.1fr 1fr 1fr auto;gap:8px;margin:12px 0 8px;padding:8px;background:var(--paper);border:1px solid var(--line);border-radius:18px;box-shadow:0 10px 28px #1d243314}
.convert-form label{display:flex;flex-direction:column;gap:6px;min-width:0;padding:8px 10px;font-size:13px;font-weight:800;color:var(--teal-dark)}
.convert-form input,.convert-form select{border:1px solid var(--line);background:#fff;border-radius:10px;padding:10px 12px;font-size:16px;color:var(--ink);min-width:0;width:100%;min-height:44px}
.convert-form input:focus,.convert-form select:focus{outline:0}
.convert-form:focus-within{outline:3px solid #0f6e6b55;outline-offset:2px}
.convert-form button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:0 18px;font-weight:800;min-height:48px;cursor:pointer;align-self:stretch;white-space:nowrap}
.swap{display:inline-flex;margin:4px 0 0;font-weight:800}
.note{font-size:14px;margin:8px 0 0}
.error{margin:10px 0 0;padding:12px 14px;border-radius:14px;background:#f8e6dc;color:#7a3414;font-weight:700;scroll-margin-top:84px}
.rate-list,#results{display:grid;gap:10px;margin-top:12px;scroll-margin-top:148px} .rate-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.rate-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.place{margin:0;font-weight:800;font-size:18px} .product{margin:4px 0 0;color:var(--muted);font-size:14px}
.figure{margin:0;font-size:28px;font-weight:850;letter-spacing:-.04em;white-space:nowrap}
.label{margin:12px 0 0;font-size:13px;font-weight:800;color:var(--teal-dark)}
.measure,.meta{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45} .meta a{font-weight:750}
.history-link{margin:10px 0 0;font-size:14px;font-weight:750}
.reverse{margin:14px 0 0;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--paper)}
.reverse .label{margin-top:0}
.reverse .figure{font-size:22px}
.chips{display:flex;gap:8px;flex-wrap:wrap;padding:10px 0 0} .chip{flex:0 0 auto;display:inline-flex;align-items:center;min-height:44px;border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:999px;padding:10px 14px;text-decoration:none;font-size:14px;font-weight:750}
.currency-countries{margin-top:16px} .currency-countries h3{font-size:16px;margin:14px 0 0} .country-group{scroll-margin-top:148px}
.empty{padding:18px;border:1px dashed #c9c0b2;border-radius:16px;color:var(--muted);background:#fffaf3}
.footer{max-width:1080px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
@media(max-width:800px){.convert-form{grid-template-columns:1fr 1fr}.convert-form button{grid-column:1/-1;width:100%}}
${favoritesCss}
${freshnessCss}
${consumerA11yCss}
${consumerNavCss}
@media(max-width:640px){.top-inner{padding:10px 14px;align-items:flex-start;flex-direction:column}.wrap{padding-top:10px}h1{font-size:26px}.convert-form{grid-template-columns:1fr}.figure{font-size:24px}.explain{padding:12px}.explain h2{font-size:18px}}
`;

export function currencyConvertPage(snapshot: RatesSnapshot, query: ConvertQuery = {}, context: ConsumerPageContext = {}, countries: ConvertCountry[] = []) {
  const amount = parseConvertAmount(query.amount);
  const from = parseCurrencyCode(query.from, DEFAULT_FROM_CURRENCY, 'from');
  const to = parseCurrencyCode(query.to, DEFAULT_TO_CURRENCY, 'to');
  const currencies = snapshotCurrencies(snapshot);
  const fromCode = from.code;
  const toCode = to.code;
  const fromKnown = !currencies.length || currencies.includes(from.code);
  const toKnown = !currencies.length || currencies.includes(to.code);
  const inputsValid = amount.valid && from.valid && to.valid;
  const sameCurrency = inputsValid && from.code === to.code;
  const results = inputsValid && fromKnown && toKnown && !sameCurrency
    ? convertWithLatestStoredRates(snapshot, amount.amount, from.code, to.code)
    : [];
  const amountValue = amount.valid ? String(amount.amount) : amount.raw;
  const fromValue = from.valid ? from.code : from.raw.toUpperCase();
  const toValue = to.valid ? to.code : to.raw.toUpperCase();
  const swapHref = `/convert?amount=${encodeURIComponent(amount.valid ? String(amount.amount) : amountValue)}&from=${encodeURIComponent(to.valid ? to.code : toValue)}&to=${encodeURIComponent(from.valid ? from.code : fromValue)}`;

  const errors = [amount.error, from.error, to.error].filter(Boolean);
  if (from.valid && currencies.length && !fromKnown) errors.push(`No stored official exchange rate includes ${from.code}. PriceMCP does not invent missing rates.`);
  if (to.valid && currencies.length && !toKnown) errors.push(`No stored official exchange rate includes ${to.code}. PriceMCP does not invent missing rates.`);

  let resultNote = '';
  let cards = '';
  let countriesPanel = '';
  const showCountries = inputsValid && fromKnown && toKnown;
  if (!snapshot.quotes.length) {
    cards = `<div class="empty">No official exchange-rate snapshot is available right now. PriceMCP does not invent missing rates or a reverse conversion.</div>`;
  } else if (!inputsValid || !fromKnown || !toKnown) {
    cards = `<div class="empty">Enter a valid amount and two currencies to convert with a stored official rate.</div>`;
  } else if (sameCurrency) {
    resultNote = `<p class="note" id="result-status" role="status" aria-live="polite">${esc(formatMoney(amount.amount, from.code))} is already in ${esc(currencyName(from.code))}. No exchange rate is needed.</p>`;
    cards = `<article class="rate-card"><div class="rate-top"><div><p class="place">${esc(formatMoney(amount.amount, from.code))}</p><p class="product">Same currency</p></div><p class="figure">${esc(formatMoney(amount.amount, to.code))}</p></div><p class="measure">PriceMCP does not apply an exchange rate when both sides use the same currency.</p>${conversionCountryLinks(from.code, to.code)}</article>`;
    countriesPanel = currencyCountriesPanel(from.code, to.code, countries, true);
  } else if (!results.length) {
    cards = `<div class="empty">No stored official exchange rate covers ${esc(from.code)} to ${esc(to.code)}. PriceMCP does not invent a cross rate or a missing quote. There is also no stored official quote for the reverse conversion from ${esc(to.code)} to ${esc(from.code)}.</div>`;
    countriesPanel = currencyCountriesPanel(from.code, to.code, countries, false);
  } else {
    resultNote = `<p class="note" id="result-status" role="status" aria-live="polite">${esc(formatMoney(amount.amount, from.code))} converted with the latest stored official rate for ${esc(from.code)} to ${esc(to.code)}. Each result also shows the reverse conversion from the same stored quote. Sources are listed without ranking one above another.</p>`;
    cards = results.map((result) => conversionCard(result, snapshot)).join('');
    countriesPanel = currencyCountriesPanel(from.code, to.code, countries, true);
  }
  if (!showCountries) countriesPanel = '';

  const selectCurrencies = currencies.length ? currencies : [DEFAULT_FROM_CURRENCY, DEFAULT_TO_CURRENCY];
  if (from.valid && !selectCurrencies.includes(from.code)) selectCurrencies.push(from.code);
  if (to.valid && !selectCurrencies.includes(to.code)) selectCurrencies.push(to.code);
  selectCurrencies.sort((a, b) => a.localeCompare(b));

  const sharePath = context.path || '/convert';
  return `<!doctype html><html lang="en"><head>${consumerHead({ title: 'Currency converter — PriceMCP', description: 'Convert an amount with the latest stored official exchange rate. Every conversion shows the reverse conversion, source, and date of that rate.', path: sharePath, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="/">Rates</a><a href="/guide">Labels</a><a href="/#favorites">Favorites</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="/convert">Convert</a><a href="/dollar">Dollar worth</a><a href="/#currencies">Exchange rates</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<section class="hero">
<p class="kicker">Official exchange rates</p>
<h1>Convert money with a stored official rate.</h1>
<p class="lead">Enter an amount and choose two currencies. PriceMCP uses the latest stored official exchange rate for that pair, shows the reverse conversion from the same stored quote, and keeps the source and date of the rate.</p>
<form class="convert-form" action="/convert" method="get">
<label>Amount<input name="amount" inputmode="decimal" value="${esc(amountValue || String(DEFAULT_CONVERT_AMOUNT))}" aria-label="Amount to convert" autocomplete="off"></label>
<label>From<select name="from" aria-label="From currency">${optionList(selectCurrencies, from.valid ? fromCode : DEFAULT_FROM_CURRENCY)}</select></label>
<label>To<select name="to" aria-label="To currency">${optionList(selectCurrencies, to.valid ? toCode : DEFAULT_TO_CURRENCY)}</select></label>
<button type="submit">Convert</button>
</form>
<p><a class="swap" href="${esc(swapHref)}">Swap currencies</a></p>
${errors.length ? `<p class="error" id="convert-error" role="alert">${esc(errors.join(' '))}</p>` : ''}
${snapshotFreshnessHtml(snapshot)}
<div class="explain">
<h2>What this conversion uses</h2>
<p>Each result uses a stored official quote for the pair you chose. The same stored quote is also used to show the reverse conversion. If a source published the opposite direction, the converter uses the inverse of that stored rate and says so. If two currencies are only published against a third currency, PriceMCP does not invent a cross rate. If no stored quote covers the pair, PriceMCP says so instead of inventing a reverse conversion. This is a quoted conversion, not a bank’s customer price, not purchasing power, and not financial advice.</p>
</div>
${resultNote}
${inputsValid && fromKnown && toKnown ? followRow([from.code, to.code].filter((code, index, all) => all.indexOf(code) === index).map((code) => followButton('currency', code, currencyName(code))).join('')) : ''}
${sharePanel(sharePath, 'Share this conversion', 'Anyone with this link can open the same stored official conversion, with source and date.', context.origin)}
</section>
<div class="rate-list" id="results">${cards}</div>
${countriesPanel}
</main>
<footer class="footer">PriceMCP shows official published exchange rates with source, date, and terms. Confirm details with the original source before making a decision. This is general information, not personal financial advice. Back to <a href="/">worldwide rates</a>.</footer>
${favoritesClientScript}
${shareClientScript}
${scrollToResultsScript}
${webMcpClientScript}
</body></html>`;
}
