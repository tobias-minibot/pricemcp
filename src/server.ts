import Fastify from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cron } from 'croner';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { openDatabase, seed, searchProducts, getProduct, getOffers, bestPrice, bestPrices, history, health, recordCollection, listFeaturedProducts, listCatalog } from './db.js';
import { createMcpServer } from './mcp.js';
import { consumerHomePage } from './consumer-home.js';
import { countryListPage } from './country-list.js';
import { countryPage, knownCountries, missingCountryPage } from './country-page.js';
import { developerPage as ratesDeveloperPage } from './developer.js';
import { comparePage } from './compare.js';
import { rateGuidePage } from './rate-guide.js';
import { dollarWorthPage } from './dollar-worth.js';
import { currencyConvertPage } from './currency-convert.js';
import { mortgagePaymentPage } from './mortgage-payment.js';
import { cheapAppleProductPage, cheapAppleSavedPage, cheapApplesPage, companionPage, decisionsPage, flightCompanionPage, homePage, productPage, statusPage } from './web.js';
import { runCollectors, runPriorityCollectors } from './collectors.js';
import { evaluateCollectionHealth, notifyCollectionIssues } from './monitor.js';
import { isIsoDate, parseNaturalPriceQuery, searchPrice } from './price-search.js';
import { catalogSummary } from './subject-catalog.js';
import { createFixedWindowLimiter } from './request-controls.js';
import { loadCostOfLivingSnapshot } from './cost-of-living-snapshot.js';
import { loadFxSnapshot } from './fx-snapshot.js';
import { loadInflationSnapshot } from './inflation-snapshot.js';
import { loadMortgageSnapshot } from './mortgage-snapshot.js';
import { loadRateHistorySnapshot } from './rate-history-snapshot.js';
import { findQuoteForPath, queryRateHistory } from './rate-history.js';
import { missingRatePage, ratePage } from './rate-page.js';
import { costOfLivingSummary, exchangeRateSummary, inflationRateSummary, mortgageRateSummary } from './rates.js';
import { requestOrigin, type ConsumerPageContext } from './consumer-chrome.js';

async function withDiagnosticMcp<T>(db:ReturnType<typeof openDatabase>,options:{allowDemoFlights:boolean;forceDemoFlights?:boolean},run:(client:Client)=>Promise<T>):Promise<T>{
  const [clientTransport,serverTransport]=InMemoryTransport.createLinkedPair();
  const server=createMcpServer(db,{allowWrites:false,...options});
  const client=new Client({name:'pricemcp-infrastructure-console',version:'0.1.0'});
  try{
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    return await run(client);
  }finally{
    await client.close().catch(()=>undefined);
    await server.close().catch(()=>undefined);
  }
}

function diagnosticTrace(data:any,durationMs:number){
  const offers=Array.isArray(data?.offers)?data.offers:[];
  const providers=[...new Set(offers.map((offer:any)=>offer?.provider?.name).filter(Boolean))];
  const provenanceCount=offers.filter((offer:any)=>offer?.source?.url).length;
  const ages=offers.map((offer:any)=>offer?.freshness?.age_seconds).filter((value:any)=>Number.isFinite(value));
  return{
    transport:'Model Context Protocol via the official TypeScript SDK',
    endpoint:'/mcp',
    duration_ms:durationMs,
    canonical_identity:data?.subject?.product_id??(data?.subject?.type==='flight'?`${data.subject.origin}-${data.subject.destination}`:null),
    entity_type:data?.subject?.type??null,
    normalized_offer_count:offers.length,
    provider_count:providers.length,
    providers,
    provenance_urls:provenanceCount,
    freshest_age_seconds:ages.length?Math.min(...ages):null,
    validation:data?.subject?.type==='product'?['unique canonical entity','exact variant','trusted seller','availability','freshness']:['complete itinerary','provider configured or explicit synthetic fixture','comparable total','conditions preserved'],
    ranking_policy:data?.ranking?.policy??null,
    generated_at:new Date().toISOString()
  };
}

export function buildApp(db=openDatabase(),options:{readOnly?:boolean}={}){
  const isDemo=process.env.PRICEMCP_DATASET==='pricemcp-demo-v1';if(!isDemo&&!options.readOnly)seed(db);const app=Fastify({logger:true});
  const publicSearchLimit=Number(process.env.PRICEMCP_PUBLIC_SEARCH_RATE_LIMIT_PER_MINUTE||30);
  if(!Number.isInteger(publicSearchLimit)||publicSearchLimit<1||publicSearchLimit>100000)throw new Error('PRICEMCP_PUBLIC_SEARCH_RATE_LIMIT_PER_MINUTE must be an integer from 1 to 100000');
  const takePublicSearch=createFixedWindowLimiter(publicSearchLimit),limitedPaths=new Set(['/v1/mcp/invoke','/v1/mcp/search','/v1/search-price','/v1/flights']);
  app.addHook('preHandler',async(req,reply)=>{
    const path=req.url.split('?')[0]!;if(!limitedPaths.has(path))return;
    const address=process.env.VERCEL==='1'?String(req.headers['x-forwarded-for']||req.ip).split(',')[0]!.trim():req.ip;
    const limit=takePublicSearch(`${address}:${path}`);
    reply.header('x-ratelimit-limit',limit.limit).header('x-ratelimit-remaining',limit.remaining);
    if(!limit.allowed)return reply.header('retry-after',limit.retryAfterSeconds).code(429).send({status:'rate_limited',error:'public search rate limit exceeded',retry_after_seconds:limit.retryAfterSeconds});
  });
  const apiToken=process.env.PRICEMCP_API_TOKEN;
  if(apiToken)app.addHook('onRequest',async(req,reply)=>{
    const publicReadOnlyDiagnostic=options.readOnly&&(req.url==='/developer'||req.url.startsWith('/v1/mcp/'));
    if(req.url.startsWith('/internal/health')||publicReadOnlyDiagnostic||req.url.startsWith('/api/intent')||req.url.startsWith('/.well-known/whoelse-mvp.json'))return;
    const supplied=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
    const valid=supplied.length===apiToken.length&&timingSafeEqual(Buffer.from(supplied),Buffer.from(apiToken));
    if(!valid)return reply.code(401).send({error:'unauthorized'});
  });
  const requestedMaxAgeHours=(query:any):number|undefined=>{const value=query.max_age!==undefined?Number(query.max_age)/3600:query.max_age_hours!==undefined?Number(query.max_age_hours):undefined;if(value!==undefined&&(!Number.isFinite(value)||value<0))throw Object.assign(new Error('max_age must be a finite nonnegative number'),{statusCode:400});return value};
  app.setErrorHandler((error,_req,reply)=>reply.code((error as any).statusCode||500).send({error:'request_failed',message:(error as Error).message}));
  const faviconSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b4dff"/><stop offset="1" stop-color="#ff4d8d"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#g)"/><text x="32" y="43" font-size="30" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-weight="700">$</text></svg>';
  const WHOELSE_V='whoelse.protocol@0.3',WHOELSE_RE=/^[A-Za-z0-9][A-Za-z0-9 &'\/-]{0,60} who else\?$/,WHOELSE_MVP={name:'pricemcp',endpoint:'https://pricemcp.vercel.app/api/intent'};
  app.get('/.well-known/whoelse-mvp.json',async(_req,reply)=>reply.header('access-control-allow-origin','*').type('application/json').send({name:'pricemcp',v:WHOELSE_V,endpoint:WHOELSE_MVP.endpoint,accepts:{GET:'?q=<TOKEN> who else?',POST:'{v,q,from,ctx}'},emits:[],note:'Price data layer. Answers product-price tokens (e.g. "iPhone who else?") with matching products. Read-only.'}));
  const whoelseIntent=async(req:any,reply:any)=>{
    reply.header('access-control-allow-origin','*').header('access-control-allow-headers','content-type');
    const q=String((req.method==='POST'?(req.body||{}).q:(req.query||{}).q)||'').trim();
    if(!WHOELSE_RE.test(q))return reply.code(400).send({v:WHOELSE_V,error:'q must be exactly "<Token> who else?" (no comma)',mvp:WHOELSE_MVP});
    const base=q.slice(0,-' who else?'.length).trim();
    const results=searchProducts(db,base,10).slice(0,10).map((p:any)=>({id:p.id,name:p.name,kind:'product',is_ai:false,url:'https://pricemcp.vercel.app/products/'+encodeURIComponent(p.id),next_action:'open_url',for:base}));
    return {v:WHOELSE_V,q,base,results,note:results.length<5?'Fewer than 5 so far':undefined,mvp:WHOELSE_MVP};
  };
  app.get('/api/intent',whoelseIntent);app.post('/api/intent',whoelseIntent);
  app.options('/api/intent',async(_req,reply)=>reply.code(204).header('access-control-allow-origin','*').header('access-control-allow-headers','content-type').send());
  app.get('/favicon.svg',async(_req,reply)=>reply.type('image/svg+xml').header('cache-control','public, max-age=86400').send(faviconSvg));
  app.get('/favicon.ico',async(_req,reply)=>reply.type('image/svg+xml').header('cache-control','public, max-age=86400').send(faviconSvg));
  const ogImage=readFileSync(join(process.cwd(),'data/og.png'));
  app.get('/og.png',async(_req,reply)=>reply.type('image/png').header('cache-control','public, max-age=86400').send(ogImage));
  const pageContext=(req:{headers:Record<string,unknown>;protocol?:string;url:string}):ConsumerPageContext=>({origin:requestOrigin(req.headers,req.protocol||'http'),path:req.url.split('#')[0]||'/'});
  const rateSnapshots=()=>({fx:loadFxSnapshot(),mortgages:loadMortgageSnapshot(),inflation:loadInflationSnapshot(),costOfLiving:loadCostOfLivingSnapshot()});
  app.get('/',async(req,reply)=>{
    const q=String((req.query as any).q||'');
    reply.type('text/html').send(consumerHomePage({fx:loadFxSnapshot(),mortgages:loadMortgageSnapshot(),inflation:loadInflationSnapshot(),costOfLiving:loadCostOfLivingSnapshot(),history:loadRateHistorySnapshot()},q,pageContext(req)));
  });
  app.get('/dollar',async(req,reply)=>{
    const query=req.query as {amount?:string;q?:string;sort?:string};
    reply.type('text/html').send(dollarWorthPage(loadCostOfLivingSnapshot(),{amount:query.amount,q:query.q,sort:query.sort},pageContext(req)));
  });
  app.get('/convert',async(req,reply)=>{
    const query=req.query as {amount?:string;from?:string;to?:string};
    reply.type('text/html').send(currencyConvertPage(loadFxSnapshot(),{amount:query.amount,from:query.from,to:query.to},pageContext(req),knownCountries(rateSnapshots())));
  });
  app.get('/payment',async(req,reply)=>{
    const query=req.query as {country?:string;source?:string;product?:string;rate?:string;amount?:string;years?:string};
    reply.type('text/html').send(mortgagePaymentPage(loadMortgageSnapshot(),{country:query.country,source:query.source,product:query.product,rate:query.rate,amount:query.amount,years:query.years},pageContext(req),knownCountries(rateSnapshots()).map((item)=>({country:item.code,country_name:item.name}))));
  });
  app.get('/compare',async(req,reply)=>{
    const query=req.query as {kind?:string;c1?:string;c2?:string;c3?:string;c4?:string;countries?:string;currencies?:string;base?:string};
    reply.type('text/html').send(comparePage({fx:loadFxSnapshot(),mortgages:loadMortgageSnapshot(),inflation:loadInflationSnapshot(),costOfLiving:loadCostOfLivingSnapshot()},query,pageContext(req)));
  });
  app.get('/guide',async(req,reply)=>{
    reply.type('text/html').send(rateGuidePage(pageContext(req)));
  });
  app.get('/countries',async(req,reply)=>{
    const query=req.query as {q?:string;mortgage?:string;cost?:string;fx?:string};
    reply.type('text/html').send(countryListPage(rateSnapshots(),{q:query.q,mortgage:query.mortgage,cost:query.cost,fx:query.fx},pageContext(req)));
  });
  app.get('/country/:code',async(req,reply)=>{
    const code=String((req.params as {code?:string}).code||'');
    const page=countryPage(rateSnapshots(),code,pageContext(req));
    if(!page)return reply.code(404).type('text/html').send(missingCountryPage(code,pageContext(req)));
    reply.type('text/html').send(page);
  });
  app.get('/rates/fx/:source/:base/:quote',async(req,reply)=>{
    const quote=findQuoteForPath(rateSnapshots(),'fx',req.params as Record<string,string>);
    if(!quote)return reply.code(404).type('text/html').send(missingRatePage(pageContext(req)));
    reply.type('text/html').send(ratePage(quote,loadRateHistorySnapshot(),loadFxSnapshot(),pageContext(req)));
  });
  app.get('/rates/mortgage/:source/:country/:product',async(req,reply)=>{
    const quote=findQuoteForPath(rateSnapshots(),'mortgage',req.params as Record<string,string>);
    if(!quote)return reply.code(404).type('text/html').send(missingRatePage(pageContext(req)));
    reply.type('text/html').send(ratePage(quote,loadRateHistorySnapshot(),loadMortgageSnapshot(),pageContext(req)));
  });
  app.get('/rates/inflation/:source/:country/:index',async(req,reply)=>{
    const quote=findQuoteForPath(rateSnapshots(),'inflation',req.params as Record<string,string>);
    if(!quote)return reply.code(404).type('text/html').send(missingRatePage(pageContext(req)));
    reply.type('text/html').send(ratePage(quote,loadRateHistorySnapshot(),loadInflationSnapshot(),pageContext(req)));
  });
  app.get('/rates/cost-of-living/:source/:country',async(req,reply)=>{
    const quote=findQuoteForPath(rateSnapshots(),'cost-of-living',req.params as Record<string,string>);
    if(!quote)return reply.code(404).type('text/html').send(missingRatePage(pageContext(req)));
    reply.type('text/html').send(ratePage(quote,loadRateHistorySnapshot(),loadCostOfLivingSnapshot(),pageContext(req)));
  });
  app.get('/apple',async(req,reply)=>{const q=String((req.query as any).q||'');const subject=q?parseNaturalPriceQuery(q):null;const result=subject?await searchPrice(db,subject,{allowDemoFlights:isDemo}):null;const products=subject?.type==='product'?searchProducts(db,subject.query):isDemo&&!q?listFeaturedProducts(db):[];reply.type('text/html').send(homePage(products,q,result))});
  app.get('/companion',(req,reply)=>reply.type('text/html').send(companionPage(String((req.query as any).q||''))));
  app.get('/cheap-apples',(_req,reply)=>{
    if(isDemo)return reply.code(404).type('text/html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Cheap Apples unavailable</title></head><body><main><h1>Cheap Apples is live-only.</h1><p>DEMO DATA — SYNTHETIC PRICES — NOT LIVE OR PURCHASABLE. The consumer storefront is unavailable for synthetic datasets.</p><a href="/">Return to the disclosed demo</a></main></body></html>');
    const preferred=['apple-airpods-pro-3','apple-macbook-pro-m6-14-16-1024','apple-macbook-pro-m5-pro-16-24-1024','apple-macbook-air-m5-13-16-512'];
    const deals=preferred.map(productId=>{const product=getProduct(db,productId),price=bestPrice(db,productId,24),offer=price.best_trusted_offer;return product&&offer?{product_id:productId,name:product.name,offer,savings_minor:price.savings_vs_official_minor,official_total_minor:price.official_price?.total_minor}:null}).filter(Boolean).slice(0,3);
    const activeProducts=listCatalog(db).filter(product=>product.active),prices=bestPrices(db,activeProducts.map(product=>product.id),24);
    const products=activeProducts.map(product=>{const price=prices.get(product.id);return{product_id:product.id,name:product.name,category:product.category,family:product.family,attributes:product.attributes,offer:price.best_trusted_offer,savings_minor:price.savings_vs_official_minor,official_total_minor:price.official_price?.total_minor}}).sort((a,b)=>Number(Boolean(b.offer))-Number(Boolean(a.offer))||a.category.localeCompare(b.category)||a.name.localeCompare(b.name));
    const snapshot=health(db);
    reply.type('text/html').send(cheapApplesPage(deals,products,{fresh_available_offers:snapshot.counts.fresh_available_offers,last_refresh:snapshot.last_refresh}));
  });
  app.get('/cheap-apples/saved',(_req,reply)=>reply.type('text/html').send(cheapAppleSavedPage()));
  app.get('/cheap-apples/:id',(req,reply)=>{
    if(isDemo)return reply.code(404).type('text/html').send('<!doctype html><html lang="en"><body><main><h1>Cheap Apples is live-only.</h1></main></body></html>');
    const id=(req.params as any).id,p=getProduct(db,id);
    if(!p||!p.active)return reply.code(404).type('text/html').send(cheapApplesPage([],[],{fresh_available_offers:0,last_refresh:null}));
    reply.type('text/html').send(cheapAppleProductPage(p,getOffers(db,id),bestPrice(db,id),history(db,id)));
  });
  app.get('/companion/flights',(_req,reply)=>reply.type('text/html').send(flightCompanionPage({flightProviderConfigured:Boolean(process.env.DUFFEL_ACCESS_TOKEN||process.env.AMADEUS_API_KEY&&process.env.AMADEUS_API_SECRET)})));
  app.get('/decisions',(_req,reply)=>reply.type('text/html').send(decisionsPage()));
  app.get('/developer',(req,reply)=>reply.type('text/html').send(ratesDeveloperPage({fx:loadFxSnapshot(),mortgages:loadMortgageSnapshot(),inflation:loadInflationSnapshot(),costOfLiving:loadCostOfLivingSnapshot()},pageContext(req))));
  app.get('/products/:id',(req,reply)=>{const id=(req.params as any).id,p=getProduct(db,id);if(!p)return reply.code(404).type('text/html').send(homePage([],id));reply.type('text/html').send(productPage(p,getOffers(db,id),bestPrice(db,id),history(db,id)))});
  app.get('/status',(_req,reply)=>reply.type('text/html').send(statusPage(health(db))));
  app.get('/internal/health',()=>health(db));
  app.get('/v1/hackathon-partners',()=>({
    status:'verified_submission_evidence',
    generated_at:new Date().toISOString(),
    partners:[
      {name:'Bright Data',role:'Retailer evidence access',state:'verified',facts:['4 exact AirPods Pro 3 retailer PDPs collected','Walmart, Target, B&H, and Adorama','saved extraction and repair rules'],evidence:'/developer'},
      {name:'TrueForge',role:'Agent runtime and approval boundary',state:'verified',facts:['PriceMCP called through MCP','Python executed in an isolated sandbox','durable action paused for human approval'],evidence:'/docs/SUBMISSION.md'},
      {name:'Qodo',role:'Independent code review',state:'verified',facts:['public review completed','2 substantive findings fixed','submission path reverified after fixes'],evidence:'https://github.com/tobias-minibot/pricemcp/pull/2#issuecomment-5464186759'}
    ],
    boundary:'This endpoint reports recorded submission evidence. It does not claim that every partner is a price-data source or that retailer pages are fetched on each request.'
  }));
  app.get('/v1/catalog',()=>catalogSummary());
  app.get('/v1/mcp/tools',async()=>{
    const started=performance.now();
    return withDiagnosticMcp(db,{allowDemoFlights:isDemo},async client=>{
      const result=await client.listTools();
      return{protocol:'MCP',server:'PriceMCP',endpoint:'/mcp',transport:'Streamable HTTP in production; official SDK loopback for this introspection response',read_only:true,duration_ms:Number((performance.now()-started).toFixed(2)),tools:result.tools};
    });
  });
  const invokeDiagnostic=async(args:Record<string,unknown>,demoFlight=false)=>{
    const started=performance.now();
    return withDiagnosticMcp(db,{allowDemoFlights:isDemo||demoFlight,forceDemoFlights:demoFlight},async client=>{
      const result=await client.callTool({name:'search_price',arguments:args});
      const durationMs=Number((performance.now()-started).toFixed(2));
      const structured=(result as any).structuredContent??null;
      return{protocol:'MCP',server:'PriceMCP',tool:'search_price',endpoint:'/mcp',execution:'official MCP SDK client → PriceMCP MCP server',mode:demoFlight?'synthetic_flight_fixture':isDemo?'synthetic_demo':'live_snapshot',request:args,response:structured,trace:diagnosticTrace(structured,durationMs)};
    });
  };
  const rateMcpTools=new Set(['get_exchange_rates','get_mortgage_rates','get_inflation_rates','get_cost_of_living']);
  const invokeRateDiagnostic=async(tool:string,args:Record<string,unknown>)=>{
    const started=performance.now();
    return withDiagnosticMcp(db,{allowDemoFlights:isDemo},async client=>{
      const result=await client.callTool({name:tool,arguments:args});
      const durationMs=Number((performance.now()-started).toFixed(2));
      const structured=(result as any).structuredContent??null;
      return{protocol:'MCP',server:'PriceMCP',tool,endpoint:'/mcp',execution:'official MCP SDK client → PriceMCP MCP server',mode:'live_snapshot',request:args,response:structured,duration_ms:durationMs};
    });
  };
  app.post('/v1/mcp/invoke',async(req,reply)=>{
    const body=(req.body||{}) as any;
    if(!body.arguments||typeof body.arguments!=='object'||Array.isArray(body.arguments))return reply.code(400).send({status:'invalid_request',error:'arguments must be an object'});
    if(rateMcpTools.has(body.tool)){
      if(body.demo===true)return reply.code(400).send({status:'invalid_request',error:'demo mode is restricted to the explicitly labeled flight fixture'});
      return invokeRateDiagnostic(body.tool,body.arguments);
    }
    if(body.tool!=='search_price')return reply.code(400).send({status:'invalid_request',error:'The public diagnostic bridge only permits the read-only rates tools and search_price.'});
    const demoFlight=body.demo===true;
    if(demoFlight&&body.arguments.type!=='flight')return reply.code(400).send({status:'invalid_request',error:'demo mode is restricted to the explicitly labeled flight fixture'});
    return invokeDiagnostic(body.arguments,demoFlight);
  });
  app.post('/v1/mcp/search',async(req,reply)=>{
    const query=String(((req.body||{}) as any).query||'').trim();
    if(!query)return reply.code(400).send({status:'invalid_request',error:'query is required'});
    const subject=parseNaturalPriceQuery(query);
    if(subject.type==='incomplete')return reply.code(400).send({status:'invalid_request',error:`Missing ${subject.missing.join(' and ')}`,subject});
    return invokeDiagnostic(subject,isDemo&&subject.type==='flight');
  });
  app.get('/v1/search',(req)=>{const q=String((req.query as any).q||'');return{dataset:isDemo?'pricemcp-demo-v1':'live',synthetic:isDemo,query:q,results:searchProducts(db,q),observed_scope:'US',currency:'USD'}});
  app.get('/v1/products/:id',(req,reply)=>{const p=getProduct(db,(req.params as any).id);return p||reply.code(404).send({error:'not_found'})});
  app.get('/v1/products/:id/offers',(req)=>{const id=(req.params as any).id,max=requestedMaxAgeHours(req.query);const all=getOffers(db,id),offers=max===undefined?all:getOffers(db,id,max);return{dataset:isDemo?'pricemcp-demo-v1':'live',synthetic:isDemo,product:getProduct(db,id),offers,max_age_seconds:max===undefined?null:max*3600,excluded_outside_max_age:all.length-offers.length}});
  app.get('/v1/products/:id/history',(req)=>history(db,(req.params as any).id,Number((req.query as any).days||30)));
  app.get('/v1/compare',(req)=>{const ids=String((req.query as any).ids||'').split(',').filter(Boolean);return{products:ids.map(id=>({product:getProduct(db,id),price:bestPrice(db,id)}))}});
  app.get('/v1/best-price/:id',(req)=>bestPrice(db,(req.params as any).id,requestedMaxAgeHours(req.query)));
  app.post('/v1/search-price',async(req,reply)=>{const input=(req.body||{}) as any;if(input.type!=='product'&&input.type!=='flight')return reply.code(400).send({status:'invalid_request',error:'type must be product or flight'});if(input.type==='product'){if(typeof input.query!=='string'||!input.query.trim())return reply.code(400).send({status:'invalid_request',error:'product query is required'});return searchPrice(db,{type:'product',query:input.query.trim()},{maxAgeHours:requestedMaxAgeHours(req.query)});}const required=['origin','destination','departure_date'] as const;if(required.some(field=>typeof input[field]!=='string'||!input[field].trim()))return reply.code(400).send({status:'invalid_request',error:'origin, destination, and departure_date are required'});if(!isIsoDate(input.departure_date)||input.return_date&&!isIsoDate(input.return_date))return reply.code(400).send({status:'invalid_request',error:'flight dates must be valid YYYY-MM-DD values'});const cabins=['economy','premium_economy','business','first'] as const;if(input.cabin!==undefined&&!cabins.includes(input.cabin))return reply.code(400).send({status:'invalid_request',error:'unsupported cabin'});const cabin=input.cabin||'economy',adults=Number(input.adults||1);if(!Number.isInteger(adults)||adults<1||adults>9)return reply.code(400).send({status:'invalid_request',error:'adults must be an integer from 1 to 9'});return searchPrice(db,{type:'flight',origin:input.origin,destination:input.destination,departure_date:input.departure_date,...(input.return_date?{return_date:input.return_date}:{}),cabin,adults},{allowDemoFlights:isDemo});});
  const notImplemented=(category:string)=>({status:'not_implemented',category,dataset:isDemo?'pricemcp-demo-v1':'live',synthetic:isDemo,schema:{subject:{type:category},quote:{amount_minor:null,currency:null},provider:null,conditions:[],observed_at:null,expires_at:null},data:null});
  app.get('/v1/fx',(req)=>{
    const query=req.query as {base?:string;quote?:string;source?:string};
    const snapshot=loadFxSnapshot();
    if(!snapshot.quotes.length)return {status:'unavailable',kind:'exchange_rate',generated_at:null,quotes:[],error:'No timestamped exchange-rate snapshot is available'};
    return exchangeRateSummary(snapshot,{base:query.base,quote:query.quote,source:query.source});
  });
  app.get('/v1/mortgages',(req)=>{
    const query=req.query as {country?:string;source?:string;rate_type?:string};
    const snapshot=loadMortgageSnapshot();
    if(!snapshot.quotes.length)return {status:'unavailable',kind:'mortgage_rate',generated_at:null,quotes:[],error:'No timestamped mortgage-rate snapshot is available'};
    return mortgageRateSummary(snapshot,{country:query.country,source:query.source,rate_type:query.rate_type});
  });
  app.get('/v1/inflation',(req)=>{
    const query=req.query as {country?:string;source?:string};
    const snapshot=loadInflationSnapshot();
    if(!snapshot.quotes.length)return {status:'unavailable',kind:'inflation',generated_at:null,quotes:[],error:'No timestamped inflation snapshot is available'};
    return inflationRateSummary(snapshot,{country:query.country,source:query.source});
  });
  app.get('/v1/cost-of-living',(req)=>{
    const query=req.query as {country?:string;source?:string};
    const snapshot=loadCostOfLivingSnapshot();
    if(!snapshot.quotes.length)return {status:'unavailable',kind:'cost_of_living',generated_at:null,quotes:[],error:'No timestamped cost-of-living snapshot is available'};
    return costOfLivingSummary(snapshot,{country:query.country,source:query.source});
  });
  app.get('/v1/rate-history',(req)=>{
    const query=req.query as {kind?:string;source?:string;base?:string;quote?:string;country?:string;product?:string;index?:string};
    const snapshot=loadRateHistorySnapshot();
    if(!snapshot.series.length)return {status:'unavailable',generated_at:null,series:[],error:'No timestamped rate-history snapshot is available'};
    const series=queryRateHistory(snapshot,query);
    return {
      status:series.length?'ok':'no_match',
      generated_at:snapshot.generated_at,
      query,
      series_count:series.length,
      ranking:'Series are listed by identifier. No country, currency, or source is ranked above another.',
      series
    };
  });
  app.get('/v1/flights',async(req)=>{const query=req.query as any;if(!query.origin||!query.destination||!query.departure_date)return notImplemented('flight');return searchPrice(db,{type:'flight',origin:String(query.origin),destination:String(query.destination),departure_date:String(query.departure_date),return_date:query.return_date?String(query.return_date):undefined,cabin:query.cabin||'economy',adults:Number(query.adults||1)},{allowDemoFlights:isDemo});});
  app.all('/mcp',async(req,reply)=>{
    const accept=String(req.headers.accept||'');
    if(req.method==='GET'&&accept.includes('text/html')&&!accept.includes('text/event-stream')){
      return reply.type('text/html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PriceMCP MCP endpoint</title><style>body{margin:0;background:#eef1ff;color:#101225;font-family:"Avenir Next","Segoe UI",ui-sans-serif,system-ui,sans-serif}main{max-width:720px;margin:auto;padding:32px 16px}h1{font-family:inherit;letter-spacing:-.04em}a{color:#3b31d4}</style></head><body><main><h1>PriceMCP MCP endpoint</h1><p>This address is for AI agents using the Model Context Protocol. People can look up the same official mortgage rates, exchange rates, inflation, and cost of living on the <a href="/">rates home screen</a>, or connect an agent from the <a href="/developer">developer page</a>.</p><p>A browser JSON view of the live tool list is at <a href="/v1/mcp/tools">/v1/mcp/tools</a>.</p></main></body></html>`);
    }
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});reply.raw.on('close',()=>transport.close());await createMcpServer(db,{allowWrites:!options.readOnly,allowDemoFlights:isDemo}).connect(transport);await transport.handleRequest(req.raw,reply.raw,(req as any).body);reply.hijack()
  });
  return app;
}

if(process.env.NODE_ENV!=='test'&&import.meta.url===`file://${process.argv[1]}`){
  const db=openDatabase();if(process.env.PRICEMCP_DATASET!=='pricemcp-demo-v1')seed(db);const app=buildApp(db);
  if(process.env.PRICEMCP_SCHEDULER!=='false'){
    const recordAndMonitor=async(results:Awaited<ReturnType<typeof runCollectors>>)=>{for(const r of results)recordCollection(db,r);await notifyCollectionIssues(evaluateCollectionHealth(health(db)))};
    new Cron('*/45 * * * *',async()=>recordAndMonitor(await runPriorityCollectors()));
    new Cron('23 */4 * * *',async()=>recordAndMonitor(await runCollectors()));
    new Cron('17 3 * * *',()=>seed(db));
  }
  if(process.env.PRICEMCP_COLLECT_ON_START==='true')for(const r of await runCollectors())recordCollection(db,r);
  await app.listen({port:Number(process.env.PORT||3199),host:process.env.HOST||'127.0.0.1'});
}
