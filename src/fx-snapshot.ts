import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RatesSnapshot } from './rates.js';

export const defaultFxSnapshotPath = () => resolve(process.env.PRICEMCP_FX_SNAPSHOT || './data/fx-rates-snapshot.json');

export function loadFxSnapshot(path = defaultFxSnapshotPath()): RatesSnapshot {
  if (!existsSync(path)) return { generated_at: '', quotes: [] };
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as RatesSnapshot;
  if (!parsed || typeof parsed.generated_at !== 'string' || !Array.isArray(parsed.quotes)) {
    throw new Error(`Malformed FX snapshot: ${path}`);
  }
  return parsed;
}
