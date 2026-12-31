export const FAVORITES_STORAGE_KEY = 'pricemcp-favorites-v1';
export const MAX_FAVORITE_COUNTRIES = 24;
export const MAX_FAVORITE_CURRENCIES = 24;

export type FavoriteKind = 'country' | 'currency';

export interface FavoritesState {
  countries: string[];
  currencies: string[];
}

export interface FavoriteFigure {
  value: string;
  label: string;
  source: string;
  date: string;
  href: string;
  notice?: string | null;
  change: string;
}

export interface FavoriteCountryEntry {
  code: string;
  name: string;
  mortgage: FavoriteFigure | null;
  inflation: FavoriteFigure | null;
  cost: FavoriteFigure | null;
}

export interface FavoriteCurrencyEntry {
  code: string;
  name: string;
  usd: FavoriteFigure | null;
}

export interface FavoritesCatalog {
  countries: FavoriteCountryEntry[];
  currencies: FavoriteCurrencyEntry[];
}

const COUNTRY_CODE = /^(?:[A-Z]{2}|EA|EU)$/;
const CURRENCY_CODE = /^[A-Z]{3}$/;

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

export const emptyFavorites = (): FavoritesState => ({ countries: [], currencies: [] });

export function isFavoriteCountryCode(value: unknown): value is string {
  return typeof value === 'string' && COUNTRY_CODE.test(value);
}

export function isFavoriteCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && CURRENCY_CODE.test(value);
}

const uniqueCodes = (values: unknown, valid: (value: unknown) => value is string, limit: number) => {
  if (!Array.isArray(values)) return [];
  const codes: string[] = [];
  for (const value of values) {
    const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
    if (!valid(code) || codes.includes(code)) continue;
    codes.push(code);
    if (codes.length >= limit) break;
  }
  return codes;
};

export function parseFavorites(raw: unknown): FavoritesState {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return emptyFavorites();
    }
  }
  if (!value || typeof value !== 'object') return emptyFavorites();
  const record = value as { countries?: unknown; currencies?: unknown };
  return {
    countries: uniqueCodes(record.countries, isFavoriteCountryCode, MAX_FAVORITE_COUNTRIES),
    currencies: uniqueCodes(record.currencies, isFavoriteCurrencyCode, MAX_FAVORITE_CURRENCIES)
  };
}

export function serializeFavorites(state: FavoritesState): string {
  return JSON.stringify(parseFavorites(state));
}

export function toggleFavorite(state: FavoritesState, kind: FavoriteKind, code: string): FavoritesState {
  const current = parseFavorites(state);
  const normalized = code.trim().toUpperCase();
  if (kind === 'country') {
    if (!isFavoriteCountryCode(normalized)) return current;
    if (current.countries.includes(normalized)) {
      return { ...current, countries: current.countries.filter((item) => item !== normalized) };
    }
    if (current.countries.length >= MAX_FAVORITE_COUNTRIES) return current;
    return { ...current, countries: [...current.countries, normalized] };
  }
  if (!isFavoriteCurrencyCode(normalized)) return current;
  if (current.currencies.includes(normalized)) {
    return { ...current, currencies: current.currencies.filter((item) => item !== normalized) };
  }
  if (current.currencies.length >= MAX_FAVORITE_CURRENCIES) return current;
  return { ...current, currencies: [...current.currencies, normalized] };
}

export function unfollowFavorite(state: FavoritesState, kind: FavoriteKind, code: string): FavoritesState {
  const current = parseFavorites(state);
  const normalized = code.trim().toUpperCase();
  if (kind === 'country') {
    if (!isFavoriteCountryCode(normalized) || !current.countries.includes(normalized)) return current;
    return { ...current, countries: current.countries.filter((item) => item !== normalized) };
  }
  if (!isFavoriteCurrencyCode(normalized) || !current.currencies.includes(normalized)) return current;
  return { ...current, currencies: current.currencies.filter((item) => item !== normalized) };
}

export function favoriteRank(codes: string[], favorites: string[]): number {
  let rank = Number.POSITIVE_INFINITY;
  for (const code of codes) {
    const index = favorites.indexOf(code);
    if (index >= 0 && index < rank) rank = index;
  }
  return rank;
}

export function orderByFavorites<T>(items: T[], favorites: string[], codesOf: (item: T) => string[]): T[] {
  return items
    .map((item, index) => ({ item, index, rank: favoriteRank(codesOf(item), favorites) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.item);
}

const textLine = (...parts: Array<string | null | undefined>) => parts.filter((part) => String(part || '').trim()).join('\n');

function favoriteFigurePlainText(title: string, figure: FavoriteFigure | null, missing: string, extra?: string): string {
  if (!figure) return missing;
  return textLine(
    title,
    figure.value ? `Figure: ${figure.value}` : null,
    figure.label ? `What this measures: ${figure.label}` : null,
    extra || null,
    figure.change || null,
    figure.source ? `Source: ${figure.source}` : null,
    figure.date ? `Date: ${figure.date}` : null,
    figure.notice || null
  );
}

export function favoritesFiguresPlainText(catalog: FavoritesCatalog, state: FavoritesState): string {
  const parsed = parseFavorites(state);
  if (!parsed.countries.length && !parsed.currencies.length) {
    return [
      'Followed countries and currencies — official published figures',
      'PriceMCP',
      'This is general information, not personal financial advice.',
      'No countries or currencies are followed in this browser. PriceMCP does not invent a followed list.'
    ].join('\n');
  }

  const countryByCode = new Map(catalog.countries.map((item) => [item.code, item]));
  const currencyByCode = new Map(catalog.currencies.map((item) => [item.code, item]));
  const blocks = [
    'Followed countries and currencies — official published figures',
    'PriceMCP',
    'This is general information, not personal financial advice.',
    'These are the countries and currencies followed in this browser, in the order they were followed. No country, currency, or source is ranked above another.',
    'Each figure keeps its source, date, and what it measures. If a figure is missing, this text says so instead of inventing one.',
    'Cost of living is a national comparison, not a precise personal budget.'
  ];

  for (const code of parsed.countries) {
    const entry = countryByCode.get(code) || { code, name: code, mortgage: null, inflation: null, cost: null };
    const name = entry.name || code;
    blocks.push('', name);
    blocks.push(favoriteFigurePlainText(
      'Mortgage rate',
      entry.mortgage,
      `No stored official mortgage rate is available for ${name}. PriceMCP does not invent missing rates.`,
      'This is a published housing-loan figure, not a central-bank policy rate and not a personal mortgage offer.'
    ));
    blocks.push('');
    blocks.push(favoriteFigurePlainText(
      'Inflation',
      entry.inflation,
      `No stored official inflation figure is available for ${name}. PriceMCP does not invent missing rates.`
    ));
    blocks.push('');
    const budgetNote = entry.cost?.label.includes('not a precise personal budget')
      ? undefined
      : 'This is a national comparison, not a precise personal budget.';
    blocks.push(favoriteFigurePlainText(
      'Cost of living',
      entry.cost,
      `No stored cost-of-living figure is available for ${name}. PriceMCP does not invent one.`,
      budgetNote
    ));
  }

  for (const code of parsed.currencies) {
    const entry = currencyByCode.get(code) || { code, name: code, usd: null };
    const heading = entry.name && entry.name !== code ? `${code} · ${entry.name}` : code;
    blocks.push('', heading);
    blocks.push(favoriteFigurePlainText(
      'US dollar quote',
      entry.usd,
      `No stored official US dollar quote is available for ${code}. PriceMCP does not invent missing rates.`,
      'This is a quoted conversion, not a bank’s customer price.'
    ));
  }

  return blocks.join('\n');
}

export function followButton(kind: FavoriteKind, code: string, name: string, followedLabel: 'following' | 'unfollow' = 'following'): string {
  const noun = kind === 'country' ? name : code;
  const extra = followedLabel === 'unfollow' ? ' data-followed-label="unfollow"' : '';
  return `<button type="button" class="follow" data-follow="${esc(kind)}" data-code="${esc(code)}" data-name="${esc(name)}"${extra} aria-pressed="false">Follow ${esc(noun)}</button>`;
}

export function followRow(buttons: string): string {
  return buttons ? `<div class="follow-row">${buttons}</div>` : '';
}

export const favoritesCss = `
.top nav a{white-space:nowrap}
.follow-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.follow,.unfollow{border:1px solid var(--line);background:var(--paper);color:var(--teal-dark);border-radius:999px;padding:10px 14px;font-weight:800;cursor:pointer;min-height:44px}
.follow-status{margin:10px 0 0;color:var(--muted);font-size:14px;line-height:1.45;min-height:1.2em}
.follow[aria-pressed="true"]{background:var(--teal);border-color:var(--teal);color:#fff}
.follow:focus-visible,.unfollow:focus-visible{outline:3px solid #0f6e6b55;outline-offset:2px}
.favorites{margin:22px 0 8px;padding:16px;background:var(--card);border:1px solid var(--line);border-radius:18px;scroll-margin-top:88px}
.favorites h2{font-family:Georgia,"Iowan Old Style",serif;font-size:clamp(24px,5vw,32px);margin:0 0 8px;letter-spacing:-.03em}
.favorites .note{margin:0 0 12px}
.favorites-list{display:grid;gap:10px}
.favorite-card{background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:14px}
.favorite-card h3{margin:0;font-size:18px}
.favorite-card h3 a{color:inherit;text-decoration:none;font-weight:800}
.favorite-card h3 a:hover{text-decoration:underline}
.favorite-card h3 a:focus-visible,.favorite-card .history-link a:focus-visible{outline:3px solid #0f6e6b55;outline-offset:2px}
.favorite-card .figure-line{margin:10px 0 0}
.favorite-card .figure-line strong{display:block;font-size:22px;letter-spacing:-.03em}
.favorite-card .label{text-transform:none}
.favorite-card .change{margin:8px 0 0;color:var(--ink);font-size:14px;line-height:1.45;font-weight:700}
.favorite-missing{margin:8px 0 0;color:var(--muted);font-size:14px;line-height:1.45}
.favorites .copy-figures{margin:16px 0 0;padding:16px;background:var(--paper);border:1px solid var(--line);border-radius:16px;scroll-margin-top:88px}
.favorites .copy-figures[hidden]{display:none}
.favorites .copy-figures h3{font-family:Georgia,"Iowan Old Style",serif;font-size:22px;margin:0 0 8px;letter-spacing:-.03em}
.favorites .copy-figures .note{margin:0}
.favorites .copy-figures-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.favorites .copy-figures-button{border:0;border-radius:12px;background:var(--teal);color:#fff;padding:10px 14px;font:inherit;font-weight:800;min-height:44px;cursor:pointer}
.favorites .copy-figures-button:focus-visible{outline:3px solid #0f6e6b55;outline-offset:2px}
.favorites .copy-figures-status{margin:10px 0 0;color:var(--muted);font-size:14px;min-height:1.2em}
.favorites .copy-figures-preview{margin:12px 0 0}
.favorites .copy-figures-preview summary{cursor:pointer;font-weight:750;min-height:44px;display:flex;align-items:center}
.favorites .copy-figures-preview textarea{display:block;width:100%;margin:10px 0 0;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);font:inherit;font-size:14px;line-height:1.45;resize:vertical}
@media(max-width:640px){
.top-inner{align-items:flex-start;flex-direction:column;padding:10px 14px;gap:8px}
.top nav{flex-wrap:nowrap;overflow-x:auto;width:100%;padding-bottom:2px;-webkit-overflow-scrolling:touch;scrollbar-width:thin}
.top nav a{flex:0 0 auto}
.favorites{scroll-margin-top:108px}
.favorite-card h3 a,.favorite-card .history-link a{display:inline-flex;align-items:center;min-height:44px}
.favorites .copy-figures{padding:12px;scroll-margin-top:108px}
.favorites .copy-figures h3{font-size:20px}
.favorites .copy-figures-button{width:100%}
}
`;

export function favoritesCatalogJson(catalog: FavoritesCatalog): string {
  return JSON.stringify(catalog).replace(/</g, '\\u003c');
}

export function favoritesHomeSection(): string {
  return `<section class="favorites" id="favorites" aria-labelledby="favorites-title">
<h2 id="favorites-title">Your favorites</h2>
<p class="note" id="favorites-status" role="status" aria-live="polite">Follow a country or currency to see it first when you come back. Open a followed country to see its mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power together. Each stored figure shows its source, date, and how it changed from the previous published observation, when that earlier figure is stored. If a followed country has no stored cost-of-living figure, PriceMCP says so instead of inventing one. When a cost-of-living figure is shown, it keeps the measure and year, its source, and the note that it is a national comparison, not a precise personal budget. Favorites stay in this browser. No account is needed. You can later unfollow one country or currency without clearing the rest, or copy the followed figures as plain text.</p>
<div class="favorites-list" id="favorites-list"></div>
<div class="copy-figures" id="favorites-copy" data-favorites-copy hidden>
<h3 id="favorites-copy-title">Copy these figures</h3>
<p class="note">Copy the countries and currencies you follow as plain text. Each figure keeps its source, date, and what it measures. If a figure is missing, the copied text says so instead of inventing one.</p>
<div class="copy-figures-actions">
<button type="button" class="copy-figures-button" data-favorites-copy-button>Copy figures</button>
</div>
<p class="copy-figures-status" data-favorites-copy-status role="status" aria-live="polite"></p>
<details class="copy-figures-preview">
<summary>See the plain text</summary>
<label class="visually-hidden" for="favorites-figures-text">Plain-text figures for the countries and currencies you follow</label>
<textarea id="favorites-figures-text" data-favorites-copy-text readonly rows="12"></textarea>
</details>
</div>
</section>`;
}

export const favoritesClientScript = `<script>
(()=>{
  const KEY=${JSON.stringify(FAVORITES_STORAGE_KEY)};
  const MAX_COUNTRIES=${MAX_FAVORITE_COUNTRIES};
  const MAX_CURRENCIES=${MAX_FAVORITE_CURRENCIES};
  const countryOk=code=>/^(?:[A-Z]{2}|EA|EU)$/.test(code);
  const currencyOk=code=>/^[A-Z]{3}$/.test(code);
  const unique=(values,ok,limit)=>{
    const codes=[];
    if(!Array.isArray(values))return codes;
    for(const value of values){
      const code=String(value||'').trim().toUpperCase();
      if(!ok(code)||codes.includes(code))continue;
      codes.push(code);
      if(codes.length>=limit)break;
    }
    return codes;
  };
  const empty=()=>({countries:[],currencies:[]});
  const parse=raw=>{
    try{
      const value=typeof raw==='string'?JSON.parse(raw):raw;
      if(!value||typeof value!=='object')return empty();
      return {countries:unique(value.countries,countryOk,MAX_COUNTRIES),currencies:unique(value.currencies,currencyOk,MAX_CURRENCIES)};
    }catch{return empty()}
  };
  const read=()=>{try{return parse(localStorage.getItem(KEY)||'')}catch{return empty()}};
  const write=state=>{try{localStorage.setItem(KEY,JSON.stringify(parse(state)));return true}catch{return false}};
  const safeHref=value=>{const href=String(value||'');return href.startsWith('/')&&!href.startsWith('//')?href:'/'};
  const catalogNode=document.getElementById('favorites-catalog');
  let catalog={countries:[],currencies:[]};
  if(catalogNode){try{catalog=JSON.parse(catalogNode.textContent||'{}')||catalog}catch{catalog={countries:[],currencies:[]}}}
  const countryByCode=new Map((catalog.countries||[]).map(item=>[item.code,item]));
  const currencyByCode=new Map((catalog.currencies||[]).map(item=>[item.code,item]));
  const status=document.getElementById('favorites-status')||document.getElementById('follow-status');
  const followStatus=document.getElementById('follow-status');
  const list=document.getElementById('favorites-list');
  const copyPanel=document.getElementById('favorites-copy');
  const copyText=document.getElementById('favorites-figures-text');
  const copyButton=copyPanel&&copyPanel.querySelector('[data-favorites-copy-button]');
  const copyStatus=copyPanel&&copyPanel.querySelector('[data-favorites-copy-status]');
  const copyPreview=copyPanel&&copyPanel.querySelector('.copy-figures-preview');
  const setStatus=message=>{if(status)status.textContent=message};
  const sayCopy=message=>{if(copyStatus)copyStatus.textContent=message};
  const line=(...parts)=>parts.filter(part=>String(part||'').trim()).join('\\n');
  const figureText=(title,figure,missing,extra)=>{
    if(!figure)return missing;
    return line(title,figure.value?('Figure: '+figure.value):'',figure.label?('What this measures: '+figure.label):'',extra||'',figure.change||'',figure.source?('Source: '+figure.source):'',figure.date?('Date: '+figure.date):'',figure.notice||'');
  };
  const followedPlainText=state=>{
    if(!state.countries.length&&!state.currencies.length){
      return ['Followed countries and currencies — official published figures','PriceMCP','This is general information, not personal financial advice.','No countries or currencies are followed in this browser. PriceMCP does not invent a followed list.'].join('\\n');
    }
    const blocks=['Followed countries and currencies — official published figures','PriceMCP','This is general information, not personal financial advice.','These are the countries and currencies followed in this browser, in the order they were followed. No country, currency, or source is ranked above another.','Each figure keeps its source, date, and what it measures. If a figure is missing, this text says so instead of inventing one.','Cost of living is a national comparison, not a precise personal budget.'];
    state.countries.forEach(code=>{
      const entry=countryByCode.get(code)||{code,name:code,mortgage:null,inflation:null,cost:null};
      const name=entry.name||code;
      blocks.push('',name);
      blocks.push(figureText('Mortgage rate',entry.mortgage,'No stored official mortgage rate is available for '+name+'. PriceMCP does not invent missing rates.','This is a published housing-loan figure, not a central-bank policy rate and not a personal mortgage offer.'));
      blocks.push('');
      blocks.push(figureText('Inflation',entry.inflation,'No stored official inflation figure is available for '+name+'. PriceMCP does not invent missing rates.'));
      blocks.push('');
      const budgetNote=entry.cost&&String(entry.cost.label||'').includes('not a precise personal budget')?'':'This is a national comparison, not a precise personal budget.';
      blocks.push(figureText('Cost of living',entry.cost,'No stored cost-of-living figure is available for '+name+'. PriceMCP does not invent one.',budgetNote));
    });
    state.currencies.forEach(code=>{
      const entry=currencyByCode.get(code)||{code,name:code,usd:null};
      const heading=entry.name&&entry.name!==code?(code+' · '+entry.name):code;
      blocks.push('',heading);
      blocks.push(figureText('US dollar quote',entry.usd,'No stored official US dollar quote is available for '+code+'. PriceMCP does not invent missing rates.','This is a quoted conversion, not a bank’s customer price.'));
    });
    return blocks.join('\\n');
  };
  const syncCopy=state=>{
    if(!copyPanel||!copyText)return;
    const hasAny=state.countries.length||state.currencies.length;
    copyPanel.hidden=!hasAny;
    copyText.value=hasAny?followedPlainText(state):'';
    if(!hasAny)sayCopy('');
  };
  const cardCodes=card=>{
    const codes=[];
    if(card.dataset.followKind==='country'&&card.dataset.code)codes.push(card.dataset.code);
    else if(card.dataset.country&&countryOk(card.dataset.country))codes.push(card.dataset.country);
    if(card.dataset.base)codes.push(card.dataset.base);
    if(card.dataset.quote)codes.push(card.dataset.quote);
    if(card.dataset.code&&card.dataset.followKind==='currency')codes.push(card.dataset.code);
    return codes;
  };
  const isFavoriteCard=(card,state)=>{
    const codes=cardCodes(card);
    if(card.dataset.followKind==='currency'||card.dataset.base||card.dataset.quote){
      return codes.some(code=>state.currencies.includes(code));
    }
    return codes.some(code=>state.countries.includes(code));
  };
  const rankCard=(card,state)=>{
    const favorites=card.dataset.followKind==='currency'||card.dataset.base||card.dataset.quote?state.currencies:state.countries;
    let rank=Infinity;
    for(const code of cardCodes(card)){
      const index=favorites.indexOf(code);
      if(index>=0&&index<rank)rank=index;
    }
    return rank;
  };
  const reorder=state=>{
    document.querySelectorAll('.rate-list[data-favorites-order]').forEach(listNode=>{
      const cards=[...listNode.querySelectorAll(':scope > .rate-card')];
      if(!cards.length)return;
      cards.map((card,index)=>({card,index,rank:rankCard(card,state)}))
        .sort((a,b)=>a.rank-b.rank||a.index-b.index)
        .forEach(entry=>listNode.appendChild(entry.card));
    });
  };
  const syncButtons=state=>{
    document.querySelectorAll('button.follow').forEach(button=>{
      const kind=button.dataset.follow;
      const code=String(button.dataset.code||'').toUpperCase();
      const name=button.dataset.name||code;
      const on=kind==='currency'?state.currencies.includes(code):state.countries.includes(code);
      const noun=kind==='currency'?code:name;
      const unfollowLabel=button.dataset.followedLabel==='unfollow';
      button.setAttribute('aria-pressed',on?'true':'false');
      button.textContent=on?((unfollowLabel?'Unfollow ':'Following ')+noun):('Follow '+noun);
      if(unfollowLabel){
        button.setAttribute('aria-label',on?(noun+' is followed. Unfollow '+noun+'. The other countries and currencies you follow stay in this browser.'):('Follow '+noun+'. Favorites stay in this browser. No account is needed.'));
      }
    });
  };
  const syncFollowStatus=state=>{
    if(!followStatus)return;
    const button=document.querySelector('button.follow[data-follow="country"]');
    if(!button)return;
    const code=String(button.dataset.code||'').toUpperCase();
    const name=button.dataset.name||code;
    if(state.countries.includes(code)){
      followStatus.textContent='You follow '+name+' in this browser. Use Unfollow to stop following this country. The other countries and currencies you follow stay. Favorites stay in this browser. No account is needed. Each figure on this page still shows its source, date, and what it measures.';
    }else{
      followStatus.textContent='Favorites stay in this browser. No account is needed. Follow this country to see it first when you come back. Each figure on this page still shows its source, date, and what it measures.';
    }
  };
  const addText=(parent,tag,text,className)=>{
    const node=document.createElement(tag);
    if(className)node.className=className;
    node.textContent=text;
    parent.appendChild(node);
    return node;
  };
  const addFigure=(card,title,figure)=>{
    if(!figure)return false;
    const line=document.createElement('p');
    line.className='figure-line';
    addText(line,'span',title,'label');
    addText(line,'strong',figure.value||'');
    if(figure.change)addText(line,'p',figure.change,'change');
    addText(line,'span',figure.label||'','measure');
    const meta=document.createElement('p');
    meta.className='meta';
    meta.textContent=[figure.source,figure.date].filter(Boolean).join(' · ');
    line.appendChild(meta);
    if(figure.notice)addText(line,'p',figure.notice,'freshness');
    if(figure.href){
      const link=document.createElement('a');
      link.href=safeHref(figure.href);
      link.textContent='See how this figure has changed';
      const wrap=document.createElement('p');
      wrap.className='history-link';
      wrap.appendChild(link);
      line.appendChild(wrap);
    }
    card.appendChild(line);
    return true;
  };
  const renderFavorites=state=>{
    if(!list)return;
    list.replaceChildren();
    const hasAny=state.countries.length||state.currencies.length;
    if(!hasAny){
      setStatus('Follow a country or currency to see it first when you come back. Open a followed country to see its mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power together. Each stored figure shows its source, date, and how it changed from the previous published observation, when that earlier figure is stored. If a followed country has no stored cost-of-living figure, PriceMCP says so instead of inventing one. When a cost-of-living figure is shown, it keeps the measure and year, its source, and the note that it is a national comparison, not a precise personal budget. Favorites stay in this browser. No account is needed. You can later unfollow one country or currency without clearing the rest, or copy the followed figures as plain text.');
      syncCopy(state);
      return;
    }
    setStatus('These are the countries and currencies you follow. Open a followed country name to see that country’s mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power together. Use Unfollow on a card to remove that one country or currency. The rest stay in this browser. You can copy the followed figures as plain text. Each stored figure shows its source, date, and how it changed from the previous published observation. If no earlier observation is stored, PriceMCP says so instead of inventing a change. If a followed country has no stored cost-of-living figure, PriceMCP says so instead of inventing one. When a cost-of-living figure is shown, it keeps the measure and year, its source, and the note that it is a national comparison, not a precise personal budget. If a figure is missing, the copied text says so instead of inventing one. Favorites stay in this browser only, and they appear first when you come back. This is general information, not personal financial advice.');
    state.countries.forEach(code=>{
      const entry=countryByCode.get(code)||{code,name:code,mortgage:null,inflation:null,cost:null};
      const card=document.createElement('article');
      card.className='favorite-card';
      card.dataset.country=code;
      const countryHref=safeHref('/country/'+encodeURIComponent(code));
      const heading=document.createElement('h3');
      const nameLink=document.createElement('a');
      nameLink.href=countryHref;
      nameLink.textContent=entry.name||code;
      heading.appendChild(nameLink);
      card.appendChild(heading);
      if(!addFigure(card,'Mortgage rate',entry.mortgage))addText(card,'p','No stored official mortgage rate is available for this country. PriceMCP does not invent missing rates.','favorite-missing');
      if(!addFigure(card,'Inflation',entry.inflation))addText(card,'p','No stored official inflation figure is available for this country. PriceMCP does not invent missing rates.','favorite-missing');
      if(!addFigure(card,'Cost of living',entry.cost))addText(card,'p','No stored cost-of-living figure is available for '+(entry.name||code)+'. PriceMCP does not invent one.','favorite-missing');
      const search=document.createElement('a');
      search.href=countryHref;
      search.textContent='See rates for '+(entry.name||code)+' together';
      const searchWrap=document.createElement('p');
      searchWrap.className='history-link';
      searchWrap.appendChild(search);
      card.appendChild(searchWrap);
      const button=document.createElement('button');
      button.type='button';
      button.className='unfollow';
      button.dataset.unfollow='country';
      button.dataset.code=code;
      button.dataset.name=entry.name||code;
      button.textContent='Unfollow '+(entry.name||code);
      button.setAttribute('aria-label','Unfollow '+(entry.name||code)+'. The other countries and currencies you follow stay in this browser.');
      const unfollowWrap=document.createElement('div');
      unfollowWrap.className='follow-row';
      unfollowWrap.appendChild(button);
      card.appendChild(unfollowWrap);
      list.appendChild(card);
    });
    state.currencies.forEach(code=>{
      const entry=currencyByCode.get(code)||{code,name:code,usd:null};
      const card=document.createElement('article');
      card.className='favorite-card';
      card.dataset.followKind='currency';
      card.dataset.code=code;
      addText(card,'h3',code+(entry.name&&entry.name!==code?' · '+entry.name:''));
      if(!addFigure(card,'US dollar quote',entry.usd)){
        addText(card,'p','No stored official US dollar quote is available for this currency. PriceMCP does not invent missing rates.','favorite-missing');
      }
      const search=document.createElement('a');
      search.href='/?q='+encodeURIComponent(code);
      search.textContent='See published quotes for '+code;
      const searchWrap=document.createElement('p');
      searchWrap.className='history-link';
      searchWrap.appendChild(search);
      card.appendChild(searchWrap);
      const button=document.createElement('button');
      button.type='button';
      button.className='unfollow';
      button.dataset.unfollow='currency';
      button.dataset.code=code;
      button.dataset.name=entry.name||code;
      button.textContent='Unfollow '+code;
      button.setAttribute('aria-label','Unfollow '+code+'. The other countries and currencies you follow stay in this browser.');
      const unfollowWrap=document.createElement('div');
      unfollowWrap.className='follow-row';
      unfollowWrap.appendChild(button);
      card.appendChild(unfollowWrap);
      list.appendChild(card);
    });
    syncCopy(state);
  };
  const apply=state=>{
    renderFavorites(state);
    reorder(state);
    syncButtons(state);
    syncFollowStatus(state);
  };
  if(copyButton&&copyText){
    copyButton.addEventListener('click',async()=>{
      const value=copyText.value||copyText.textContent||'';
      try{
        if(!navigator.clipboard||!navigator.clipboard.writeText)throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(value);
        sayCopy('Figures copied as plain text.');
      }catch{
        if(copyPreview)copyPreview.open=true;
        if(typeof copyText.focus==='function')copyText.focus();
        if(typeof copyText.select==='function')copyText.select();
        sayCopy('Could not copy automatically. Select the plain text and copy it.');
      }
    });
  }
  document.addEventListener('click',event=>{
    const unfollow=event.target&&event.target.closest?event.target.closest('button.unfollow'):null;
    if(unfollow){
      const kind=unfollow.dataset.unfollow==='currency'?'currency':'country';
      const code=String(unfollow.dataset.code||'').toUpperCase();
      const name=unfollow.dataset.name||code;
      const current=read();
      const next=kind==='currency'
        ?{countries:current.countries,currencies:current.currencies.filter(item=>item!==code)}
        :{countries:current.countries.filter(item=>item!==code),currencies:current.currencies};
      if(!write(next)){
        setStatus('This browser could not save favorites. You can still look up every official rate.');
        return;
      }
      const parsed=parse(next);
      apply(parsed);
      if(parsed.countries.length||parsed.currencies.length){
        setStatus((kind==='currency'?code:name)+' is no longer followed. The other countries and currencies you follow stay in this browser. Each remaining figure still shows its source, date, and latest change. Favorites stay in this browser only. No account is needed. This is general information, not personal financial advice.');
      }
      return;
    }
    const button=event.target&&event.target.closest?event.target.closest('button.follow'):null;
    if(!button)return;
    const kind=button.dataset.follow==='currency'?'currency':'country';
    const code=String(button.dataset.code||'').toUpperCase();
    const current=read();
    const listForKind=kind==='currency'?current.currencies:current.countries;
    const already=listForKind.includes(code);
    const limit=kind==='currency'?MAX_CURRENCIES:MAX_COUNTRIES;
    if(!already&&listForKind.length>=limit){
      setStatus('You can follow up to '+limit+' '+(kind==='currency'?'currencies':'countries')+' in this browser.');
      return;
    }
    const next=kind==='currency'
      ?{countries:current.countries,currencies:already?current.currencies.filter(item=>item!==code):[...current.currencies,code]}
      :{countries:already?current.countries.filter(item=>item!==code):[...current.countries,code],currencies:current.currencies};
    if(!write(next)){
      setStatus('This browser could not save favorites. You can still look up every official rate.');
      return;
    }
    apply(parse(next));
    if(followStatus){
      const name=button.dataset.name||code;
      const noun=kind==='currency'?code:name;
      if(already){
        setStatus(noun+' is no longer followed. The other countries and currencies you follow stay in this browser. Favorites stay in this browser only. No account is needed. Each figure on this page still shows its source, date, and what it measures. This is general information, not personal financial advice.');
      }else{
        setStatus(noun+' is now followed. Favorites stay in this browser. No account is needed. Each figure on this page still shows its source, date, and what it measures. This is general information, not personal financial advice.');
      }
    }
  });
  apply(read());
})();
</script>`;
