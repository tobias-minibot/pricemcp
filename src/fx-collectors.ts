import { writeFileSync } from 'node:fs';
import { defaultFxSnapshotPath } from './fx-snapshot.js';
import { isIsoCurrency, type ExchangeRateQuote, type RatesSnapshot } from './rates.js';

const UA = 'PriceMCP/0.1 (+local prototype; respectful low-rate collector)';
const STALE_AFTER_DAYS = 10;

export const FX_SOURCES = {
  ecb: {
    source: 'ecb',
    source_name: 'European Central Bank',
    source_url: 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
    attribution: 'Source: European Central Bank.',
    terms: 'ECB euro foreign exchange reference rates are published for information only. Reuse requires citing the ECB and stating any modification. https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html'
  },
  'bank-of-canada': {
    source: 'bank-of-canada',
    source_name: 'Bank of Canada',
    source_url: 'https://www.bankofcanada.ca/valet/observations/group/FX_RATES_DAILY/json',
    attribution: 'Source: Bank of Canada.',
    terms: 'Bank of Canada exchange rates are indicative daily averages. Attribute the Bank of Canada and indicate changes. https://www.bankofcanada.ca/terms/'
  },
  cnb: {
    source: 'cnb',
    source_name: 'Czech National Bank',
    source_url: 'https://api.cnb.cz/cnbapi/exrates/daily?lang=EN',
    attribution: 'Source: the CNB.',
    terms: 'Czech National Bank exchange-rate fixing. Credit the CNB and do not alter the published facts. https://www.cnb.cz/en/privacy-statement-and-disclaimer/disclaimer-copyright/'
  },
  nbp: {
    source: 'nbp',
    source_name: 'Narodowy Bank Polski',
    source_url: 'https://api.nbp.pl/api/exchangerates/tables/A/?format=json',
    attribution: 'Source: nbp.pl.',
    terms: 'NBP mid rates. Credit nbp.pl, state the observation date, and disclose processing. https://nbp.pl'
  },
  'norges-bank': {
    source: 'norges-bank',
    source_name: 'Norges Bank',
    source_url: 'https://data.norges-bank.no/api/data/EXR/B..NOK.SP?format=csv&lastNObservations=1&locale=en',
    attribution: 'Source: Norges Bank.',
    terms: 'Norges Bank exchange rates may be copied if Norges Bank is quoted as the source and the content is not changed. Open data are also listed under NLOD 2.0. https://www.norges-bank.no/en/disclaimer/'
  },
  rba: {
    source: 'rba',
    source_name: 'Reserve Bank of Australia',
    source_url: 'https://www.rba.gov.au/statistics/tables/csv/f11.1-data.csv',
    attribution: 'Source: Reserve Bank of Australia.',
    terms: 'RBA Financial Data may be reused with attribution and without implying RBA endorsement. Third-party series are excluded. https://www.rba.gov.au/copyright/'
  },
  'federal-reserve': {
    source: 'federal-reserve',
    source_name: 'Board of Governors of the Federal Reserve System',
    source_url: 'https://www.federalreserve.gov/releases/h10/current/default.htm',
    attribution: 'Source: Board of Governors of the Federal Reserve System.',
    terms: 'Federal Reserve H.10 foreign exchange rates are public-domain Board information. Cite the Board as the source. https://www.federalreserve.gov/disclaimer.htm'
  }
} as const;

export const FX_FETCH_URLS = {
  ecb: FX_SOURCES.ecb.source_url,
  boc: 'https://www.bankofcanada.ca/valet/observations/group/FX_RATES_DAILY/json?start_date=',
  cnb: FX_SOURCES.cnb.source_url,
  nbpA: FX_SOURCES.nbp.source_url,
  nbpB: 'https://api.nbp.pl/api/exchangerates/tables/B/?format=json',
  norges: FX_SOURCES['norges-bank'].source_url,
  rba: FX_SOURCES.rba.source_url,
  fed: 'https://www.federalreserve.gov/datadownload/Output.aspx?rel=H10&series=60f32914ab61dfab590e0e470153e3ae&lastobs=10&from=&to=&filetype=csv&label=include&layout=seriescolumn&type=package'
} as const;

type SourceMeta = (typeof FX_SOURCES)[keyof typeof FX_SOURCES];

export interface FxCollectorResult {
  source: string;
  status: 'success' | 'failed';
  quotes: ExchangeRateQuote[];
  errors: string[];
}

function isoDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error(`Unparseable observation date: ${value}`);
  return parsed.toISOString().slice(0, 10);
}

function rbaDate(value: string): string {
  const match = value.trim().match(/^(\d{2})-([A-Za-z]{3})-(\d{4})$/);
  if (!match) throw new Error(`Unparseable RBA date: ${value}`);
  const months: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
  const month = months[match[2]!];
  if (!month) throw new Error(`Unparseable RBA date: ${value}`);
  return `${match[3]}-${month}-${match[1]}`;
}

function daysBetween(later: string, earlier: string): number {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86_400_000);
}

function quote(meta: SourceMeta, collectedAt: string, fields: Omit<ExchangeRateQuote, keyof SourceMeta | 'kind' | 'collected_at' | 'observed_at'> & { observed_on: string; source_url?: string }): ExchangeRateQuote {
  if (!isIsoCurrency(fields.base) || !isIsoCurrency(fields.quote)) throw new Error(`Non-ISO currency ${fields.base}/${fields.quote}`);
  if (!Number.isFinite(fields.rate) || fields.rate <= 0) throw new Error(`Invalid rate for ${fields.base}/${fields.quote}`);
  if (!Number.isFinite(fields.published_rate) || fields.published_rate <= 0) throw new Error(`Invalid published rate for ${fields.base}/${fields.quote}`);
  if (!Number.isInteger(fields.published_unit) || fields.published_unit < 1) throw new Error(`Invalid published unit for ${fields.base}/${fields.quote}`);
  return {
    kind: 'exchange_rate',
    source: meta.source,
    source_name: meta.source_name,
    source_url: fields.source_url ?? meta.source_url,
    attribution: meta.attribution,
    terms: meta.terms,
    collected_at: collectedAt,
    observed_at: `${isoDate(fields.observed_on)}T00:00:00.000Z`,
    base: fields.base,
    quote: fields.quote,
    rate: fields.rate,
    published_rate: fields.published_rate,
    published_unit: fields.published_unit
  };
}

function perUnit(publishedRate: number, publishedUnit: number): number {
  return publishedRate / publishedUnit;
}

function parsePublishedNumber(value: string): number {
  return Number(value.replace(/,/g, ''));
}

export function parseEcb(xml: string, collectedAt: string): ExchangeRateQuote[] {
  const time = xml.match(/<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/);
  if (!time) throw new Error('ECB observation date not found');
  const quotes: ExchangeRateQuote[] = [];
  for (const match of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]\s*\/>/g)) {
    const published = Number(match[2]);
    quotes.push(quote(FX_SOURCES.ecb, collectedAt, { observed_on: time[1]!, base: 'EUR', quote: match[1]!, rate: published, published_rate: published, published_unit: 1 }));
  }
  if (!quotes.length) throw new Error('ECB payload contained no rates');
  return quotes;
}

export function parseBankOfCanada(payload: string, collectedAt: string): ExchangeRateQuote[] {
  const data = JSON.parse(payload) as { observations?: Array<Record<string, { v?: string } | string>> };
  if (!Array.isArray(data.observations) || !data.observations.length) throw new Error('Bank of Canada payload contained no observations');
  const latest = [...data.observations].reverse().find((row) => Object.entries(row).some(([key, value]) => key.startsWith('FX') && typeof value === 'object' && value?.v));
  if (!latest || typeof latest.d !== 'string') throw new Error('Bank of Canada latest observation missing');
  const quotes: ExchangeRateQuote[] = [];
  for (const [series, value] of Object.entries(latest)) {
    const match = series.match(/^FX([A-Z]{3})CAD$/);
    if (!match || typeof value !== 'object' || !value?.v) continue;
    const published = Number(value.v);
    quotes.push(quote(FX_SOURCES['bank-of-canada'], collectedAt, { observed_on: latest.d, base: match[1]!, quote: 'CAD', rate: published, published_rate: published, published_unit: 1 }));
  }
  if (!quotes.length) throw new Error('Bank of Canada payload contained no current FX series');
  return quotes;
}

export function parseCnb(payload: string, collectedAt: string): ExchangeRateQuote[] {
  const data = JSON.parse(payload) as { rates?: Array<{ validFor: string; amount: number; currencyCode: string; rate: number }> };
  if (!Array.isArray(data.rates) || !data.rates.length) throw new Error('CNB payload contained no rates');
  return data.rates.map((row) => {
    const unit = Number(row.amount);
    const published = Number(row.rate);
    return quote(FX_SOURCES.cnb, collectedAt, { observed_on: row.validFor, base: row.currencyCode, quote: 'CZK', rate: perUnit(published, unit), published_rate: published, published_unit: unit });
  });
}

export function parseNbp(payload: string, collectedAt: string, table: 'A' | 'B'): ExchangeRateQuote[] {
  const data = JSON.parse(payload) as Array<{ table: string; effectiveDate: string; rates: Array<{ code: string; mid: number }> }>;
  const current = data[0];
  if (!current || current.table !== table || !Array.isArray(current.rates) || !current.rates.length) throw new Error(`NBP table ${table} payload malformed`);
  const sourceUrl = table === 'A' ? FX_FETCH_URLS.nbpA : FX_FETCH_URLS.nbpB;
  return current.rates.map((row) => quote(FX_SOURCES.nbp, collectedAt, {
    observed_on: current.effectiveDate,
    source_url: sourceUrl,
    base: row.code,
    quote: 'PLN',
    rate: Number(row.mid),
    published_rate: Number(row.mid),
    published_unit: 1
  }));
}

export function parseNorges(csv: string, collectedAt: string): ExchangeRateQuote[] {
  const lines = csv.trim().split(/\r?\n/);
  const header = lines[0]?.split(';') ?? [];
  const index = (name: string) => {
    const found = header.indexOf(name);
    if (found < 0) throw new Error(`Norges Bank CSV missing ${name}`);
    return found;
  };
  const baseIdx = index('BASE_CUR'), quoteIdx = index('QUOTE_CUR'), calcIdx = index('CALCULATED'), unitIdx = index('UNIT_MULT'), dateIdx = index('TIME_PERIOD'), valueIdx = index('OBS_VALUE');
  const rows = lines.slice(1).map((line) => line.split(';')).filter((cols) => cols.length > valueIdx);
  const dates = rows.map((cols) => cols[dateIdx]!).filter(Boolean).sort();
  const latest = dates.at(-1);
  if (!latest) throw new Error('Norges Bank CSV contained no observations');
  const quotes: ExchangeRateQuote[] = [];
  for (const cols of rows) {
    const base = cols[baseIdx]!, quoteCur = cols[quoteIdx]!, observed = cols[dateIdx]!;
    if (cols[calcIdx] === 'true' || base === 'TWI' || base === 'I44') continue;
    if (!isIsoCurrency(base) || quoteCur !== 'NOK') continue;
    if (daysBetween(latest, observed) > STALE_AFTER_DAYS) continue;
    const publishedUnit = 10 ** Number(cols[unitIdx]);
    const published = parsePublishedNumber(cols[valueIdx]!);
    quotes.push(quote(FX_SOURCES['norges-bank'], collectedAt, { observed_on: observed, base, quote: 'NOK', rate: perUnit(published, publishedUnit), published_rate: published, published_unit: publishedUnit }));
  }
  if (!quotes.length) throw new Error('Norges Bank CSV contained no current currency rates');
  return quotes;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') { current += '"'; i++; }
      else if (char === '"') quoted = false;
      else current += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { out.push(current); current = ''; }
    else current += char;
  }
  out.push(current);
  return out;
}

export function parseRba(csv: string, collectedAt: string): ExchangeRateQuote[] {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length);
  const row = (label: string) => {
    const found = lines.find((line) => line.startsWith(`${label},`));
    if (!found) throw new Error(`RBA CSV missing ${label} row`);
    return parseCsvLine(found);
  };
  const titles = row('Title');
  const units = row('Units');
  const sources = row('Source');
  const dataRows = lines.filter((line) => /^\d{2}-[A-Za-z]{3}-\d{4},/.test(line)).map(parseCsvLine);
  const latest = dataRows.at(-1);
  if (!latest) throw new Error('RBA CSV contained no observations');
  const observed = rbaDate(latest[0]!);
  const quotes: ExchangeRateQuote[] = [];
  for (let i = 1; i < titles.length; i++) {
    if (sources[i] !== 'RBA') continue;
    const unit = units[i] ?? '';
    if (!isIsoCurrency(unit) || unit === 'AUD') continue;
    const published = Number(latest[i]);
    if (!latest[i] || !Number.isFinite(published) || published <= 0) continue;
    quotes.push(quote(FX_SOURCES.rba, collectedAt, { observed_on: observed, base: 'AUD', quote: unit, rate: published, published_rate: published, published_unit: 1 }));
  }
  if (!quotes.length) throw new Error('RBA CSV contained no reusable official rates');
  return quotes;
}

export function parseFedH10(csv: string, collectedAt: string): ExchangeRateQuote[] {
  const rows = csv.split(/\r?\n/).filter((line) => line.length).map(parseCsvLine);
  const currencyRow = rows.find((row) => row[0] === 'Currency:');
  const idRow = rows.find((row) => row[0]?.startsWith('Unique Identifier'));
  if (!currencyRow || !idRow) throw new Error('Federal Reserve H.10 CSV missing currency metadata');
  const dataRows = rows.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row[0] ?? ''));
  const latest = dataRows.at(-1);
  if (!latest) throw new Error('Federal Reserve H.10 CSV contained no observations');
  const quotes: ExchangeRateQuote[] = [];
  for (let i = 1; i < currencyRow.length; i++) {
    const identifier = idRow[i] ?? '';
    const listed = currencyRow[i] === 'VEB' && identifier.includes('VES') ? 'VES' : currencyRow[i]!;
    if (!isIsoCurrency(listed)) continue;
    const published = Number(latest[i]);
    if (!latest[i] || latest[i] === 'ND' || !Number.isFinite(published) || published <= 0) continue;
    const usdPerForeign = identifier.includes('RXI$US_');
    quotes.push(quote(FX_SOURCES['federal-reserve'], collectedAt, {
      observed_on: latest[0]!,
      base: usdPerForeign ? listed : 'USD',
      quote: usdPerForeign ? 'USD' : listed,
      rate: published,
      published_rate: published,
      published_unit: 1
    }));
  }
  if (!quotes.length) throw new Error('Federal Reserve H.10 CSV contained no rates');
  return quotes;
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
  const text = await response.text();
  if (text.length < 40) throw new Error(`Malformed short response (${text.length} bytes)`);
  return text;
}

function bocUrl(now = new Date()): string {
  const start = new Date(now.getTime() - 14 * 86_400_000).toISOString().slice(0, 10);
  return `${FX_FETCH_URLS.boc}${start}`;
}

async function collectOne(source: string, run: () => Promise<ExchangeRateQuote[]>): Promise<FxCollectorResult> {
  try {
    return { source, status: 'success', quotes: await run(), errors: [] };
  } catch (error) {
    return { source, status: 'failed', quotes: [], errors: [error instanceof Error ? error.message : String(error)] };
  }
}

export async function collectExchangeRates(collectedAt = new Date().toISOString()): Promise<{ snapshot: RatesSnapshot; results: FxCollectorResult[] }> {
  const results = await Promise.all([
    collectOne('ecb', async () => parseEcb(await fetchText(FX_FETCH_URLS.ecb), collectedAt)),
    collectOne('bank-of-canada', async () => parseBankOfCanada(await fetchText(bocUrl()), collectedAt)),
    collectOne('cnb', async () => parseCnb(await fetchText(FX_FETCH_URLS.cnb), collectedAt)),
    collectOne('nbp', async () => [...parseNbp(await fetchText(FX_FETCH_URLS.nbpA), collectedAt, 'A'), ...parseNbp(await fetchText(FX_FETCH_URLS.nbpB), collectedAt, 'B')]),
    collectOne('norges-bank', async () => parseNorges(await fetchText(FX_FETCH_URLS.norges), collectedAt)),
    collectOne('rba', async () => parseRba(await fetchText(FX_FETCH_URLS.rba), collectedAt)),
    collectOne('federal-reserve', async () => parseFedH10(await fetchText(FX_FETCH_URLS.fed), collectedAt))
  ]);
  const quotes = results.flatMap((result) => result.quotes)
    .sort((a, b) => a.source.localeCompare(b.source) || a.base.localeCompare(b.base) || a.quote.localeCompare(b.quote));
  return { snapshot: { generated_at: collectedAt, quotes }, results };
}

export async function writeFxSnapshot(path = defaultFxSnapshotPath()): Promise<RatesSnapshot> {
  const { snapshot, results } = await collectExchangeRates();
  const failed = results.filter((result) => result.status === 'failed');
  if (!snapshot.quotes.length || failed.length) throw new Error(`FX collection incomplete: ${failed.map((result) => `${result.source}: ${result.errors.join(', ')}`).join('; ') || 'no quotes'}`);
  writeFileSync(path, `${JSON.stringify(snapshot, null, 2)}\n`);
  return snapshot;
}

export const fxCollectorInternals = { parseEcb, parseBankOfCanada, parseCnb, parseNbp, parseNorges, parseRba, parseFedH10 };
