import { webMcpClientScript } from './webmcp.js';
import { storedMortgageQuotesForCountry } from './compare.js';
import { countryPath, knownCountries, missingPublishedMortgageRateText, type CountryIdentity, type CountryPageSnapshots } from './country-page.js';
import { ratePath } from './rate-history.js';
import { freshnessCss, quoteFreshnessHtml } from './rates-freshness-html.js';
import { mortgageQuotes, type MortgageRateQuote, type RatesSnapshot } from './rates.js';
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
  countrySearchText,
  matchesRatesQuery,
  ratesSearchClientHelpers
} from './rates-search.js';

export interface CountryListQuery {
  q?: string;
  mortgage?: string;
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

export function parseMortgageOnlyFilter(raw: unknown): boolean {
  const value = String(raw ?? '').trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes' || value === 'on' || value === 'only';
}

export function countryListPath(query: CountryListQuery = {}): string {
  const params = new URLSearchParams();
  const q = String(query.q ?? '').trim();
  if (q) params.set('q', q);
  if (parseMortgageOnlyFilter(query.mortgage)) params.set('mortgage', '1');
  const search = params.toString();
  return search ? `/countries?${search}` : '/countries';
}

export function countriesWithStoredMortgageRates(snapshot: RatesSnapshot): Set<string> {
  return new Set(mortgageQuotes(snapshot).map((quote) => quote.country).filter(Boolean));
}

const sourceLine = (name: string, url: string, observedAt: string) => {
  const safe = safeSourceUrl(url);
  return `<p class="meta">${sourceAnchor(name, safe)} · ${esc(formatDate(observedAt))}</p>`;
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

function countryCard(country: CountryIdentity, snapshots: CountryPageSnapshots) {
  const mortgages = storedMortgageQuotesForCountry(snapshots.mortgages, country.code);
  const search = [
    countrySearchText(country.code, country.name),
    ...mortgages.map((quote) => [quote.product, quote.loan_type, quote.rate_type, quote.figure_kind, quote.measure, quote.source_name].join(' '))
  ].join(' ');
  const mortgageBody = mortgages.length
    ? `<p class="stored">A published mortgage rate is stored for ${esc(country.name)}.</p>${mortgages.map((quote) => mortgageQuote(quote, snapshots.mortgages)).join('')}`
    : `<div class="empty">${esc(missingPublishedMortgageRateText(country.name))}</div>`;
  return `<article class="rate-card" data-country="${esc(country.code)}" data-name="${esc(country.name)}" data-mortgage="${mortgages.length ? '1' : '0'}" data-search="${esc(search)}">
    <h2 class="place"><a href="${esc(countryPath(country.code))}">${esc(country.name)}</a></h2>
    ${mortgageBody}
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
.tools .filter{flex-direction:row;align-items:center;gap:10px;min-height:44px;font-size:15px;color:var(--ink)}
.tools .filter input{width:20px;height:20px;accent-color:var(--teal)}
.tools button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:0 18px;font-weight:800;min-height:48px;cursor:pointer}
.note{font-size:14px;margin:8px 0 0}
.rate-list{display:grid;gap:10px;margin-top:16px;scroll-margin-top:88px} .rate-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;min-width:0;max-width:100%}
.rate-card[hidden]{display:none} .quote-row{padding-top:12px;margin-top:12px;border-top:1px solid var(--line)}
.rate-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.rate-top>div{min-width:0}
.place{margin:0;font-weight:800;font-size:18px} h2.place{font-size:18px} .product{margin:4px 0 0;color:var(--muted);font-size:14px}
.figure{margin:0;font-size:28px;font-weight:850;letter-spacing:-.04em;white-space:nowrap}
.label{margin:12px 0 0;font-size:13px;font-weight:800;color:var(--teal-dark);text-transform:capitalize;overflow-wrap:anywhere}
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
@media(max-width:640px){.top-inner{align-items:flex-start;flex-direction:column;padding:10px 14px;gap:8px}.figure{font-size:24px}.tools button{width:100%}.rate-list{scroll-margin-top:108px}}
`;

export function countryListPage(snapshots: CountryPageSnapshots, query: CountryListQuery = {}, context: ConsumerPageContext = {}): string {
  const q = String(query.q ?? '').trim();
  const mortgageOnly = parseMortgageOnlyFilter(query.mortgage);
  const withMortgage = countriesWithStoredMortgageRates(snapshots.mortgages);
  const catalog = knownCountries(snapshots);
  const visible = catalog.filter((country) => {
    if (mortgageOnly && !withMortgage.has(country.code)) return false;
    return matchesRatesQuery(countrySearchText(country.code, country.name), q, country.code);
  });
  const cards = visible.map((country) => countryCard(country, snapshots)).join('');
  const empty = catalog.length
    ? `<div class="empty">${mortgageOnly
      ? `No countries with a stored published mortgage rate matched${q ? ` “${esc(q)}”` : ''}. PriceMCP does not invent a missing rate.`
      : `No countries matched “${esc(q)}”. PriceMCP does not invent a missing rate.`}</div>`
    : `<div class="empty">No official country figures are stored right now. PriceMCP does not invent missing rates.</div>`;
  const storedCount = catalog.filter((country) => withMortgage.has(country.code)).length;
  const resultNote = mortgageOnly
    ? `<p class="note" id="list-status" role="status" aria-live="polite">Showing only countries with a stored published mortgage rate${q ? ` that match “${esc(q)}”` : ''}. ${visible.length} ${visible.length === 1 ? 'country is' : 'countries are'} listed by name, without ranking one above another. A central-bank policy rate is not shown as a mortgage rate.</p>`
    : `<p class="note" id="list-status" role="status" aria-live="polite">${q ? `Showing countries that match “${esc(q)}”. ` : ''}Countries are listed by name, without ranking one above another. ${storedCount} ${storedCount === 1 ? 'country has' : 'countries have'} a stored published mortgage rate. If a country has none, PriceMCP says so instead of inventing one.</p>`;
  const sharePath = context.path || countryListPath({ q, mortgage: mortgageOnly ? '1' : '' });

  return `<!doctype html><html lang="en"><head>${consumerHead({ title: 'Countries — PriceMCP', description: 'Browse countries with stored official mortgage rates, exchange rates, inflation, and cost of living. Show only countries that have a stored published mortgage rate. If a country has none, PriceMCP says so instead of inventing one.', path: sharePath, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="/">Rates</a><a href="/countries">Countries</a><a href="/guide">Labels</a><a href="/#favorites">Favorites</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="/convert">Convert</a><a href="/dollar">Dollar worth</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<p class="kicker">Country list</p>
<h1>Browse countries and their published mortgage rates.</h1>
<p class="lead">Open a country to see its mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power. You can show only countries that have a stored published mortgage rate. If a country has none, PriceMCP says so instead of inventing one or showing a central-bank policy rate as a mortgage rate.</p>
<form class="tools" action="/countries" method="get" role="search">
<label>Find a country or currency<input type="search" name="q" value="${esc(q)}" placeholder="Country or currency, like yen or Japan" aria-label="Search a country or currency" autocomplete="off"></label>
<label class="filter"><input type="checkbox" name="mortgage" value="1"${mortgageOnly ? ' checked' : ''}> Show only countries with a stored published mortgage rate</label>
<button type="submit">Show countries</button>
</form>
${resultNote}
${sharePanel(sharePath, 'Share this country list', 'Anyone with this link can open the same country list, including whether a published mortgage rate is stored.', context.origin)}
<div class="rate-list" id="results">${cards || empty}<div class="empty live-empty" hidden>No countries match that search.</div></div>
</main>
<footer class="footer">PriceMCP shows official published figures with source, date, and terms. A stored mortgage figure is a published housing-loan rate, not a central-bank policy rate and not a personal mortgage offer. This is general information, not personal financial advice. Back to <a href="/">worldwide rates</a>.</footer>
<script>
(()=>{
  const form=document.querySelector('.tools');
  const input=form&&form.querySelector('input[name=q]');
  const mortgage=form&&form.querySelector('input[name=mortgage]');
  const cards=[...document.querySelectorAll('.rate-card')];
  const status=document.getElementById('list-status');
  if(!form||!input)return;
  ${ratesSearchClientHelpers}
  const apply=()=>{
    const query=input.value.trim();
    const onlyMortgage=Boolean(mortgage&&mortgage.checked);
    let visible=0;
    cards.forEach(card=>{
      const matchesQuery=matches(card.dataset.search||'',query);
      const matchesMortgage=!onlyMortgage||card.dataset.mortgage==='1';
      const show=matchesQuery&&matchesMortgage;
      card.hidden=!show;
      if(show)visible++;
    });
    const empty=document.querySelector('.live-empty');
    if(empty)empty.hidden=!(query&&cards.length&&visible===0);
    if(status&&query){
      if(onlyMortgage)status.textContent=visible?('Showing only countries with a stored published mortgage rate that match “'+query+'”. '+visible+' '+(visible===1?'country is':'countries are')+' listed by name, without ranking one above another. A central-bank policy rate is not shown as a mortgage rate.'):('No countries with a stored published mortgage rate matched “'+query+'”. PriceMCP does not invent a missing rate.');
      else status.textContent=visible?('Showing countries that match “'+query+'”. Countries are listed by name, without ranking one above another. If a country has no stored published mortgage rate, PriceMCP says so instead of inventing one.'):('No countries matched “'+query+'”. PriceMCP does not invent a missing rate.');
    }
  };
  input.addEventListener('input',apply);
  if(mortgage)mortgage.addEventListener('change',()=>form.submit());
})();
</script>
${shareClientScript}
${scrollToResultsScript}
${webMcpClientScript}
</body></html>`;
}
