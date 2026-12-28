import { quoteFreshness, snapshotBannerHtml, snapshotFreshness } from './rates-freshness.js';
import type { RateQuote, RatesSnapshot } from './rates.js';

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

export const freshnessCss = `.freshness,.freshness-banner{margin:10px 0 0;padding:10px 12px;border-radius:12px;background:#fff4e8;color:#8a3d12;font-size:14px;line-height:1.45;font-weight:700}.freshness-banner{margin:16px 0 0}`;

export function quoteFreshnessHtml(snapshot: RatesSnapshot, quote: RateQuote, now = new Date()): string {
  const freshness = quoteFreshness(snapshot, quote, now);
  return freshness.notice ? `<p class="freshness">${escape(freshness.notice)}</p>` : '';
}

export function ratesFreshnessBanner(snapshots: RatesSnapshot[], now = new Date()): string {
  return snapshotBannerHtml(snapshots, now, escape);
}

export function snapshotFreshnessHtml(snapshot: RatesSnapshot, now = new Date()): string {
  const freshness = snapshotFreshness(snapshot, now);
  return freshness.notice && freshness.status !== 'unavailable' ? `<p class="freshness-banner" role="status">${escape(freshness.notice)}</p>` : '';
}
