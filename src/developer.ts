import { webMcpClientScript } from './webmcp.js';
import {
  costOfLivingQuotes,
  exchangeQuotes,
  inflationQuotes,
  mortgageQuotes,
  type RateQuote,
  type RatesSnapshot
} from './rates.js';
import {
  brandMark,
  consumerA11yCss,
  consumerHead,
  skipLink,
  sourceAnchor,
  type ConsumerPageContext
} from './consumer-chrome.js';

export interface DeveloperSnapshots {
  fx: RatesSnapshot;
  mortgages: RatesSnapshot;
  inflation: RatesSnapshot;
  costOfLiving: RatesSnapshot;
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

interface SourceRecord {
  source: string;
  source_name: string;
  source_url: string;
  attribution: string;
  terms: string;
}

const uniqueSources = (quotes: RateQuote[]): SourceRecord[] =>
  [...new Map(quotes.map((quote) => [quote.source, {
    source: quote.source,
    source_name: quote.source_name,
    source_url: quote.source_url,
    attribution: quote.attribution,
    terms: quote.terms
  }])).values()].sort((a, b) => a.source.localeCompare(b.source));

const exampleBlock = (id: string, title: string, code: string) =>
  `<article class="example"><div class="example-head"><h3>${esc(title)}</h3><button type="button" class="copy" data-copy="${esc(id)}">Copy</button></div><pre id="${esc(id)}"><code>${esc(code)}</code></pre></article>`;

const sourceCard = (record: SourceRecord) => {
  const url = safeSourceUrl(record.source_url);
  const link = `<p class="meta">${sourceAnchor(record.source_name, url)}</p>`;
  return `<article class="source-card"><p class="place">${esc(record.source_name)}</p>${link}<p class="measure">${esc(record.attribution)}</p><p class="terms">${esc(record.terms)}</p></article>`;
};

const sourceSection = (id: string, title: string, lead: string, sources: SourceRecord[]) => {
  const body = sources.length
    ? `<div class="source-list">${sources.map(sourceCard).join('')}</div>`
    : `<div class="empty">No stored official sources are available for ${esc(title.toLowerCase())} right now. PriceMCP does not invent missing sources or rates.</div>`;
  return `<section class="rates-section" id="${id}" aria-labelledby="${id}-title"><div class="section-head"><h2 id="${id}-title">${esc(title)}</h2><p>${lead}</p></div>${body}</section>`;
};

const css = `
:root{--ink:#1d2433;--muted:#5d6778;--line:#e4ddd2;--paper:#fffaf3;--bg:#f3eee6;--teal:#0f6e6b;--teal-dark:#0b4f4d;--card:#fffdf9}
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
.lead{margin:0;color:var(--muted);font-size:18px;line-height:1.5;max-width:42rem}
.chips{display:flex;gap:8px;flex-wrap:wrap;padding:16px 0 8px} .chip{flex:0 0 auto;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:999px;padding:10px 14px;text-decoration:none;font-size:14px;font-weight:750}
.note{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.5}
.rates-section{margin-top:34px;scroll-margin-top:88px} .section-head h2{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(26px,5vw,36px);margin:0 0 8px;letter-spacing:-.03em}
.section-head p{margin:0 0 14px;color:var(--muted);line-height:1.5}
.tool-list,.example-list,.source-list,.connect-list{display:grid;gap:10px}
.tool-card,.example,.source-card,.connect-card,.try-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.place{margin:0;font-weight:800;font-size:18px} .product{margin:4px 0 0;color:var(--muted);font-size:14px}
.measure,.meta,.terms{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45;overflow-wrap:anywhere} .meta a{font-weight:750}
.terms{font-size:13px}
.source-card,.tool-card,.example,.connect-card,.try-card{min-width:0;max-width:100%}
.example-head{display:flex;justify-content:space-between;gap:12px;align-items:center}
.example h3,.connect-card h3,.try-card h3{margin:0;font-size:16px}
pre{margin:12px 0 0;padding:14px;overflow:auto;background:#123c3b;color:#f7f1e8;border-radius:14px;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word}
.copy,.try{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:10px 14px;font-weight:800;min-height:44px;cursor:pointer}
.copy.copied{background:var(--teal-dark)}
.try-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.try-status{margin:12px 0 0;color:var(--muted);font-size:14px}
.quote-summary{display:grid;gap:10px;margin-top:12px}
.quote-summary[hidden]{display:none}
.quote-line{padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--paper)}
.quote-line strong{display:block}
.full-response{margin-top:12px} .full-response summary{cursor:pointer;font-weight:800}
.empty{padding:18px;border:1px dashed #c9c0b2;border-radius:16px;color:var(--muted);background:#fffaf3}
.footer{max-width:1080px;margin:auto;padding:28px 16px 40px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark)}
${consumerA11yCss}
@media(max-width:640px){.top-inner{align-items:flex-start;flex-direction:column;padding:10px 14px;gap:8px}.top nav{flex-wrap:nowrap;overflow-x:auto;width:100%;padding-bottom:2px;-webkit-overflow-scrolling:touch;scrollbar-width:thin}.top nav a{flex:0 0 auto}.example-head{align-items:flex-start;flex-direction:column}.copy,.try{width:100%}}
`;

const CONNECT_HTTP = `MCP endpoint: ORIGIN/mcp
Transport: Streamable HTTP
Accept: application/json, text/event-stream

1. POST ORIGIN/mcp
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2025-03-26",
    "capabilities": {},
    "clientInfo": { "name": "example-agent", "version": "1.0.0" }
  }
}

2. POST ORIGIN/mcp
{
  "jsonrpc": "2.0",
  "method": "notifications/initialized"
}

3. POST ORIGIN/mcp
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "get_exchange_rates",
    "arguments": { "base": "USD", "quote": "JPY" }
  }
}`;

const CONNECT_STDIO = `{
  "mcpServers": {
    "pricemcp": {
      "command": "npm",
      "args": ["run", "mcp"],
      "cwd": "/path/to/pricemcp"
    }
  }
}`;

const CONNECT_CONFIG = `{
  "mcpServers": {
    "pricemcp": {
      "url": "ORIGIN/mcp"
    }
  }
}`;

const EXAMPLES = {
  exchange: `{
  "name": "get_exchange_rates",
  "arguments": { "base": "USD", "quote": "JPY" }
}`,
  mortgage: `{
  "name": "get_mortgage_rates",
  "arguments": { "country": "US", "rate_type": "fixed" }
}`,
  inflation: `{
  "name": "get_inflation_rates",
  "arguments": { "country": "US" }
}`,
  cost: `{
  "name": "get_cost_of_living",
  "arguments": { "country": "JP" }
}`
};

export function developerPage(snapshots: DeveloperSnapshots, context: ConsumerPageContext = {}) {
  const fxSources = uniqueSources(exchangeQuotes(snapshots.fx));
  const mortgageSources = uniqueSources(mortgageQuotes(snapshots.mortgages));
  const inflationSources = uniqueSources(inflationQuotes(snapshots.inflation));
  const costSources = uniqueSources(costOfLivingQuotes(snapshots.costOfLiving));

  return `<!doctype html><html lang="en"><head>${consumerHead({ title: 'Developer onboarding — PriceMCP rates over MCP', description: 'Connect an AI agent to PriceMCP over MCP and query official exchange rates, mortgage rates, inflation, and cost of living, with sources and attribution.', path: context.path || '/developer', origin: context.origin })}<style>${css}</style></head><body>
${skipLink()}
<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Developer sections"><a href="/">Rates</a><a href="#connect">Connect</a><a href="#tools">Tools</a><a href="#examples">Examples</a><a href="#sources">Sources</a></nav></div></header>
<main class="wrap" id="content" tabindex="-1">
<section class="hero">
<p class="kicker">For agent builders</p>
<h1>Connect an agent to official rates.</h1>
<p class="lead">PriceMCP keeps mortgage rates, exchange rates, inflation, and cost of living behind the consumer site, and the same stored figures are available over the Model Context Protocol. Every quote keeps its source, date, and terms. PriceMCP does not invent a missing rate.</p>
<nav class="chips" aria-label="Jump to a developer section"><a class="chip" href="#connect">Connect over MCP</a><a class="chip" href="#tools">Rates tools</a><a class="chip" href="#examples">Copyable examples</a><a class="chip" href="#try">Try a query</a><a class="chip" href="#sources">Sources and attribution</a></nav>
<p class="note">These figures are general information, not personal financial advice. Quotes are listed without ranking one country, currency, or source above another.</p>
</section>

<section class="rates-section" id="connect" aria-labelledby="connect-title">
<div class="section-head"><h2 id="connect-title">Connect over MCP</h2><p>Point an MCP client at this site’s <code>/mcp</code> endpoint, or run the local stdio server. After the client initializes, it can list tools and call the rates tools below.</p></div>
<div class="connect-list">
<article class="connect-card"><h3>Hosted Streamable HTTP</h3><p class="measure">Use the current site origin plus <code>/mcp</code>. A browser JSON view of the live tool list is at <a href="/v1/mcp/tools">/v1/mcp/tools</a>.</p></article>
<article class="connect-card"><h3>Local stdio</h3><p class="measure">From a clone of this repository, run <code>npm run mcp</code>. That starts the same PriceMCP server on standard input and output.</p></article>
</div>
<div class="example-list" style="margin-top:12px">
${exampleBlock('example-http', 'Initialize, then call a rates tool', CONNECT_HTTP)}
${exampleBlock('example-config', 'MCP client config for this site', CONNECT_CONFIG)}
${exampleBlock('example-stdio', 'MCP client config for local stdio', CONNECT_STDIO)}
</div>
</section>

<section class="rates-section" id="tools" aria-labelledby="tools-title">
<div class="section-head"><h2 id="tools-title">Rates tools</h2><p>These four read-only tools return the stored official snapshots used by the consumer pages. Optional filters narrow the result. If nothing matches, the tool says so instead of inventing a figure.</p></div>
<div class="tool-list">
<article class="tool-card"><p class="place">get_exchange_rates</p><p class="product">Optional filters: base, quote, source</p><p class="measure">Official timestamped exchange-rate quotes. Each quote keeps its source, source URL, observation time, and terms. Quotes are not ranked.</p></article>
<article class="tool-card"><p class="place">get_mortgage_rates</p><p class="product">Optional filters: country, source, rate_type</p><p class="measure">Published housing-loan figures labeled by country, loan type or term, whether the rate is fixed or variable, and what the figure measures, such as a national average, lender survey, or posted rate. These are not central-bank policy rates and not a personal mortgage offer.</p></article>
<article class="tool-card"><p class="place">get_inflation_rates</p><p class="product">Optional filters: country, source</p><p class="measure">Official inflation quotes labeled by what the figure measures, such as headline CPI year over year or an annual average, and the period it covers. Each quote keeps its source, publication date, and terms.</p></article>
<article class="tool-card"><p class="place">get_cost_of_living</p><p class="product">Optional filters: country, source</p><p class="measure">For each country, what one US dollar is worth in purchasing power, using a stated purchasing-power price level and year. This is a national comparison, not a precise personal budget.</p></article>
</div>
<p class="note">The same snapshots are also available as JSON at <a href="/v1/fx">/v1/fx</a>, <a href="/v1/mortgages">/v1/mortgages</a>, <a href="/v1/inflation">/v1/inflation</a>, and <a href="/v1/cost-of-living">/v1/cost-of-living</a>.</p>
</section>

<section class="rates-section" id="examples" aria-labelledby="examples-title">
<div class="section-head"><h2 id="examples-title">Copyable examples</h2><p>Copy a <code>tools/call</code> payload into your MCP client after it has connected. Country filters use a 2-letter ISO code. Currency filters use a 3-letter ISO code.</p></div>
<div class="example-list">
${exampleBlock('example-fx', 'Look up US dollar to yen', EXAMPLES.exchange)}
${exampleBlock('example-mortgage', 'Look up US fixed mortgage rates', EXAMPLES.mortgage)}
${exampleBlock('example-inflation', 'Look up US inflation', EXAMPLES.inflation)}
${exampleBlock('example-cost', 'Look up Japan cost of living', EXAMPLES.cost)}
</div>
</section>

<section class="rates-section" id="try" aria-labelledby="try-title">
<div class="section-head"><h2 id="try-title">Try a query</h2><p>These buttons call the same read-only MCP server through this site. The response is the stored official snapshot, with source, date, and terms. Nothing here invents a missing rate.</p></div>
<article class="try-card">
<h3>Run a rates tool</h3>
<div class="try-row">
<button type="button" class="try" data-tool="get_exchange_rates" data-args='{"base":"USD","quote":"JPY"}'>USD to JPY</button>
<button type="button" class="try" data-tool="get_mortgage_rates" data-args='{"country":"US","rate_type":"fixed"}'>US fixed mortgages</button>
<button type="button" class="try" data-tool="get_inflation_rates" data-args='{"country":"US"}'>US inflation</button>
<button type="button" class="try" data-tool="get_cost_of_living" data-args='{"country":"JP"}'>Japan cost of living</button>
</div>
<p class="try-status" id="try-status" role="status" aria-live="polite">Choose a query to see the MCP response.</p>
<div class="quote-summary" id="try-summary" hidden></div>
<details class="full-response"><summary>Full MCP response</summary><pre id="try-response"><code>Waiting…</code></pre></details>
</article>
</section>

<section class="rates-section" id="sources" aria-labelledby="sources-title">
<div class="section-head"><h2 id="sources-title">Sources and attribution</h2><p>PriceMCP uses free, public, keyless official or openly licensed sources. Credit the source named on each quote and follow that source’s terms. Sources are listed by identifier, without ranking one above another.</p></div>
</section>
${sourceSection('sources-fx', 'Exchange-rate sources', 'Each exchange-rate quote names the central bank or official publisher, the observation date, and the reuse terms.', fxSources)}
${sourceSection('sources-mortgages', 'Mortgage-rate sources', 'Each mortgage figure is a published housing-loan rate, survey, or average. It is not a central-bank policy rate.', mortgageSources)}
${sourceSection('sources-inflation', 'Inflation sources', 'Each inflation figure is labeled by the index and period the source published, such as headline CPI year over year.', inflationSources)}
${sourceSection('sources-cost', 'Cost-of-living sources', 'Each cost-of-living figure states the purchasing-power measure and year. It is a national comparison, not a precise personal budget.', costSources)}
</main>
<footer class="footer">PriceMCP shows official published rates with source, date, and terms. Confirm details with the original source before making a decision. This page is for connecting agents; people can look up the same figures on the <a href="/">rates home screen</a>. The earlier Apple price pages remain at <a href="/apple">/apple</a> and <a href="/cheap-apples">Cheap Apples</a>.</footer>
<script>
(()=>{
  const origin=location.origin;
  document.querySelectorAll('pre code').forEach(node=>{node.textContent=node.textContent.replaceAll('ORIGIN',origin)});
  document.querySelectorAll('.copy').forEach(button=>{
    button.addEventListener('click',async()=>{
      const target=document.getElementById(button.getAttribute('data-copy'));
      const text=target?target.textContent:'';
      try{
        if(!navigator.clipboard||!navigator.clipboard.writeText)throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(text);
        button.textContent='Copied';button.classList.add('copied');button.setAttribute('aria-live','polite');setTimeout(()=>{button.textContent='Copy';button.classList.remove('copied')},1600)
      }catch{button.textContent='Copy failed'}
    });
  });
  const status=document.getElementById('try-status'),output=document.getElementById('try-response'),summary=document.getElementById('try-summary');
  const day=value=>String(value||'').slice(0,10);
  const num=value=>Number.isFinite(Number(value))?Number(value).toLocaleString('en-US',{maximumFractionDigits:4}):String(value??'');
  const quoteLine=quote=>{
    const line=document.createElement('div');line.className='quote-line';
    const title=document.createElement('strong');
    const detail=document.createElement('p');detail.className='measure';
    const stale=quote.freshness&&quote.freshness.notice?quote.freshness.notice:'';
    if(quote.kind==='exchange_rate'){
      title.textContent=quote.base+' → '+quote.quote+' · '+num(quote.rate);
      detail.textContent=[quote.source_name,day(quote.observed_at),quote.attribution,quote.terms,stale].filter(Boolean).join(' · ');
    }else if(quote.kind==='mortgage_rate'){
      title.textContent=(quote.country_name||quote.country)+' · '+num(quote.rate)+'% · '+(quote.product||quote.loan_type||'mortgage')+' · '+(quote.rate_type||'');
      detail.textContent=[quote.measure,quote.source_name,day(quote.observed_at),quote.attribution,stale].filter(Boolean).join(' · ');
    }else if(quote.kind==='inflation'){
      title.textContent=(quote.country_name||quote.country)+' · '+num(quote.value)+(quote.unit==='percent'?'%':'')+' · '+(quote.measure||'inflation');
      detail.textContent=[quote.period,quote.source_name,day(quote.observed_at||quote.published_at),quote.attribution,stale].filter(Boolean).join(' · ');
    }else{
      title.textContent=(quote.country_name||quote.country)+' · 1 US dollar is worth '+num(quote.usd_purchasing_power??quote.value)+' in purchasing power';
      detail.textContent=[quote.measure,quote.period,quote.source_name,day(quote.observed_at),quote.attribution,stale].filter(Boolean).join(' · ');
    }
    line.append(title,detail);return line;
  };
  document.querySelectorAll('.try').forEach(button=>{
    button.addEventListener('click',async()=>{
      const tool=button.getAttribute('data-tool'),args=JSON.parse(button.getAttribute('data-args')||'{}');
      status.textContent='Calling '+tool+' over MCP…';
      output.textContent='Waiting…';
      summary.hidden=true;summary.replaceChildren();
      try{
        const response=await fetch('/v1/mcp/invoke',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({tool,arguments:args})});
        const data=await response.json();
        if(!response.ok)throw new Error(data.error||data.message||('HTTP '+response.status));
        const payload=data.response??data;
        output.textContent=JSON.stringify(payload,null,2);
        const quotes=payload&&Array.isArray(payload.quotes)?payload.quotes:[];
        quotes.forEach(quote=>summary.appendChild(quoteLine(quote)));
        summary.hidden=!quotes.length;
        const freshness=payload&&payload.freshness&&payload.freshness.notice?(' '+payload.freshness.notice):'';
        status.textContent=tool+' returned '+quotes.length+' stored quote'+(quotes.length===1?'':'s')+'. Each quote keeps its source, date, and terms.'+freshness;
      }catch(error){
        status.textContent='The MCP query failed. PriceMCP does not invent a missing rate.';
        output.textContent=error instanceof Error?error.message:'MCP query failed';
      }
    });
  });
})();
</script>
${webMcpClientScript}
</body></html>`;
}
