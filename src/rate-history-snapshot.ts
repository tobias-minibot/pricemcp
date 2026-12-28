import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RateHistorySnapshot } from './rate-history.js';

export const defaultRateHistorySnapshotPath = () => resolve(process.env.PRICEMCP_RATE_HISTORY_SNAPSHOT || './data/rate-history-snapshot.json');

export function loadRateHistorySnapshot(path = defaultRateHistorySnapshotPath()): RateHistorySnapshot {
  if (!existsSync(path)) return { generated_at: '', series: [] };
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as RateHistorySnapshot;
  if (!parsed || typeof parsed.generated_at !== 'string' || !Array.isArray(parsed.series)) {
    throw new Error(`Malformed rate-history snapshot: ${path}`);
  }
  return parsed;
}
