import { health, openDatabase, recordCollection, seed } from './db.js';
import { runCollectors } from './collectors.js';
import { collectBrightDataRetailers } from './brightdata.js';
import { evaluateCollectionHealth, notifyCollectionIssues } from './monitor.js';
import { writeCostOfLivingSnapshot } from './cost-of-living-collectors.js';
import { writeFxSnapshot } from './fx-collectors.js';
import { writeInflationSnapshot } from './inflation-collectors.js';
import { writeMortgageSnapshot } from './mortgage-collectors.js';
import { writeRateHistorySnapshot } from './rate-history-collectors.js';
import { costOfLivingQuotes, exchangeQuotes, inflationQuotes, mortgageQuotes } from './rates.js';

const command=process.argv[2]||'collect'; const db=openDatabase(); seed(db);
if(command==='seed'){console.log(JSON.stringify({status:'seeded'},null,2));process.exit(0)}
if(command==='collect'){
  const results=await runCollectors();
  for(const item of results)recordCollection(db,item);
  const issues=evaluateCollectionHealth(health(db));const alert=await notifyCollectionIssues(issues);
  console.log(JSON.stringify({results:results.map(r=>({source:r.source,status:r.status,observations:r.observations.length,matched_products:r.matched_products,successful_offers:r.observations.filter(o=>o.collection_status==='success').length,errors:r.errors})),monitor:{issues,alert}},null,2));
  process.exit(results.every(r=>r.status==='failed')?1:0);
}
if(command==='collect:fx'){
  const snapshot=await writeFxSnapshot();
  const quotes=exchangeQuotes(snapshot);
  const currencies=[...new Set(quotes.flatMap(item=>[item.base,item.quote]))];
  console.log(JSON.stringify({status:'ok',generated_at:snapshot.generated_at,quotes:quotes.length,currencies:currencies.length,sources:[...new Set(quotes.map(item=>item.source))]},null,2));
  process.exit(0);
}
if(command==='collect:mortgages'){
  const snapshot=await writeMortgageSnapshot();
  const quotes=mortgageQuotes(snapshot);
  const countries=[...new Set(quotes.map(item=>item.country))];
  console.log(JSON.stringify({status:'ok',generated_at:snapshot.generated_at,quotes:quotes.length,countries:countries.length,sources:[...new Set(quotes.map(item=>item.source))]},null,2));
  process.exit(0);
}
if(command==='collect:inflation'){
  const snapshot=await writeInflationSnapshot();
  const quotes=inflationQuotes(snapshot);
  const countries=[...new Set(quotes.map(item=>item.country))];
  console.log(JSON.stringify({status:'ok',generated_at:snapshot.generated_at,quotes:quotes.length,countries:countries.length,sources:[...new Set(quotes.map(item=>item.source))]},null,2));
  process.exit(0);
}
if(command==='collect:cost-of-living'){
  const snapshot=await writeCostOfLivingSnapshot();
  const quotes=costOfLivingQuotes(snapshot);
  const countries=[...new Set(quotes.map(item=>item.country))];
  console.log(JSON.stringify({status:'ok',generated_at:snapshot.generated_at,quotes:quotes.length,countries:countries.length,sources:[...new Set(quotes.map(item=>item.source))]},null,2));
  process.exit(0);
}
if(command==='collect:history'){
  const snapshot=await writeRateHistorySnapshot();
  console.log(JSON.stringify({status:'ok',generated_at:snapshot.generated_at,series:snapshot.series.length,points:snapshot.series.reduce((sum,item)=>sum+item.points.length,0),sources:[...new Set(snapshot.series.map(item=>item.source))]},null,2));
  process.exit(0);
}
if(command==='collect:brightdata'){
  const result=await collectBrightDataRetailers();recordCollection(db,result);
  console.log(JSON.stringify({source:result.source,status:result.status,observations:result.observations.length,matched_products:result.matched_products,errors:result.errors},null,2));
  process.exit(result.status==='failed'?1:0);
}
console.error(`Unknown command: ${command}`);process.exit(2);
