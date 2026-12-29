import { webMcpClientScript } from './webmcp.js';
import {
  downsamplePoints,
  findHistorySeries,
  historyChange,
  ratePath,
  type RateHistoryPoint,
  type RateHistorySeries,
  type RateHistorySnapshot
} from './rate-history.js';
import type { CostOfLivingQuote, ExchangeRateQuote, InflationQuote, MortgageRateQuote, RateQuote } from './rates.js';
import { favoritesClientScript, favoritesCss, followButton, followRow } from './favorites.js';
import { currencyName } from './currency-convert.js';
import { freshnessCss, quoteFreshnessHtml } from './rates-freshness-html.js';
import type { RatesSnapshot } from './rates.js';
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

function formatValue(quote: RateQuote, value: number): string {
  if (quote.kind === 'exchange_rate') return formatRate(value);
  if (quote.kind === 'cost_of_living') return formatPurchasingPower(value);
  return formatPercent(value);
}

function changeText(quote: RateQuote, series: RateHistorySeries | undefined): string {
  const change = series ? historyChange(series.points) : null;
  if (!change) return 'This official source has not published enough earlier observations for a chart.';
  const direction = change.change > 0 ? 'up' : change.change < 0 ? 'down' : 'unchanged';
  const amount = quote.kind === 'exchange_rate'
    ? formatRate(Math.abs(change.change))
    : quote.kind === 'cost_of_living'
      ? formatPurchasingPower(Math.abs(change.change))
      : `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(Math.abs(change.change))} percentage points`;
  if (direction === 'unchanged') {
    return `From ${formatDate(change.first.observed_at)} to ${formatDate(change.last.observed_at)}, this published figure was unchanged.`;
  }
  return `From ${formatDate(change.first.observed_at)} to ${formatDate(change.last.observed_at)}, this published figure moved ${direction} by ${amount}.`;
}

function chartSvg(quote: RateQuote, points: RateHistoryPoint[]): string {
  const plotted = downsamplePoints(points);
  if (plotted.length < 2) return '';
  const width = 640, height = 240, padX = 16, padY = 18;
  const values = plotted.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) * 0.02 || 1;
  const x = (index: number) => padX + (index * (width - padX * 2)) / (plotted.length - 1);
  const y = (value: number) => padY + ((max - value) / span) * (height - padY * 2);
  const line = plotted.map((point, index) => `${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
  const first = plotted[0]!, last = plotted.at(-1)!;
  return `<figure class="chart">
    <p class="chart-scale"><span>Highest published figure ${esc(formatValue(quote, max))}</span><span>Lowest published figure ${esc(formatValue(quote, min))}</span></p>
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Chart of how this official figure changed from ${esc(formatDate(first.observed_at))} to ${esc(formatDate(last.observed_at))}. High ${esc(formatValue(quote, max))}, low ${esc(formatValue(quote, min))}.">
      <line x1="${padX}" y1="${padY}" x2="${padX}" y2="${height - padY}" stroke="#d9d0c3" />
      <line x1="${padX}" y1="${height - padY}" x2="${width - padX}" y2="${height - padY}" stroke="#d9d0c3" />
      <polyline fill="none" stroke="#0f6e6b" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${line}" />
      <circle cx="${x(0).toFixed(1)}" cy="${y(first.value).toFixed(1)}" r="4" fill="#0f6e6b" />
      <circle cx="${x(plotted.length - 1).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="4" fill="#c45c26" />
    </svg>
    <figcaption>${esc(formatDate(first.observed_at))} to ${esc(formatDate(last.observed_at))}. The line uses only published official observations.</figcaption>
  </figure>`;
}

function laterHistoryNote(quote: RateQuote, points: RateHistoryPoint[]): string {
  const latest = [...points].sort((a, b) => a.observed_at.localeCompare(b.observed_at)).at(-1);
  if (!latest || latest.observed_at.slice(0, 10) <= quote.observed_at.slice(0, 10)) return '';
  return `<p class="note">The figure above is the stored current quote dated ${esc(formatDate(quote.observed_at))}. The chart and table also include later official observations, through ${esc(formatDate(latest.observed_at))}. PriceMCP does not invent those later figures.</p>`;
}

function historyTable(quote: RateQuote, points: RateHistoryPoint[]): string {
  if (!points.length) return '';
  const recent = points.slice(-12).reverse();
  const hasPeriod = recent.some((point) => point.period);
  const rows = recent.map((point) => hasPeriod
    ? `<tr><td>${esc(point.period || formatDate(point.observed_at))}</td><td>${esc(formatValue(quote, point.value))}</td></tr>`
    : `<tr><td>${esc(formatDate(point.observed_at))}</td><td>${esc(formatValue(quote, point.value))}</td></tr>`
  ).join('');
  const heading = hasPeriod ? '<th scope="col">Period</th>' : '<th scope="col">Date</th>';
  return `<section class="history-table" aria-labelledby="history-table-title"><h2 id="history-table-title">Recent official observations</h2><table><caption class="visually-hidden">Recent official observations for this figure</caption><thead><tr>${heading}<th scope="col">Published figure</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function sourceBlock(quote: RateQuote): string {
  const safe = safeSourceUrl(quote.source_url);
  return `<p class="meta">${sourceAnchor(quote.source_name, safe)} · ${esc(formatDate(quote.observed_at))}</p><p class="terms">${esc(quote.attribution)} ${esc(quote.terms)}</p>`;
}

function pageTitle(quote: RateQuote, details: { title: string; figure: string; kicker: string }): string {
  if (quote.kind === 'exchange_rate') return `${details.title} ${details.figure} — PriceMCP`;
  if (quote.kind === 'mortgage_rate') return `${(quote as MortgageRateQuote).country_name} ${details.title} ${details.figure} — PriceMCP`;
  if (quote.kind === 'inflation') return `${(quote as InflationQuote).country_name} inflation ${details.figure} — PriceMCP`;
  return `${(quote as CostOfLivingQuote).country_name} cost of living ${details.figure} — PriceMCP`;
}

function pageDescription(quote: RateQuote, details: { figure: string; labels: string; measure: string }): string {
  const date = formatDate(quote.observed_at);
  if (quote.kind === 'exchange_rate') {
    return `${details.figure}. ${details.labels}. ${quote.source_name}, ${date}. Official published exchange rate, not a bank’s customer price.`;
  }
  if (quote.kind === 'mortgage_rate') {
    const item = quote as MortgageRateQuote;
    return `${details.figure} · ${details.labels}. ${item.source_name}, ${date}. Published housing-loan figure, not a central-bank policy rate and not a personal mortgage offer.`;
  }
  if (quote.kind === 'inflation') {
    return `${details.figure}. ${details.measure} ${quote.source_name}, ${date}.`;
  }
  return `${details.figure}. ${details.measure} ${quote.source_name}, ${date}.`;
}

function guideHref(quote: RateQuote): string {
  if (quote.kind === 'mortgage_rate') return '/guide#mortgages';
  if (quote.kind === 'exchange_rate') return '/guide#exchange';
  if (quote.kind === 'inflation') return '/guide#inflation';
  return '/guide#cost-of-living';
}

function quoteDetails(quote: RateQuote): { kicker: string; title: string; figure: string; labels: string; measure: string } {
  if (quote.kind === 'exchange_rate') {
    const item = quote as ExchangeRateQuote;
    const unit = item.published_unit && item.published_unit !== 1 ? `${item.published_unit} ` : '1 ';
    return {
      kicker: 'Exchange rate',
      title: `${item.base} to ${item.quote}`,
      figure: formatRate(item.rate),
      labels: `${unit}${item.base} = ${formatRate(item.rate)} ${item.quote}`,
      measure: 'Official published exchange rate. This is a quoted conversion, not a bank’s customer price.'
    };
  }
  if (quote.kind === 'mortgage_rate') {
    const item = quote as MortgageRateQuote;
    return {
      kicker: `${item.country_name} mortgage rate`,
      title: item.product,
      figure: formatPercent(item.rate),
      labels: `${item.rate_type} · ${FIGURE_KIND_LABEL[item.figure_kind] || item.figure_kind.replace(/_/g, ' ')} · ${item.loan_type}`,
      measure: item.measure
    };
  }
  if (quote.kind === 'inflation') {
    const item = quote as InflationQuote;
    return {
      kicker: `${item.country_name} inflation`,
      title: `${item.index} · ${item.period}`,
      figure: item.unit === 'percent' ? formatPercent(item.value) : formatRate(item.value),
      labels: 'What this measures',
      measure: item.measure
    };
  }
  const item = quote as CostOfLivingQuote;
  return {
    kicker: `${item.country_name} cost of living`,
    title: `What 1 US dollar is worth here · ${item.period}`,
    figure: formatPurchasingPower(item.usd_purchasing_power),
    labels: `Purchasing power parity price level, ${item.period}`,
    measure: item.measure.includes('not a precise personal budget') ? item.measure : `${item.measure} This is a national comparison, not a precise personal budget.`
  };
}

const css = `
:root{--ink:#1d2433;--muted:#5d6778;--line:#e4ddd2;--paper:#fffaf3;--bg:#f3eee6;--teal:#0f6e6b;--teal-dark:#0b4f4d;--coral:#c45c26;--card:#fffdf9}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:"Avenir Next","Segoe UI",ui-sans-serif,system-ui,sans-serif}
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
.figure{margin:8px 0 0;font-size:42px;font-weight:850;letter-spacing:-.04em}
.label{margin:12px 0 0;font-size:14px;font-weight:800;color:var(--teal-dark);text-transform:capitalize}
.measure,.meta,.terms,.note,figcaption{margin:10px 0 0;color:var(--muted);font-size:15px;line-height:1.5}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;margin-top:16px}
.chart{margin:0} .chart svg{width:100%;height:auto;min-height:180px;display:block;background:var(--paper);border-radius:14px}
.chart-scale{display:flex;justify-content:space-between;gap:12px;margin:0 0 8px;color:var(--ink);font-size:15px;font-weight:750}
.history-table{margin-top:22px} table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line);font-size:14px} th{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.06em}
.back{display:inline-block;margin-top:18px;font-weight:750}
.footer{max-width:800px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
${favoritesCss}
${freshnessCss}
${consumerA11yCss}
${consumerNavCss}
@media(max-width:640px){.top-inner{align-items:flex-start;flex-direction:column;padding:10px 14px;gap:8px}.figure{font-size:34px}}
`;

function shell(title: string, description: string, path: string, body: string, context: ConsumerPageContext = {}): string {
  return `<!doctype html><html lang="en"><head>${consumerHead({ title, description, path: context.path || path, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="/">Rates</a><a href="/guide">Labels</a><a href="/#favorites">Favorites</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="/convert">Convert</a><a href="/dollar">Dollar worth</a></nav></div></header>
${body}
<footer class="footer">PriceMCP shows official published figures with source, date, and terms. Charts use only observations the source published. This is general information, not personal financial advice.</footer>
${favoritesClientScript}
${shareClientScript}
${webMcpClientScript}
</body></html>`;
}

function followControls(quote: RateQuote): string {
  if (quote.kind === 'exchange_rate') {
    const item = quote as ExchangeRateQuote;
    return followRow([item.base, item.quote].map((code) => followButton('currency', code, currencyName(code))).join(''));
  }
  const item = quote as MortgageRateQuote | InflationQuote | CostOfLivingQuote;
  return followRow(followButton('country', item.country, item.country_name));
}

export function ratePage(quote: RateQuote, history: RateHistorySnapshot, snapshot?: RatesSnapshot, context: ConsumerPageContext = {}): string {
  const details = quoteDetails(quote);
  const series = findHistorySeries(history, quote);
  const points = series?.points ?? [];
  const chart = chartSvg(quote, points);
  const freshness = snapshot ? quoteFreshnessHtml(snapshot, quote) : '';
  const path = context.path || ratePath(quote);
  return shell(pageTitle(quote, details), pageDescription(quote, details), path, `<main class="wrap" id="content" tabindex="-1">
<p class="kicker">${esc(details.kicker)}</p>
<h1>${esc(details.title)}</h1>
<p class="figure">${esc(details.figure)}</p>
<p class="label">${esc(details.labels)}</p>
<p class="measure">${esc(details.measure)}</p>
<p class="history-link"><a href="${esc(guideHref(quote))}">What these labels mean</a></p>
${sourceBlock(quote)}
${freshness}
${followControls(quote)}
${sharePanel(path, 'Share this rate', 'Anyone with this link can open the same official figure, with its source, date, and terms.', context.origin)}
<section class="card" aria-labelledby="history-title">
<h2 id="history-title">How this has changed</h2>
<p class="note">${esc(changeText(quote, series))}</p>
${laterHistoryNote(quote, points)}
${chart || '<p class="note">PriceMCP does not invent missing history. When the official source publishes earlier observations, they appear here.</p>'}
</section>
${historyTable(quote, points)}
<a class="back" href="/">Back to worldwide rates</a>
</main>`, context);
}

export function missingRatePage(context: ConsumerPageContext = {}): string {
  return shell('Rate not found — PriceMCP', 'That rate is not in the current snapshot. PriceMCP does not invent a missing rate.', context.path || '/', `<main class="wrap" id="content" tabindex="-1"><p class="kicker">Official rates</p><h1>That rate is not in the current snapshot.</h1><p class="note">PriceMCP does not invent a missing rate. Search the worldwide rates list for a published figure.</p><a class="back" href="/">Back to worldwide rates</a></main>`, context);
}

export { ratePath };
