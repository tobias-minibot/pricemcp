import { webMcpClientScript } from './webmcp.js';
import {
  brandMark,
  consumerA11yCss,
  consumerNavCss,
  consumerHead,
  shareClientScript,
  sharePanel,
  skipLink,
  type ConsumerPageContext
} from './consumer-chrome.js';

export const RATE_GUIDE_PATH = '/guide';
export const RATE_GUIDE_TITLE = 'What the rate labels mean — PriceMCP';
export const RATE_GUIDE_DESCRIPTION =
  'A short plain-language guide to the labels on PriceMCP mortgage rates, exchange rates, inflation, and cost of living. General information, not personal financial advice.';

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
.wrap{max-width:800px;margin:auto;padding:22px 16px 72px}
.hero{padding:18px 0 8px} .kicker{margin:0;color:var(--teal);font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
h1{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(30px,7vw,46px);line-height:1.05;letter-spacing:-.04em;margin:10px 0 12px}
.lead,.note{margin:0;color:var(--muted);font-size:16px;line-height:1.55;max-width:40rem}
.note{margin-top:10px;font-size:14px}
.chips{display:flex;gap:8px;flex-wrap:wrap;padding:12px 0 4px} .chip{flex:0 0 auto;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:999px;padding:10px 14px;text-decoration:none;font-size:14px;font-weight:750}
.guide-section{margin-top:28px;scroll-margin-top:88px}
.guide-section h2{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(24px,5vw,32px);margin:0 0 8px;letter-spacing:-.03em}
.guide-section p{margin:0 0 12px;color:var(--muted);line-height:1.55}
.guide-list{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.guide-item{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.guide-item h3{margin:0;font-size:17px;letter-spacing:-.02em}
.guide-item p{margin:8px 0 0;color:var(--muted);font-size:15px;line-height:1.5}
.back{display:inline-block;margin-top:22px;font-weight:750}
.footer{max-width:800px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
${consumerA11yCss}
${consumerNavCss}
@media(max-width:640px){.top-inner{align-items:flex-start;flex-direction:column;padding:10px 14px;gap:8px}.wrap{padding-top:10px}h1{font-size:28px}.guide-section{scroll-margin-top:108px}}
`;

function item(title: string, body: string): string {
  return `<li class="guide-item"><h3>${title}</h3><p>${body}</p></li>`;
}

function section(id: string, title: string, lead: string, items: string): string {
  return `<section class="guide-section" id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title">${title}</h2><p>${lead}</p><ul class="guide-list">${items}</ul></section>`;
}

export function rateGuidePage(context: ConsumerPageContext = {}): string {
  const sharePath = context.path || RATE_GUIDE_PATH;
  return `<!doctype html><html lang="en"><head>${consumerHead({ title: RATE_GUIDE_TITLE, description: RATE_GUIDE_DESCRIPTION, path: sharePath, origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections"><a href="/">Rates</a><a href="${RATE_GUIDE_PATH}">Labels</a><a href="/#favorites">Favorites</a><a href="/compare">Compare</a><a href="/payment">Payment</a><a href="/convert">Convert</a><a href="/dollar">Dollar worth</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<section class="hero">
<p class="kicker">Plain-language labels</p>
<h1>What the rate labels mean.</h1>
<p class="lead">Every figure on PriceMCP keeps a short label of what it actually measures. This guide explains those labels in everyday language. It is general information, not personal financial advice, and it does not tell you which loan, currency, or country to choose.</p>
<nav class="chips" aria-label="Jump to a label group"><a class="chip" href="#mortgages">Mortgage rates</a><a class="chip" href="#exchange">Exchange rates</a><a class="chip" href="#inflation">Inflation</a><a class="chip" href="#cost-of-living">Cost of living</a><a class="chip" href="#source-date">Source and date</a></nav>
<p class="note">PriceMCP shows official published figures from central banks and statistics agencies. It does not invent a missing rate, and a central-bank policy rate is never shown as a mortgage rate.</p>
${sharePanel(sharePath, 'Share this guide', 'Anyone with this link can open the same plain-language explanation of the rate labels.', context.origin)}
</section>
${section(
  'mortgages',
  'Mortgage rate labels',
  'A mortgage figure is a published housing-loan rate. The labels say what kind of loan it is and whether the number is a national picture or something closer to a lender’s published offer.',
  [
    item('Fixed', 'The interest rate stays the same for a set period, such as 15 or 30 years, or for a shorter fixed term. After that period, the loan may change to another rate.'),
    item('Variable', 'The interest rate can change over time, often when market rates or a lender’s reference rate change. Payments can rise or fall with that rate.'),
    item('Mixed', 'The figure covers both fixed and variable loans, or a loan that starts fixed and later becomes variable. Read the product name for the exact mix.'),
    item('Term', 'The length of the loan or of the fixed period, such as a 30-year mortgage or a 2-year fixed rate. Two countries can both show a mortgage rate and still be talking about different terms.'),
    item('National average', 'An official average of housing-loan rates across a country. It is a national picture, not one bank’s advertised deal and not a personal mortgage offer.'),
    item('Lender survey', 'An average from a survey of lenders, such as a weekly survey of rates those lenders reported. It is still not a single lender offer you can take to a bank.'),
    item('Posted rate', 'A published advertised rate from lenders. Many borrowers later receive a discounted contract rate, so a posted rate is not the same as the rate on a signed loan.'),
    item('Quoted average', 'An average of advertised or quoted rates for a stated product, such as a 2-year fixed mortgage at a given loan-to-value. It is a published quote average, not one lender’s personal offer.'),
    item('Effective average', 'The average rate actually charged on loans, including the effect of fees or how the interest is applied, as the official source defines it.'),
    item('National average versus a lender offer', 'A national average, survey, quoted average, or effective average describes published market figures. A lender offer is the rate a bank would quote to one borrower. PriceMCP shows the published figures and does not provide a personal lender offer.'),
    item('Not a central-bank policy rate', 'A policy rate is the rate a central bank sets for banks, such as a funds rate, Bank Rate, or cash rate. Mortgage rates are what lenders charge on housing loans. PriceMCP never labels a policy rate as a mortgage rate.')
  ].join('')
)}
${section(
  'exchange',
  'Exchange rate labels',
  'An exchange-rate figure is an official published conversion between two currencies on a stated date.',
  [
    item('1 USD = …', 'How many units of the other currency one US dollar buys in that official quote, or the reverse pair when that is how the source published it.'),
    item('Official published exchange rate', 'A central-bank or official reference quote. It is a quoted conversion, not a bank’s customer price, and a shop or bank may use a different rate plus fees.'),
    item('Source listed without ranking', 'If more than one official source covers the same pair, PriceMCP lists every stored quote. No source is ranked above another.')
  ].join('')
)}
${section(
  'inflation',
  'Inflation labels',
  'An inflation figure is a published change in consumer prices. The label says which index was used and over what period.',
  [
    item('Headline CPI year over year', 'Headline means the full consumer price index, including items such as food and energy. CPI is a consumer price index. Year over year means this month’s index compared with the same month a year earlier.'),
    item('Headline HICP', 'HICP is the Harmonised Index of Consumer Prices used for comparable inflation figures in Europe. A headline HICP annual rate is this month compared with the same month a year earlier.'),
    item('12-month accumulated change', 'The change in the official consumer price index over the latest 12 months, as that country’s statistics agency publishes it.'),
    item('Annual average', 'A yearly average inflation figure for a calendar year. It is not the same as a monthly year-over-year print, so the two numbers should not be treated as identical.'),
    item('Period', 'The month or year the figure covers, such as 2026-11 or 2025. Always read the period with the percentage.')
  ].join('')
)}
${section(
  'cost-of-living',
  'Cost of living labels',
  'A cost-of-living figure compares national price levels. It is a country comparison, not a precise personal budget.',
  [
    item('Purchasing-power parity price level', 'A purchasing-power parity price level compares how expensive a basket of goods and services is in one country with another, after allowing for the exchange rate. PriceMCP states the measure and year, such as a household consumption price level for a given year.'),
    item('What 1 US dollar is worth here', 'If prices in a country are lower than in the United States, one US dollar buys more there in purchasing power. If prices are higher, one US dollar buys less. This is not a currency conversion.'),
    item('Year', 'The year of the official price-level data. Cost-of-living figures are published yearly, so the year on the card is part of the label.'),
    item('National comparison, not a precise personal budget', 'The figure describes average national price levels. It does not estimate one household’s rent, food, or travel costs, and it is not a personal spending plan.')
  ].join('')
)}
${section(
  'source-date',
  'Source, date, and freshness',
  'Every figure keeps the publisher, the observation date, and the source terms. Those labels tell you where the number came from and how current it is.',
  [
    item('Source', 'The central bank or statistics agency that published the figure. Open the source name to read the original publication.'),
    item('Date', 'The observation date of the stored official figure, or the year for a yearly cost-of-living figure. Inflation figures also show when the source published them.'),
    item('Older than current', 'If a stored figure is older than PriceMCP treats as current, or if its source could not be refreshed, the last stored official figure stays visible with its source and date and is marked instead of being shown as current.')
  ].join('')
)}
<p class="note">Confirm details with the original source before making a decision. PriceMCP does not give personalized financial advice.</p>
<a class="back" href="/">Back to worldwide rates</a>
</main>
<footer class="footer">PriceMCP shows official published rates with source, date, and terms. This guide explains the labels already shown on those figures. It is general information, not personal financial advice. Back to <a href="/">worldwide rates</a>.</footer>
${shareClientScript}
${webMcpClientScript}
</body></html>`;
}
