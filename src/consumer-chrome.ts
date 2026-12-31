export const CONSUMER_PRODUCT_TITLE = 'PriceMCP — mortgage rates, exchange rates, inflation, and cost of living';
export const CONSUMER_PRODUCT_DESCRIPTION =
  'Look up official mortgage rates, exchange rates, inflation, and cost of living worldwide. Every figure keeps its source and date.';
export const OG_IMAGE_PATH = '/og.png';
export const OG_IMAGE_ALT = 'PriceMCP worldwide official mortgage rates, exchange rates, inflation, and cost of living';

export type ConsumerNavId = 'home' | 'countries' | 'convert' | 'payment' | 'dollar' | 'compare' | 'favorites' | 'guide' | 'developer';

export interface ConsumerPageContext {
  origin?: string;
  path?: string;
}

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

export function absoluteUrl(origin: string | undefined, path: string): string {
  const safePath = path.startsWith('/') ? path : `/${path}`;
  const base = String(origin || '').replace(/\/$/, '');
  return base ? `${base}${safePath}` : safePath;
}

export function requestOrigin(headers: Record<string, unknown>, protocol = 'http'): string {
  const forwardedProto = String(headers['x-forwarded-proto'] || protocol || 'http').split(',')[0]!.trim() || 'http';
  const host = String(headers['x-forwarded-host'] || headers.host || '').split(',')[0]!.trim();
  return host ? `${forwardedProto}://${host}` : '';
}

export function consumerHead(options: {
  title: string;
  description: string;
  path: string;
  origin?: string;
}): string {
  const title = esc(options.title);
  const description = esc(options.description);
  const url = esc(absoluteUrl(options.origin, options.path));
  const image = esc(absoluteUrl(options.origin, OG_IMAGE_PATH));
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${url}"><meta property="og:site_name" content="PriceMCP"><meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${url}"><meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(OG_IMAGE_ALT)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}"><meta name="theme-color" content="#5b4dff">`;
}

export function skipLink(): string {
  return `<a class="skip-link" href="#content">Skip to content</a>`;
}

export function brandMark(): string {
  return `<span class="mark" aria-hidden="true">$</span>`;
}

export function sourceAnchor(name: string, url: string | null): string {
  if (!url) return esc(name);
  return `<a href="${esc(url)}" target="_blank" rel="nofollow noopener">${esc(name)}<span class="visually-hidden"> (opens in a new tab)</span></a>`;
}

const NAV_LINKS: { id: ConsumerNavId; href: string; label: string }[] = [
  { id: 'home', href: '/', label: 'Home' },
  { id: 'countries', href: '/countries', label: 'Countries' },
  { id: 'convert', href: '/convert', label: 'Convert' },
  { id: 'payment', href: '/payment', label: 'Mortgage' },
  { id: 'dollar', href: '/dollar', label: 'Dollar' },
  { id: 'compare', href: '/compare', label: 'Compare' },
  { id: 'favorites', href: '/#favorites', label: 'Saved' }
];

const MORE_LINKS: { id: ConsumerNavId; href: string; label: string }[] = [
  { id: 'guide', href: '/guide', label: 'What the labels mean' },
  { id: 'developer', href: '/developer', label: 'Developer' }
];

const DOCK_LINKS: { id: ConsumerNavId; href: string; label: string }[] = [
  { id: 'home', href: '/', label: 'Home' },
  { id: 'countries', href: '/countries', label: 'Countries' },
  { id: 'convert', href: '/convert', label: 'Convert' },
  { id: 'payment', href: '/payment', label: 'Mortgage' },
  { id: 'favorites', href: '/#favorites', label: 'Saved' }
];

export function consumerHeader(current: ConsumerNavId = 'home', extras: { compareHref?: string; convertHref?: string } = {}): string {
  const links = NAV_LINKS.map((item) => {
    const href = item.id === 'compare' && extras.compareHref ? extras.compareHref : item.id === 'convert' && extras.convertHref ? extras.convertHref : item.href;
    const currentAttr = item.id === current ? ' aria-current="page"' : '';
    return `<a href="${esc(href)}"${currentAttr}>${esc(item.label)}</a>`;
  }).join('');
  const more = MORE_LINKS.map((item) => {
    const currentAttr = item.id === current ? ' aria-current="page"' : '';
    return `<a href="${item.href}"${currentAttr}>${esc(item.label)}</a>`;
  }).join('');
  return `<header class="top"><div class="top-inner"><a class="brand" href="/">${brandMark()}PriceMCP</a><nav aria-label="Rate sections">${links}<details class="nav-more"><summary>More</summary><div class="nav-more-panel">${more}</div></details></nav></div></header>`;
}

export function consumerDock(current: ConsumerNavId = 'home'): string {
  const links = DOCK_LINKS.map((item) => {
    const currentAttr = item.id === current ? ' aria-current="page"' : '';
    return `<a href="${item.href}"${currentAttr}><span>${esc(item.label)}</span></a>`;
  }).join('');
  return `<nav class="dock" aria-label="Main">${links}</nav>`;
}

export function consumerFooter(): string {
  return `<footer class="footer">Official published figures, each with source, date, and what it measures. General information, not personal financial advice. <a href="/guide">What the labels mean</a> · <a href="/developer">Developer</a> · <a href="/mcp">MCP</a></footer>`;
}

export function infoToggle(summary: string, body: string): string {
  return `<details class="info-toggle"><summary>${esc(summary)}</summary><div class="info-body">${body}</div></details>`;
}

export function sharePanel(path: string, heading: string, note: string, origin?: string): string {
  const href = absoluteUrl(origin, path);
  return `<section class="share" data-share data-share-url="${esc(path)}" aria-labelledby="share-title">
<h2 id="share-title">${esc(heading)}</h2>
<p class="note">${esc(note)}</p>
<p class="share-url"><a href="${esc(path)}">${esc(href)}</a></p>
<div class="share-actions">
<button type="button" class="share-copy" data-share-copy>Copy link</button>
<button type="button" class="share-native" data-share-native hidden>Share</button>
</div>
<p class="share-status" data-share-status role="status" aria-live="polite"></p>
</section>`;
}

export const consumerNavCss = `
.top nav a{display:inline-flex;align-items:center;min-height:44px}
.nav-more{position:relative}
.nav-more summary{list-style:none;cursor:pointer;min-height:44px;display:inline-flex;align-items:center;font-size:14px;font-weight:800}
.nav-more summary::-webkit-details-marker{display:none}
.nav-more-panel{position:absolute;right:0;top:calc(100% + 6px);min-width:200px;padding:8px;background:#fff;border:1px solid var(--line,#dfe3f2);border-radius:16px;box-shadow:0 16px 40px #10122522;display:grid;gap:4px;z-index:20}
.nav-more-panel a{padding:8px 10px;border-radius:10px}
.dock{display:none}
@media(max-width:860px){
.top nav{display:none}
.dock{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));position:fixed;left:0;right:0;bottom:0;z-index:12;background:rgba(255,255,255,.94);backdrop-filter:blur(16px);border-top:1px solid var(--line,#dfe3f2);padding:6px 6px calc(8px + env(safe-area-inset-bottom));gap:4px}
.dock a{display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:14px;text-decoration:none;color:var(--ink,#101225);font-size:12px;font-weight:800}
.dock a[aria-current="page"]{background:#ecebff;color:#3b31d4}
body{padding-bottom:76px}
}
`;

export const scrollToResultsScript = `<script>
(()=>{
  if(!location.search)return;
  const target=document.getElementById('results')||document.getElementById('search-status')||document.getElementById('definition-flag');
  if(!target)return;
  const header=document.querySelector('.top');
  const offset=(header?header.getBoundingClientRect().height:0)+12;
  const top=Math.max(0,window.scrollY+target.getBoundingClientRect().top-offset);
  window.scrollTo({top,behavior:'smooth'});
  if(typeof target.focus==='function')target.setAttribute('tabindex','-1'),target.focus({preventScroll:true});
})();
</script>`;

export const consumerA11yCss = `
.skip-link{position:absolute;left:12px;top:-56px;z-index:30;background:#c8ff3d;color:#101225;padding:10px 14px;border-radius:10px;font-weight:800;text-decoration:none}
.skip-link:focus,.skip-link:focus-visible{top:12px;outline:3px solid #101225;outline-offset:2px}
.visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
#content:focus{outline:none}
a:focus-visible,button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #5b4dff;outline-offset:2px}
.top a:focus-visible,.top button:focus-visible,.dock a:focus-visible{outline-color:#5b4dff}
.search input:focus-visible,.amount-form input:focus-visible,.tools input:focus-visible,.tools select:focus-visible,.convert-form input:focus-visible,.convert-form select:focus-visible,.pay-form input:focus-visible,.pay-form select:focus-visible,.compare-form select:focus-visible{outline:3px solid #5b4dff;outline-offset:2px}
.share{margin:18px 0 0;padding:16px;background:var(--card,#fff);border:1px solid var(--line,#dfe3f2);border-radius:20px}
.share h2{font-family:inherit;font-size:20px;margin:0 0 8px;letter-spacing:-.04em;font-weight:800}
.share .note{margin:0}
.share-url{margin:10px 0 0;overflow-wrap:anywhere;font-size:14px}
.share-url a{font-weight:750}
.share-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.share-copy,.share-native{border:0;border-radius:14px;background:var(--teal,#5b4dff);color:#fff;padding:10px 14px;font:inherit;font-weight:800;min-height:44px;cursor:pointer}
.share-native{background:var(--teal-dark,#3b31d4)}
.share-status{margin:10px 0 0;color:var(--muted,#5b6178);font-size:14px;min-height:1.2em}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media(max-width:640px){.share-copy,.share-native{width:100%}}
`;

export const consumerThemeCss = `
:root{--ink:#101225;--muted:#5b6178;--line:#dfe3f2;--paper:#ffffff;--bg:#eef1ff;--teal:#5b4dff;--teal-dark:#3b31d4;--coral:#ff4d3a;--card:#ffffff;--lime:#c8ff3d;--pop:#ff4d8d}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:radial-gradient(1100px 480px at 8% -12%,#d7d2ff 0,transparent 58%),radial-gradient(900px 420px at 100% -8%,#ffd4ea 0,transparent 52%),var(--bg);color:var(--ink);font-family:"Avenir Next","Segoe UI",ui-sans-serif,system-ui,-apple-system,sans-serif}
a{color:var(--teal-dark)}
button,input,select,textarea{font:inherit}
.top{position:sticky;top:0;z-index:8;background:rgba(255,255,255,.88);color:var(--ink);backdrop-filter:blur(18px);border-bottom:1px solid #ffffffcc}
.top-inner{max-width:1120px;margin:auto;padding:12px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px}
.brand{display:flex;align-items:center;gap:10px;color:var(--ink);text-decoration:none;font-weight:850;letter-spacing:-.05em;font-size:22px}
.mark{width:36px;height:36px;border-radius:12px;background:linear-gradient(135deg,#5b4dff,#ff4d8d);color:#fff;display:grid;place-items:center;font-size:18px;font-weight:850}
.top nav{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.top nav a,.nav-more summary{color:var(--ink);text-decoration:none;font-size:14px;font-weight:800;white-space:nowrap;padding:8px 10px;border-radius:999px}
.top nav a[aria-current="page"],.nav-more summary:hover,.top nav a:hover{background:#ecebff;color:var(--teal-dark)}
#webmcp-status{display:none!important}
.wrap{max-width:1120px;margin:auto;padding:22px 16px 80px}
.kicker{margin:0;color:var(--teal);font-size:12px;font-weight:850;letter-spacing:.14em;text-transform:uppercase}
h1,h2,h3,.share h2,.favorites h2,.explain h2,.flag h2,.copy-figures h2,.section-head h2,.guide-section h2,.currency-identity h2,.compare-start h2,.convert-start h2,.follow-country h2{font-family:inherit;font-weight:850;letter-spacing:-.05em}
h1{font-size:clamp(34px,7vw,64px);line-height:.98;margin:10px 0 12px}
.lead,.note,.explain p,.flag p,.section-head p,.guide-section p{color:var(--muted)}
.figure,.glance-value,.worth,.spot-value{font-variant-numeric:tabular-nums;font-weight:850;letter-spacing:-.05em}
.rate-card,.glance-card,.compare-card,.guide-item,.favorite-card,.tool-card,.example,.source-card,.connect-card,.try-card,.card{background:var(--card);border:1px solid var(--line);border-radius:22px;box-shadow:0 10px 28px #1012250d}
.search,.amount-form,.tools,.convert-form,.pay-form,.compare-form{background:#fff;border:1px solid var(--line);border-radius:20px;box-shadow:0 12px 32px #10122512}
.search button,.amount-form button,.tools button,.convert-form button,.pay-form button,.compare-form button,.copy-figures-button,.follow[aria-pressed="true"]{background:var(--teal);color:#fff}
.chip{border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:999px}
.chip[aria-current="page"]{background:var(--teal);border-color:var(--teal);color:#fff}
.empty{border:1px dashed #c5cbe0;background:#f7f8ff;color:var(--muted)}
.explain,.flag,.currency-identity,.compare-start,.convert-start,.copy-figures,.follow-country{background:#fff;border:1px solid var(--line);border-radius:20px}
.footer{max-width:1120px;margin:auto;padding:20px 16px 36px;color:var(--muted);font-size:13px;line-height:1.55}
.footer a{color:var(--teal-dark);font-weight:750}
.info-toggle{margin:10px 0 0}
.info-toggle summary{cursor:pointer;font-size:13px;font-weight:800;color:var(--teal-dark);min-height:44px;display:flex;align-items:center}
.info-body{color:var(--muted);font-size:14px;line-height:1.5}
.info-body p{margin:8px 0 0}
.caption{margin:6px 0 0;color:var(--muted);font-size:12px;line-height:1.4}
@media(max-width:860px){
.top-inner{padding:10px 14px;flex-direction:row;align-items:center}
.top nav{display:none}
.wrap{padding-top:14px;padding-bottom:28px}
h1{font-size:clamp(30px,9vw,44px)}
}
`;

export const shareClientScript = `<script>
(()=>{
  const panel=document.querySelector('[data-share]');
  if(!panel)return;
  const path=panel.getAttribute('data-share-url')||location.pathname+location.search;
  const status=panel.querySelector('[data-share-status]');
  const copy=panel.querySelector('[data-share-copy]');
  const share=panel.querySelector('[data-share-native]');
  const absolute=()=>{try{return new URL(path,location.origin).href}catch{return location.href}};
  const say=message=>{if(status)status.textContent=message};
  if(share&&navigator.share){
    share.hidden=false;
    share.addEventListener('click',async()=>{
      try{await navigator.share({title:document.title,url:absolute()});say('Shared this link.')}
      catch(error){if(!error||error.name!=='AbortError')say('Could not share. Copy the link instead.')}
    });
  }
  if(copy)copy.addEventListener('click',async()=>{
    const href=absolute();
    try{
      if(!navigator.clipboard||!navigator.clipboard.writeText)throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(href);
      say('Link copied.');
    }catch{say('Copy this link: '+href)}
  });
})();
</script>`;
