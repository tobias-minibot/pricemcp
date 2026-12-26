import { health, openDatabase, recordCollection, seed } from './db.js';
import { runCollectors } from './collectors.js';
import { collectBrightDataRetailers } from './brightdata.js';
import { collectScraperRetailers } from './scrapers.js';
import { evaluateCollectionHealth, notifyCollectionIssues } from './monitor.js';

const command=process.argv[2]||'collect'; const db=openDatabase(); seed(db);
if(command==='seed'){console.log(JSON.stringify({status:'seeded'},null,2));process.exit(0)}
if(command==='collect'){
  const results=await runCollectors();
  for(const item of results)recordCollection(db,item);
  const issues=evaluateCollectionHealth(health(db));const alert=await notifyCollectionIssues(issues);
  console.log(JSON.stringify({results:results.map(r=>({source:r.source,status:r.status,observations:r.observations.length,matched_products:r.matched_products,successful_offers:r.observations.filter(o=>o.collection_status==='success').length,errors:r.errors})),monitor:{issues,alert}},null,2));
  process.exit(results.every(r=>r.status==='failed')?1:0);
}
if(command==='collect:brightdata'){
  const result=await collectBrightDataRetailers();recordCollection(db,result);
  console.log(JSON.stringify({source:result.source,status:result.status,observations:result.observations.length,matched_products:result.matched_products,errors:result.errors},null,2));
  process.exit(result.status==='failed'?1:0);
}
if(command==='collect:scrapers'){
  const result=await collectScraperRetailers(undefined,{discover:process.argv.includes('--discover')});
  const skipped=result.observations.length===0&&result.errors.some(error=>error.includes('scraper collection skipped'));
  if(!skipped)recordCollection(db,result);
  console.log(JSON.stringify({source:result.source,status:skipped?'skipped':result.status,observations:result.observations.length,matched_products:result.matched_products,errors:result.errors},null,2));
  process.exit(!skipped&&result.status==='failed'?1:0);
}
console.error(`Unknown command: ${command}`);process.exit(2);
