import { webMcpClientScript } from './webmcp.js';
import { mortgageQuotes, normalizeCountry, type MortgageRateQuote, type RatesSnapshot } from './rates.js';
import { favoritesClientScript, favoritesCss, followButton, followRow } from './favorites.js';
import { freshnessCss, quoteFreshnessHtml, snapshotFreshnessHtml } from './rates-freshness-html.js';
import { ratePath } from './rate-history.js';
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

export const DEFAULT_PAYMENT_COUNTRY = 'US';
export const DEFAULT_LOAN_AMOUNT = 300_000;
export const DEFAULT_LOAN_YEARS = 30;
export const MAX_LOAN_AMOUNT = 1_000_000_000;
export const MIN_LOAN_YEARS = 1;
export const MAX_LOAN_YEARS = 50;

export interface MortgagePaymentQuery {
  country?: string;
  source?: string;
  product?: string;
  rate?: string;
  amount?: string;
  years?: string;
}

export interface ParsedLoanAmount {
  amount: number;
  raw: string;
  valid: boolean;
  error: string | null;
}

export interface ParsedLoanYears {
  years: number;
  raw: string;
  valid: boolean;
  error: string | null;
}

export interface ParsedCountry {
  code: string;
  raw: string;
  valid: boolean;
  error: string | null;
}

export interface MortgagePaymentEstimate {
  quote: MortgageRateQuote;
  amount: number;
  years: number;
  months: number;
  monthly: number;
  total_paid: number;
  total_interest: number;
  currency: string;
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
  AT: 'EUR', AU: 'AUD', BE: 'EUR', BG: 'BGN', CA: 'CAD', CY: 'EUR', CZ: 'CZK', DE: 'EUR', DK: 'DKK',
  EA: 'EUR', EE: 'EUR', ES: 'EUR', EU: 'EUR', FI: 'EUR', FR: 'EUR', GB: 'GBP', GR: 'EUR', HR: 'EUR',
  HU: 'HUF', IE: 'EUR', IT: 'EUR', LT: 'EUR', LU: 'EUR', LV: 'EUR', MT: 'EUR', NL: 'EUR', NO: 'NOK',
  PL: 'PLN', PT: 'EUR', RO: 'RON', SE: 'SEK', SI: 'EUR', SK: 'EUR', US: 'USD',
  BR: 'BRL', MX: 'MXN', PE: 'PEN', KR: 'KRW', ZA: 'ZAR'
};

const CURRENCY_NAMES: Record<string, string> = {
  AUD: 'Australian dollar', BGN: 'Bulgarian lev', CAD: 'Canadian dollar', CZK: 'Czech koruna',
  DKK: 'Danish krone', EUR: 'euro', GBP: 'British pound', HUF: 'Hungarian forint', NOK: 'Norwegian krone',
  PLN: 'Polish zloty', RON: 'Romanian leu', SEK: 'Swedish krona', USD: 'US dollar',
  BRL: 'Brazilian real', MXN: 'Mexican peso', PEN: 'Peruvian sol', KRW: 'South Korean won', ZAR: 'South African rand'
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

export const countryCurrency = (country: string) => COUNTRY_CURRENCY[country] || '';
export const countryDisplayName = (country: string) => {
  if (country === 'EA') return 'Euro area';
  if (country === 'EU') return 'European Union';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(country) || country;
  } catch {
    return country;
  }
};
export const currencyName = (code: string) => CURRENCY_NAMES[code] || code;
export const figureKindLabel = (kind: string) => FIGURE_KIND_LABEL[kind] || kind.replace(/_/g, ' ');
export const rateTypeLabel = (rateType: string) => RATE_TYPE_LABEL[rateType] || rateType;

export function missingPublishedMortgageRateText(countryName: string): string {
  return `No published mortgage rate is stored for ${countryName}. PriceMCP does not invent one, and a central-bank policy rate is not shown as a mortgage rate.`;
}

const periodLabel = (months: number) => {
  if (months % 12 === 0) {
    const years = months / 12;
    return years === 1 ? '1-year' : `${years}-year`;
  }
  return months === 1 ? '1-month' : `${months}-month`;
};

export function publishedTermLabel(quote: MortgageRateQuote): string {
  const product = quote.product;
  const months = quote.term_months;
  if (quote.source === 'freddie-mac') {
    if (quote.rate_type === 'variable' || /adjustable/i.test(product)) {
      return months && months % 12 === 0
        ? `${periodLabel(months)} initial fixed period, then variable`
        : 'Initial fixed period named by the source, then variable';
    }
    if (months && months % 12 === 0) return `${periodLabel(months)} mortgage term`;
  }
  if (quote.source === 'banco-de-mexico' && months && months % 12 === 0) {
    return `${periodLabel(months)} standard mortgage term`;
  }
  if (quote.source === 'bank-of-canada' && months && months % 12 === 0) {
    return `${periodLabel(months)} posted term`;
  }
  if (quote.source === 'bank-of-england' && months && months % 12 === 0) {
    return `${periodLabel(months)} fixed period`;
  }
  if (quote.source === 'ecb') {
    if (/all fixation/i.test(product)) return 'All initial fixation periods';
    if (/up to 1 year/i.test(product)) return 'Floating or fixation up to 1 year';
    if (/over 1 and up to 5/i.test(product)) return 'Initial fixation over 1 and up to 5 years';
    if (/over 5 and up to 10/i.test(product)) return 'Initial fixation over 5 and up to 10 years';
    if (/over 10 years/i.test(product)) return 'Initial fixation over 10 years';
  }
  if (quote.source === 'rba') {
    if (/up to 3 years/i.test(product)) return 'Residual fixed term up to 3 years';
    if (/over 3 years/i.test(product)) return 'Residual fixed term over 3 years';
    if (quote.rate_type === 'variable') return 'Variable rate; no fixed term named';
    return 'No single term named by the source';
  }
  if (quote.source === 'statistics-norway') {
    if (months === 3 || /up to 3 months/i.test(product)) return 'Floating or fixation up to 3 months';
    if (/more than 3 months/i.test(product)) return 'Fixed more than 3 months';
    if (/all fixation/i.test(product)) return 'All fixation periods';
  }
  if (months) return `${periodLabel(months)} period named by the source`;
  return 'No single term named by the source';
}

export function storedMortgageRateIdentity(quote: MortgageRateQuote): string {
  return `${quote.product} · ${publishedTermLabel(quote)} · ${rateTypeLabel(quote.rate_type)} · ${figureKindLabel(quote.figure_kind)} · ${quote.source_name} · ${formatDate(quote.observed_at)}`;
}

export function storedRateFactsLine(quote: MortgageRateQuote): string {
  return `Term: ${publishedTermLabel(quote)}. Type: ${rateTypeLabel(quote.rate_type)}. Figure: ${figureKindLabel(quote.figure_kind)}.`;
}

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'date unknown';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const formatPercent = (value: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)}%`;

export function formatMoney(value: number, currency: string) {
  if (!currency) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value);
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)} ${currency}`;
  }
}

export function parseLoanAmount(raw: unknown): ParsedLoanAmount {
  const text = String(raw ?? '').trim();
  if (!text) return { amount: DEFAULT_LOAN_AMOUNT, raw: '', valid: true, error: null };
  const cleaned = text.replace(/[,\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return { amount: DEFAULT_LOAN_AMOUNT, raw: text, valid: false, error: 'Enter a loan amount greater than zero, such as 300000.' };
  }
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { amount: DEFAULT_LOAN_AMOUNT, raw: text, valid: false, error: 'Enter a loan amount greater than zero, such as 300000.' };
  }
  if (amount > MAX_LOAN_AMOUNT) {
    return { amount: DEFAULT_LOAN_AMOUNT, raw: text, valid: false, error: 'Enter a loan amount of 1 billion or less.' };
  }
  return { amount, raw: text, valid: true, error: null };
}

export function publishedLoanYears(quote: MortgageRateQuote | null | undefined): number | null {
  if (!quote || quote.source !== 'freddie-mac' || !quote.term_months || quote.term_months % 12 !== 0) return null;
  const years = quote.term_months / 12;
  return years >= MIN_LOAN_YEARS && years <= MAX_LOAN_YEARS ? years : null;
}

export function parseLoanYears(raw: unknown, fallback = DEFAULT_LOAN_YEARS): ParsedLoanYears {
  const text = String(raw ?? '').trim();
  if (!text) return { years: fallback, raw: '', valid: true, error: null };
  if (!/^\d+$/.test(text)) {
    return { years: fallback, raw: text, valid: false, error: 'Enter a whole number of years from 1 to 50, such as 30.' };
  }
  const years = Number(text);
  if (!Number.isInteger(years) || years < MIN_LOAN_YEARS || years > MAX_LOAN_YEARS) {
    return { years: fallback, raw: text, valid: false, error: 'Enter a whole number of years from 1 to 50, such as 30.' };
  }
  return { years, raw: text, valid: true, error: null };
}

export function parsePaymentCountry(raw: unknown, fallback: string): ParsedCountry {
  const text = String(raw ?? '').trim();
  if (!text) return { code: fallback, raw: '', valid: true, error: null };
  try {
    const code = normalizeCountry(text);
    if (!code) return { code: fallback, raw: text, valid: false, error: 'Choose a country from the list.' };
    return { code, raw: text, valid: true, error: null };
  } catch {
    return { code: fallback, raw: text, valid: false, error: 'Choose a 2-letter country code, such as US, or EA for the euro area.' };
  }
}

export function monthlyMortgagePayment(principal: number, annualRatePercent: number, years: number): number | null {
  if (!(principal > 0) || !Number.isFinite(principal) || !Number.isFinite(annualRatePercent) || annualRatePercent < 0) return null;
  if (!Number.isInteger(years) || years < MIN_LOAN_YEARS || years > MAX_LOAN_YEARS) return null;
  const months = years * 12;
  if (annualRatePercent === 0) return principal / months;
  const monthlyRate = annualRatePercent / 100 / 12;
  const factor = (1 + monthlyRate) ** months;
  const payment = principal * monthlyRate * factor / (factor - 1);
  return Number.isFinite(payment) ? payment : null;
}

export function snapshotMortgageCountries(snapshot: RatesSnapshot): { country: string; country_name: string }[] {
  return [...new Map(mortgageQuotes(snapshot).map((quote) => [quote.country, { country: quote.country, country_name: quote.country_name }])).values()]
    .sort((a, b) => a.country_name.localeCompare(b.country_name) || a.country.localeCompare(b.country));
}

export function storedMortgageQuotesForCountry(snapshot: RatesSnapshot, country: string): MortgageRateQuote[] {
  const latest = new Map<string, MortgageRateQuote>();
  for (const quote of mortgageQuotes(snapshot)) {
    if (quote.country !== country || !(quote.rate >= 0) || !Number.isFinite(quote.rate)) continue;
    const key = `${quote.source}\0${quote.product}`;
    const current = latest.get(key);
    if (!current || quote.observed_at > current.observed_at || (quote.observed_at === current.observed_at && quote.collected_at > current.collected_at)) {
      latest.set(key, quote);
    }
  }
  return [...latest.values()].sort((a, b) => a.source.localeCompare(b.source) || a.product.localeCompare(b.product) || a.observed_at.localeCompare(b.observed_at));
}

export function parseRateChoice(raw: unknown): { source: string; product: string } {
  const text = String(raw ?? '').trim();
  const split = text.indexOf('::');
  if (split < 0) return { source: '', product: '' };
  return { source: text.slice(0, split).trim(), product: text.slice(split + 2).trim() };
}

export function findStoredMortgageQuote(quotes: MortgageRateQuote[], source: string, product: string): MortgageRateQuote | null {
  const wantedSource = source.trim().toLowerCase();
  const wantedProduct = product.trim();
  if (!wantedSource && !wantedProduct) return defaultStoredMortgageQuote(quotes);
  return quotes.find((quote) => (!wantedSource || quote.source === wantedSource) && (!wantedProduct || quote.product === wantedProduct)) ?? null;
}

export function defaultStoredMortgageQuote(quotes: MortgageRateQuote[], years = DEFAULT_LOAN_YEARS): MortgageRateQuote | null {
  return quotes.find((quote) => publishedLoanYears(quote) === years) || quotes[0] || null;
}

export function estimateMortgagePayment(amount: number, years: number, quote: MortgageRateQuote): MortgagePaymentEstimate | null {
  const monthly = monthlyMortgagePayment(amount, quote.rate, years);
  if (monthly == null) return null;
  const months = years * 12;
  const total_paid = monthly * months;
  return {
    quote,
    amount,
    years,
    months,
    monthly,
    total_paid,
    total_interest: total_paid - amount,
    currency: countryCurrency(quote.country)
  };
}

const sourceLine = (quote: MortgageRateQuote) => {
  const safe = safeSourceUrl(quote.source_url);
  return `<p class="meta">${sourceAnchor(quote.source_name, safe)} · ${esc(formatDate(quote.observed_at))}</p>`;
};

const countryOptions = (countries: { country: string; country_name: string }[], selected: string) =>
  countries.map((item) => `<option value="${esc(item.country)}"${item.country === selected ? ' selected' : ''}>${esc(item.country_name)}</option>`).join('');

const rateOptions = (quotes: MortgageRateQuote[], selected: MortgageRateQuote | null) =>
  quotes.map((quote) => {
    const value = `${quote.source}::${quote.product}`;
    const selectedValue = selected ? `${selected.source}::${selected.product}` : '';
    const label = quote.product;
    const publishedYears = publishedLoanYears(quote);
    return `<option value="${esc(value)}"${publishedYears ? ` data-years="${publishedYears}"` : ''}${value === selectedValue ? ' selected' : ''}>${esc(label)}</option>`;
  }).join('');

const publishedPeriodNote = (quote: MortgageRateQuote, years: number) => {
  if (quote.source === 'freddie-mac' && quote.term_months) {
    const publishedYears = quote.term_months / 12;
    if (publishedYears !== years) {
      return `This published rate is for a ${publishedYears}-year mortgage. You entered a ${years}-year loan term, so this payment is only an illustration that uses the published ${publishedYears}-year rate.`;
    }
    return `This published rate is for a ${publishedYears}-year fixed mortgage. The estimate uses that published term.`;
  }
  if (quote.term_months) {
    return `The source ties this figure to a ${quote.term_months}-month period. That period is not the same as the loan length. The estimate assumes the published rate stays the same for the full ${years} years you entered.`;
  }
  return `The estimate assumes the published rate stays the same for the full ${years} years you entered.`;
};

const rateChangeNote = (quote: MortgageRateQuote, years: number) => {
  if (quote.rate_type === 'variable') {
    return 'This is a variable rate. A real monthly payment can rise or fall when the rate changes.';
  }
  if (quote.rate_type === 'mixed') {
    return 'This published figure mixes fixed and variable loans. A real payment depends on the loan a borrower actually has.';
  }
  if (quote.source === 'freddie-mac' && quote.term_months === years * 12) {
    return 'This published figure is a fixed rate for that mortgage term.';
  }
  return 'This is a fixed-rate figure for the period the source describes. After that fixed period ends, a real rate and payment can change.';
};

function estimateCard(estimate: MortgagePaymentEstimate) {
  const quote = estimate.quote;
  const money = (value: number) => formatMoney(value, estimate.currency);
  const currencyNote = estimate.currency
    ? `Amounts are shown in ${currencyName(estimate.currency)} (${estimate.currency}), the usual currency for this country or area.`
    : 'Amounts are shown as plain numbers because this calculator does not have a stored currency for that country.';
  return `<article class="rate-card" id="estimate" data-country="${esc(quote.country)}" data-source="${esc(quote.source)}" data-product="${esc(quote.product)}">
    <div class="rate-top">
      <div>
        <p class="place">${esc(quote.country_name)}</p>
        <p class="product">Estimated monthly payment</p>
      </div>
      <p class="figure">${esc(money(estimate.monthly))}</p>
    </div>
    <p class="label">Estimate using a stored official mortgage rate</p>
    <p class="measure">${esc(money(estimate.amount))} borrowed for ${esc(String(estimate.years))} years at ${esc(formatPercent(quote.rate))}.</p>
    <p class="measure">If that payment stayed the same for ${esc(String(estimate.months))} months, the total paid would be ${esc(money(estimate.total_paid))}, including ${esc(money(estimate.total_interest))} in interest.</p>
    <p class="measure">${esc(publishedPeriodNote(quote, estimate.years))}</p>
    <p class="measure">${esc(rateChangeNote(quote, estimate.years))}</p>
    <p class="measure">${esc(currencyNote)} This estimate covers principal and interest only. It does not include taxes, insurance, fees, or a lender’s actual offer.</p>
    ${followRow(followButton('country', quote.country, quote.country_name))}
  </article>`;
}

function rateUsedCard(quote: MortgageRateQuote, snapshot: RatesSnapshot) {
  return `<article class="rate-card rate-used" id="rate-used" data-country="${esc(quote.country)}" data-source="${esc(quote.source)}" data-product="${esc(quote.product)}">
    <div class="rate-top">
      <div>
        <p class="place">${esc(quote.country_name)}</p>
        <p class="product">Stored mortgage rate used by this calculator</p>
      </div>
      <p class="figure">${esc(formatPercent(quote.rate))}</p>
    </div>
    <p class="label">What this stored rate actually is</p>
    <p class="measure">${esc(quote.product)}</p>
    <p class="measure">${esc(storedRateFactsLine(quote))}</p>
    <p class="measure">Loan type: ${esc(quote.loan_type)}</p>
    <p class="measure">${esc(quote.measure)}</p>
    ${sourceLine(quote)}
    ${quoteFreshnessHtml(snapshot, quote)}
    <p class="meta">${esc(quote.terms)}</p>
    <p class="history-link"><a href="${esc(ratePath(quote))}">Open a shareable link for this rate</a></p>
  </article>`;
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
.pay-form{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0 8px;padding:8px;background:var(--paper);border:1px solid var(--line);border-radius:18px;box-shadow:0 10px 28px #1d243314}
.pay-form label{display:flex;flex-direction:column;gap:6px;min-width:0;padding:8px 10px;font-size:13px;font-weight:800;color:var(--teal-dark)}
.pay-form label.wide{grid-column:1/-1}
.pay-form input,.pay-form select{border:1px solid var(--line);background:#fff;border-radius:10px;padding:10px 12px;font-size:16px;color:var(--ink);min-width:0;width:100%;min-height:44px;text-overflow:ellipsis}
.pay-form input:focus,.pay-form select:focus{outline:0}
.pay-form:focus-within{outline:3px solid #0f6e6b55;outline-offset:2px}
.pay-form button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:0 18px;font-weight:800;min-height:48px;cursor:pointer;grid-column:1/-1}
.note{font-size:14px;margin:8px 0 0}
.error{margin:10px 0 0;padding:12px 14px;border-radius:14px;background:#f8e6dc;color:#7a3414;font-weight:700;scroll-margin-top:84px}
.rate-list,#results{display:grid;gap:10px;margin-top:12px;scroll-margin-top:148px} #results:focus{outline:none} .rate-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.rate-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.place{margin:0;font-weight:800;font-size:18px} .product{margin:4px 0 0;color:var(--muted);font-size:14px}
.figure{margin:0;font-size:28px;font-weight:850;letter-spacing:-.04em;white-space:nowrap}
.label{margin:12px 0 0;font-size:13px;font-weight:800;color:var(--teal-dark)}
.measure,.meta{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45} .meta a{font-weight:750}
.history-link{margin:10px 0 0;font-size:14px;font-weight:750}
.rate-used{margin-top:12px}
.empty{padding:18px;border:1px dashed #c9c0b2;border-radius:16px;color:var(--muted);background:#fffaf3}
.footer{max-width:1080px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
${favoritesCss}
${freshnessCss}
${consumerA11yCss}
${consumerNavCss}
@media(max-width:640px){.top-inner{padding:10px 14px;align-items:flex-start;flex-direction:column}.wrap{padding-top:10px}h1{font-size:26px}.pay-form{grid-template-columns:1fr}.figure{font-size:24px}.explain{padding:12px}.explain h2{font-size:18px}}
`;

export function mortgagePaymentPage(
  snapshot: RatesSnapshot,
  query: MortgagePaymentQuery = {},
  context: ConsumerPageContext = {},
  extraCountries: { country: string; country_name: string }[] = []
) {
  const countries = snapshotMortgageCountries(snapshot);
  const fallbackCountry = countries.some((item) => item.country === DEFAULT_PAYMENT_COUNTRY)
    ? DEFAULT_PAYMENT_COUNTRY
    : countries[0]?.country || DEFAULT_PAYMENT_COUNTRY;
  const country = parsePaymentCountry(query.country, fallbackCountry);
  const amount = parseLoanAmount(query.amount);
  const rateChoice = parseRateChoice(query.rate);
  const source = String(query.source ?? rateChoice.source).trim() || rateChoice.source;
  const product = String(query.product ?? rateChoice.product).trim() || rateChoice.product;
  const countryQuotes = country.valid ? storedMortgageQuotesForCountry(snapshot, country.code) : [];
  const requestedQuote = country.valid ? findStoredMortgageQuote(countryQuotes, source, product) : null;
  const requestedRate = Boolean(source || product);
  const leftoverFromAnotherCountry = Boolean(
    requestedRate &&
    !requestedQuote &&
    country.valid &&
    mortgageQuotes(snapshot).some((quote) => quote.country !== country.code && (!source || quote.source === source) && (!product || quote.product === product))
  );
  const selected = requestedQuote || (leftoverFromAnotherCountry ? defaultStoredMortgageQuote(countryQuotes) : requestedRate ? null : findStoredMortgageQuote(countryQuotes, '', ''));
  const years = parseLoanYears(query.years, publishedLoanYears(selected) ?? DEFAULT_LOAN_YEARS);
  const inputsValid = amount.valid && years.valid && country.valid;
  const estimate = inputsValid && selected ? estimateMortgagePayment(amount.amount, years.years, selected) : null;
  const amountValue = amount.valid ? String(amount.amount) : amount.raw;
  const yearsValue = years.valid ? String(years.years) : years.raw;
  const countryValue = country.valid ? country.code : fallbackCountry;
  const errors = [amount.error, years.error, country.error].filter(Boolean);
  if (country.valid && snapshot.quotes.length && !countryQuotes.length) {
    errors.push(missingPublishedMortgageRateText(countryDisplayName(country.code)));
  }
  if (country.valid && countryQuotes.length && requestedRate && !requestedQuote && !leftoverFromAnotherCountry) {
    errors.push('That stored mortgage rate is not available for the selected country. Choose one of the published rates for that country. PriceMCP does not invent a missing rate.');
  }

  let resultNote = '';
  let cards = '';
  const selectedForDisplay = selected && countryQuotes.length && !(requestedRate && !requestedQuote && !leftoverFromAnotherCountry)
    ? selected
    : null;
  if (!snapshot.quotes.length) {
    cards = `<div class="empty">No official mortgage-rate snapshot is available right now. PriceMCP does not invent missing rates.</div>`;
  } else if (country.valid && !countryQuotes.length) {
    cards = `<div class="empty">Choose a country with a stored published mortgage rate to estimate a monthly payment.</div>`;
  } else if (!inputsValid || !countryQuotes.length || (requestedRate && !requestedQuote && !leftoverFromAnotherCountry) || !estimate) {
    cards = `${selectedForDisplay ? rateUsedCard(selectedForDisplay, snapshot) : ''}<div class="empty">Choose a country with a stored official mortgage rate, then enter a loan amount and term to see an estimated monthly payment.</div>`;
  } else {
    resultNote = `<p class="note" id="result-status" role="status" aria-live="polite">Estimated monthly payment for ${esc(estimate.quote.country_name)}, using the stored ${esc(estimate.quote.product)} rate (${esc(publishedTermLabel(estimate.quote))}, ${esc(rateTypeLabel(estimate.quote.rate_type))}) from ${esc(estimate.quote.source_name)} on ${esc(formatDate(estimate.quote.observed_at))}. This is an estimate, not a lender offer.</p>`;
    cards = `${rateUsedCard(estimate.quote, snapshot)}${estimateCard(estimate)}`;
  }

  const selectCountries = [...new Map(
    [...countries, ...extraCountries, { country: fallbackCountry, country_name: countryDisplayName(fallbackCountry) }]
      .filter((item) => item.country)
      .map((item) => [item.country, { country: item.country, country_name: item.country_name || countryDisplayName(item.country) }])
  ).values()].sort((a, b) => a.country_name.localeCompare(b.country_name) || a.country.localeCompare(b.country));
  if (!selectCountries.length) selectCountries.push({ country: fallbackCountry, country_name: fallbackCountry });
  if (country.valid && !selectCountries.some((item) => item.country === country.code)) {
    selectCountries.push({ country: country.code, country_name: countryDisplayName(country.code) });
    selectCountries.sort((a, b) => a.country_name.localeCompare(b.country_name) || a.country.localeCompare(b.country));
  }
  const selectedRate = selected && !(requestedRate && !selected) ? selected : countryQuotes[0] ?? null;
  const rateSelect = countryQuotes.length
    ? rateOptions(countryQuotes, selectedRate)
    : `<option value="">No published rate stored</option>`;

  const sharePath = context.path || '/payment';
  return `<!doctype html><html lang="en"><head>${consumerHead({ title: 'Mortgage payment calculator — PriceMCP', description: "Estimate a monthly mortgage payment with a selected country's stored official rate. The result is labeled as an estimate and explains what the rate represents.", path: sharePath, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="/">Rates</a><a href="/guide">Labels</a><a href="/#favorites">Favorites</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="/convert">Convert</a><a href="/dollar">Dollar worth</a><a href="/#mortgages">Mortgage rates</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<section class="hero">
<p class="kicker">Official mortgage rates</p>
<h1>Estimate a monthly mortgage payment.</h1>
<p class="lead">Choose a country and one of its stored official mortgage rates. Enter a loan amount and term to see an estimated monthly payment. The result is an estimate, and it explains what that rate actually represents.</p>
${errors.length ? `<p class="error" id="payment-error" role="alert">${esc(errors.join(' '))}</p>` : ''}
<form class="pay-form" action="/payment" method="get">
<label>Country<select name="country" aria-label="Country">${countryOptions(selectCountries, country.valid ? countryValue : fallbackCountry)}</select></label>
<label>Loan term in years<input name="years" inputmode="numeric" value="${esc(yearsValue || String(DEFAULT_LOAN_YEARS))}" aria-label="Loan term in years" autocomplete="off"></label>
<label class="wide">Loan amount<input name="amount" inputmode="decimal" value="${esc(amountValue || String(DEFAULT_LOAN_AMOUNT))}" aria-label="Loan amount" autocomplete="off"></label>
<label class="wide">Published rate<select name="rate" aria-label="Published mortgage rate">${rateSelect}</select></label>
<input type="hidden" name="source" value="${esc(selectedRate?.source || '')}">
<input type="hidden" name="product" value="${esc(selectedRate?.product || '')}">
<button type="submit">Estimate payment</button>
</form>
${snapshotFreshnessHtml(snapshot)}
${resultNote}
</section>
<div class="rate-list" id="results">${cards}</div>
<div class="explain">
<h2>What this estimate uses</h2>
<p>The calculator uses a stored official mortgage rate for the country you chose. The selected rate is labeled by what it actually is, including term, whether it is fixed or variable, the source, and the date. A central-bank policy rate is never used as a mortgage rate. PriceMCP does not invent a missing rate. If no published mortgage rate is stored for the chosen country, PriceMCP says so. Read <a href="/guide#mortgages">what these labels mean</a>.</p>
<p>The monthly figure is a standard principal-and-interest estimate. It is not a personal mortgage offer, not a complete housing cost, and not financial advice. Confirm details with the original source and a lender before making a decision.</p>
</div>
${estimate
    ? sharePanel(sharePath, 'Share this estimate', 'Anyone with this link can open the same estimate, using the stored official rate with its source and date.', context.origin)
    : sharePanel(sharePath, 'Share this page', 'Anyone with this link can open the same calculator page. If no published mortgage rate is stored for the chosen country, the page says so.', context.origin)}
</main>
<footer class="footer">PriceMCP shows official published mortgage rates with source, date, and terms. Figures can differ by product, period, and country. Confirm details with the original source before making a decision. This is general information, not personal financial advice. Back to <a href="/">worldwide rates</a>.</footer>
<script>
(()=>{
  const form=document.querySelector('.pay-form');
  const country=form&&form.querySelector('select[name=country]');
  const rate=form&&form.querySelector('select[name=rate]');
  const source=form&&form.querySelector('input[name=source]');
  const product=form&&form.querySelector('input[name=product]');
  const syncRate=()=>{
    if(!rate||!source||!product)return;
    const value=String(rate.value||'');
    const split=value.indexOf('::');
    source.value=split>=0?value.slice(0,split):'';
    product.value=split>=0?value.slice(split+2):'';
  };
  if(rate)rate.addEventListener('change',()=>{syncRate();const option=rate.selectedOptions[0];const publishedYears=option&&option.dataset.years;const yearsInput=form.querySelector('input[name=years]');if(publishedYears&&yearsInput&&(yearsInput.value==='15'||yearsInput.value==='30'||!yearsInput.value))yearsInput.value=publishedYears});
  if(form)form.addEventListener('submit',syncRate);
  if(country&&form)country.addEventListener('change',()=>{if(source)source.value='';if(product)product.value='';if(rate)rate.removeAttribute('name');form.submit()});
  syncRate();
})();
</script>
${favoritesClientScript}
${shareClientScript}
${webMcpClientScript}
</body></html>`;
}
