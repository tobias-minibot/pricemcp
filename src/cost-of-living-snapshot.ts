import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RatesSnapshot } from './rates.js';

export const defaultCostOfLivingSnapshotPath = () => resolve(process.env.PRICEMCP_COST_OF_LIVING_SNAPSHOT || './data/cost-of-living-snapshot.json');

export function loadCostOfLivingSnapshot(path = defaultCostOfLivingSnapshotPath()): RatesSnapshot {
  if (!existsSync(path)) return { generated_at: '', quotes: [] };
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as RatesSnapshot;
  if (!parsed || typeof parsed.generated_at !== 'string' || !Array.isArray(parsed.quotes)) {
    throw new Error(`Malformed cost-of-living snapshot: ${path}`);
  }
  return parsed;
}
