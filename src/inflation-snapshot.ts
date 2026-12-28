import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RatesSnapshot } from './rates.js';

export const defaultInflationSnapshotPath = () => resolve(process.env.PRICEMCP_INFLATION_SNAPSHOT || './data/inflation-rates-snapshot.json');

export function loadInflationSnapshot(path = defaultInflationSnapshotPath()): RatesSnapshot {
  if (!existsSync(path)) return { generated_at: '', quotes: [] };
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as RatesSnapshot;
  if (!parsed || typeof parsed.generated_at !== 'string' || !Array.isArray(parsed.quotes)) {
    throw new Error(`Malformed inflation snapshot: ${path}`);
  }
  return parsed;
}
