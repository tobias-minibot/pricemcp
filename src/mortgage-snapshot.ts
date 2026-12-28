import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RatesSnapshot } from './rates.js';

export const defaultMortgageSnapshotPath = () => resolve(process.env.PRICEMCP_MORTGAGE_SNAPSHOT || './data/mortgage-rates-snapshot.json');

export function loadMortgageSnapshot(path = defaultMortgageSnapshotPath()): RatesSnapshot {
  if (!existsSync(path)) return { generated_at: '', quotes: [] };
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as RatesSnapshot;
  if (!parsed || typeof parsed.generated_at !== 'string' || !Array.isArray(parsed.quotes)) {
    throw new Error(`Malformed mortgage snapshot: ${path}`);
  }
  return parsed;
}
