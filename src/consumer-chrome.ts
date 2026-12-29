export const CONSUMER_PRODUCT_TITLE = 'PriceMCP — mortgage rates, exchange rates, inflation, and cost of living';
export const CONSUMER_PRODUCT_DESCRIPTION =
  'Look up official mortgage rates, exchange rates, inflation, and cost of living worldwide. Every figure keeps its source and date.';
export const OG_IMAGE_PATH = '/og.png';
export const OG_IMAGE_ALT = 'PriceMCP worldwide official mortgage rates, exchange rates, inflation, and cost of living';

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
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${url}"><meta property="og:site_name" content="PriceMCP"><meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${url}"><meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(OG_IMAGE_ALT)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}"><meta name="theme-color" content="#123c3b">`;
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
@media(max-width:640px){
.top nav{flex-wrap:nowrap;overflow-x:auto;width:100%;gap:12px;padding:0 2px 6px;-webkit-overflow-scrolling:touch;scrollbar-width:thin}
.top nav a{flex:0 0 auto;min-height:44px;padding:10px 2px}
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
.skip-link{position:absolute;left:12px;top:-56px;z-index:30;background:#f0c36a;color:#123c3b;padding:10px 14px;border-radius:10px;font-weight:800;text-decoration:none}
.skip-link:focus,.skip-link:focus-visible{top:12px;outline:3px solid #123c3b;outline-offset:2px}
.visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
#content:focus{outline:none}
a:focus-visible,button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #0f6e6b;outline-offset:2px}
.top a:focus-visible,.top button:focus-visible{outline-color:#f0c36a}
.search input:focus-visible,.amount-form input:focus-visible,.tools input:focus-visible,.tools select:focus-visible,.convert-form input:focus-visible,.convert-form select:focus-visible,.pay-form input:focus-visible,.pay-form select:focus-visible,.compare-form select:focus-visible{outline:3px solid #0f6e6b;outline-offset:2px}
.share{margin:18px 0 0;padding:16px;background:var(--card,#fffdf9);border:1px solid var(--line,#e4ddd2);border-radius:18px}
.share h2{font-family:Georgia,"Iowan Old Style",serif;font-size:22px;margin:0 0 8px;letter-spacing:-.03em}
.share .note{margin:0}
.share-url{margin:10px 0 0;overflow-wrap:anywhere;font-size:14px}
.share-url a{font-weight:750}
.share-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.share-copy,.share-native{border:0;border-radius:12px;background:var(--teal,#0f6e6b);color:#fff;padding:10px 14px;font:inherit;font-weight:800;min-height:44px;cursor:pointer}
.share-native{background:var(--teal-dark,#0b4f4d)}
.share-status{margin:10px 0 0;color:var(--muted,#5d6778);font-size:14px;min-height:1.2em}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media(max-width:640px){.share-copy,.share-native{width:100%}}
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
