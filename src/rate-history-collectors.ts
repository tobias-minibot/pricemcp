import { writeFileSync } from 'node:fs';
import { loadCostOfLivingSnapshot } from './cost-of-living-snapshot.js';
import {
  COST_OF_LIVING_FETCH_URLS,
  COST_OF_LIVING_SOURCES,
  EUROSTAT_GEO as COL_EUROSTAT_GEO,
  EUROSTAT_SKIP as COL_EUROSTAT_SKIP,
  OECD_ISO3 as COL_OECD_ISO3,
  OECD_SKIP as COL_OECD_SKIP,
  parseWorldBankCountries as parseCostWorldBankCountries
} from './cost-of-living-collectors.js';
import { FX_SOURCES } from './fx-collectors.js';
import { loadFxSnapshot } from './fx-snapshot.js';
import {
  EUROSTAT_GEO as INF_EUROSTAT_GEO,
  EUROSTAT_SKIP as INF_EUROSTAT_SKIP,
  INFLATION_FETCH_URLS,
  INFLATION_SOURCES,
  OECD_ISO3 as INF_OECD_ISO3,
  OECD_SKIP as INF_OECD_SKIP,
  parseWorldBankCountries as parseInflationWorldBankCountries
} from './inflation-collectors.js';
import { loadInflationSnapshot } from './inflation-snapshot.js';
import {
  BCB_SERIES,
  BOC_SERIES,
  BOE_SERIES,
  BOK_SERIES,
  COUNTRY_NAMES,
  ECB_FIXATION,
  MORTGAGE_FETCH_URLS,
  MORTGAGE_SOURCES,
  PREFERRED_CURRENCY,
  RBA_SERIES,
  SARB_SERIES,
  SSB_PRODUCTS,
  bcbHistoryUrl,
  bokHistoryUrls,
  sarbMoneyBankingZipUrls,
  southAfricanReserveBankObservations
} from './mortgage-collectors.js';
import { loadMortgageSnapshot } from './mortgage-snapshot.js';
import { defaultRateHistorySnapshotPath } from './rate-history-snapshot.js';
import {
  currentQuoteValue,
  rateId,
  seriesFromQuote,
  type RateHistoryPoint,
  type RateHistorySeries,
  type RateHistorySnapshot
} from './rate-history.js';
import {
  costOfLivingQuotes,
  exchangeQuotes,
  inflationQuotes,
  isIsoCurrency,
  mortgageQuotes,
  type RateQuote
} from './rates.js';

const UA = 'PriceMCP/0.1 (+local prototype; respectful low-rate collector)';
const FX_HISTORY_DAYS = 365;
const MORTGAGE_HISTORY_YEARS = 5;
const INFLATION_HISTORY_MONTHS = 120;
const ANNUAL_HISTORY_YEARS = 15;

export const RATE_HISTORY_FETCH_URLS = {
  ecbFx: 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml',
  bocFx: 'https://www.bankofcanada.ca/valet/observations/group/FX_RATES_DAILY/json?start_date=',
  cnbYear: 'https://www.cnb.cz/en/financial-markets/foreign-exchange-market/central-bank-exchange-rate-fixing/central-bank-exchange-rate-fixing/year.txt?year=',
  nbpA: 'https://api.nbp.pl/api/exchangerates/tables/A/',
  nbpB: 'https://api.nbp.pl/api/exchangerates/tables/B/',
  norges: 'https://data.norges-bank.no/api/data/EXR/B..NOK.SP?format=csv&lastNObservations=260&locale=en',
  rbaFx: FX_SOURCES.rba.source_url,
  fed: 'https://www.federalreserve.gov/datadownload/Output.aspx?rel=H10&series=60f32914ab61dfab590e0e470153e3ae&lastobs=260&from=&to=&filetype=csv&label=include&layout=seriescolumn&type=package',
  ecbMirTotal: 'https://data-api.ecb.europa.eu/service/data/MIR/M..B.A2C.A.R.A.2250..N?lastNObservations=60&format=csvdata&detail=dataonly',
  ecbMirFixation: 'https://data-api.ecb.europa.eu/service/data/MIR/M..B.A2C.F+I+O+P.R.A.2250..N?lastNObservations=60&format=csvdata&detail=dataonly',
  freddie: MORTGAGE_FETCH_URLS.freddie,
  boe: 'https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=',
  bocMortgage: 'https://www.bankofcanada.ca/valet/observations/V80691333,V80691334,V80691335/json?start_date=',
  rbaMortgage: MORTGAGE_FETCH_URLS.rba,
  ssb: MORTGAGE_FETCH_URLS.ssb,
  banxico: MORTGAGE_FETCH_URLS.banxico,
  bcrp: MORTGAGE_FETCH_URLS.bcrp,
  eurostatHicp: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?format=JSON&lang=EN&coicop18=TOTAL&unit=RCH_A&lastTimePeriod=120',
  oecdC2018: INFLATION_FETCH_URLS.oecdC2018,
  oecdLegacy: INFLATION_FETCH_URLS.oecdLegacy,
  ons: INFLATION_FETCH_URLS.ons,
  ibge: 'https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos/-120/variaveis/2265?localidades=N1[all]',
  worldBankCountries: INFLATION_FETCH_URLS.worldBankCountries,
  worldBankInflation: INFLATION_FETCH_URLS.worldBankInflation,
  eurostatPli: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_ppp_ind_1?format=JSON&lang=EN&indic_ppp=PLI_EU27_2020&ppp_cat18=A01&lastTimePeriod=15',
  oecdPli: COST_OF_LIVING_FETCH_URLS.oecd,
  worldBankHouseholdPli: COST_OF_LIVING_FETCH_URLS.worldBankHouseholdPli,
  worldBankGdpPli: COST_OF_LIVING_FETCH_URLS.worldBankGdpPli
} as const;

export const SSB_MORTGAGE_HISTORY_QUERY = {
  query: [
    { code: 'Utlanstype', selection: { filter: 'item', values: ['04'] } },
    { code: 'Sektor', selection: { filter: 'item', values: ['04b'] } },
    { code: 'Rentebinding', selection: { filter: 'item', values: ['99', '08', '12'] } },
    { code: 'ContentsCode', selection: { filter: 'item', values: ['RenterNyeBolig'] } },
    { code: 'Tid', selection: { filter: 'top', values: ['60'] } }
  ],
  response: { format: 'json-stat2' }
} as const;

export interface HistoryCollectorResult {
  source: string;
  status: 'success' | 'failed';
  series: number;
  errors: string[];
}

type PointMap = Map<string, RateHistoryPoint[]>;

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

function parseCsvRecords(csv: string): Array<Record<string, string>> {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length);
  const header = parseCsvLine(lines[0] ?? '');
  if (!header.length) throw new Error('CSV header missing');
  return lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    return Object.fromEntries(header.map((name, index) => [name, cols[index] ?? '']));
  });
}

function isoDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error(`Unparseable observation date: ${value}`);
  return parsed.toISOString().slice(0, 10);
}

function monthEnd(period: string): string {
  const match = period.match(/^(\d{4})-(\d{2})$/);
  if (!match) throw new Error(`Unparseable month: ${period}`);
  const last = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
  return `${match[1]}-${match[2]}-${String(last).padStart(2, '0')}`;
}

function usDate(value: string): string {
  const match = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) throw new Error(`Unparseable US date: ${value}`);
  return `${match[3]}-${match[1]!.padStart(2, '0')}-${match[2]!.padStart(2, '0')}`;
}

function boeDate(value: string): string {
  const match = value.trim().match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/);
  if (!match) throw new Error(`Unparseable Bank of England date: ${value}`);
  const months: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
  const month = months[match[2]!];
  if (!month) throw new Error(`Unparseable Bank of England date: ${value}`);
  return `${match[3]}-${month}-${match[1]!.padStart(2, '0')}`;
}

function rbaFxDate(value: string): string {
  const match = value.trim().match(/^(\d{2})-([A-Za-z]{3})-(\d{4})$/);
  if (!match) throw new Error(`Unparseable RBA date: ${value}`);
  const months: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
  const month = months[match[2]!];
  if (!month) throw new Error(`Unparseable RBA date: ${value}`);
  return `${match[3]}-${month}-${match[1]}`;
}

function rbaMortgageDate(value: string): string {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) throw new Error(`Unparseable RBA date: ${value}`);
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function cnbDate(value: string): string {
  const match = value.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!match) throw new Error(`Unparseable CNB date: ${value}`);
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function ssbMonth(value: string): string {
  const match = value.trim().match(/^(\d{4})M(\d{2})$/);
  if (!match) throw new Error(`Unparseable SSB month: ${value}`);
  return monthEnd(`${match[1]}-${match[2]}`);
}

function stamp(day: string): string {
  return `${isoDate(day)}T00:00:00.000Z`;
}

function daysBetween(later: string, earlier: string): number {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86_400_000);
}

function addPoint(map: PointMap, id: string, observedOn: string, value: number, period?: string) {
  if (!Number.isFinite(value)) return;
  const list = map.get(id) ?? [];
  list.push({ observed_at: stamp(observedOn), value, ...(period ? { period } : {}) });
  map.set(id, list);
}

function withinDays(observedOn: string, collectedAt: string, days: number): boolean {
  return daysBetween(collectedAt.slice(0, 10), observedOn) <= days && daysBetween(collectedAt.slice(0, 10), observedOn) >= 0;
}

function withinYears(year: number, collectedAt: string, years: number): boolean {
  const current = Number(collectedAt.slice(0, 4));
  return year >= current - years && year <= current;
}

function preferredCurrencies(area: string): string[] {
  return PREFERRED_CURRENCY[area] ?? ['EUR'];
}

function jsonStatValue(data: { id: string[]; size: number[]; value: Record<string, number> | Array<number | null> }, coords: Record<string, number>): number | null {
  let offset = 0;
  for (let i = 0; i < data.id.length; i++) offset = offset * (data.size[i] ?? 1) + (coords[data.id[i]!] ?? 0);
  const raw = Array.isArray(data.value) ? data.value[offset] : data.value[String(offset)];
  return raw === undefined || raw === null ? null : Number(raw);
}

function parsePublishedNumber(value: string): number {
  return Number(value.replace(/,/g, ''));
}

export function parseEcbFxHistory(xml: string, collectedAt: string): PointMap {
  const map: PointMap = new Map();
  const cubes = [...xml.matchAll(/<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]>([\s\S]*?)<\/Cube>/g)];
  if (!cubes.length) throw new Error('ECB history contained no observation dates');
  for (const cube of cubes) {
    const observed = cube[1]!;
    if (!withinDays(observed, collectedAt, FX_HISTORY_DAYS)) continue;
    for (const match of cube[2]!.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]\s*\/>/g)) {
      const published = Number(match[2]);
      if (!Number.isFinite(published) || published <= 0) continue;
      addPoint(map, `fx:ecb:EUR:${match[1]}`, observed, published);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('ECB history contained no rates in the collected window');
  return map;
}

export function parseBankOfCanadaFxHistory(payload: string, collectedAt: string): PointMap {
  const data = JSON.parse(payload) as { observations?: Array<Record<string, { v?: string } | string>> };
  if (!Array.isArray(data.observations) || !data.observations.length) throw new Error('Bank of Canada FX history contained no observations');
  const map: PointMap = new Map();
  for (const row of data.observations) {
    if (typeof row.d !== 'string' || !withinDays(row.d, collectedAt, FX_HISTORY_DAYS)) continue;
    for (const [series, value] of Object.entries(row)) {
      const match = series.match(/^FX([A-Z]{3})CAD$/);
      if (!match || typeof value !== 'object' || !value?.v) continue;
      const published = Number(value.v);
      if (!Number.isFinite(published) || published <= 0) continue;
      addPoint(map, `fx:bank-of-canada:${match[1]}:CAD`, row.d, published);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Bank of Canada FX history contained no current-window rates');
  return map;
}

export function parseCnbYearHistory(payload: string, collectedAt: string): PointMap {
  const lines = payload.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(Boolean);
  const header = lines[0]?.split('|') ?? [];
  if (header[0] !== 'Date' || header.length < 3) throw new Error('CNB year file missing header');
  const columns = header.slice(1).map((label) => {
    const match = label.trim().match(/^(\d+)\s+([A-Z]{3})$/);
    if (!match) return null;
    return { unit: Number(match[1]), code: match[2]! };
  });
  const map: PointMap = new Map();
  for (const line of lines.slice(1)) {
    const cols = line.split('|');
    if (!cols[0]) continue;
    const observed = cnbDate(cols[0]);
    if (!withinDays(observed, collectedAt, FX_HISTORY_DAYS)) continue;
    for (let i = 0; i < columns.length; i++) {
      const spec = columns[i];
      if (!spec || !isIsoCurrency(spec.code)) continue;
      const published = Number(cols[i + 1]);
      if (!Number.isFinite(published) || published <= 0 || !Number.isInteger(spec.unit) || spec.unit < 1) continue;
      addPoint(map, `fx:cnb:${spec.code}:CZK`, observed, published / spec.unit);
    }
  }
  return map;
}

export function parseNbpHistory(payloads: string[], collectedAt: string, table: 'A' | 'B'): PointMap {
  const map: PointMap = new Map();
  for (const payload of payloads) {
    const data = JSON.parse(payload) as Array<{ table: string; effectiveDate: string; rates: Array<{ code: string; mid: number }> }>;
    if (!Array.isArray(data)) throw new Error(`NBP table ${table} history malformed`);
    for (const current of data) {
      if (current.table !== table || !Array.isArray(current.rates) || !current.effectiveDate) continue;
      if (!withinDays(current.effectiveDate, collectedAt, FX_HISTORY_DAYS)) continue;
      for (const row of current.rates) {
        if (!isIsoCurrency(row.code) || !Number.isFinite(row.mid) || row.mid <= 0) continue;
        addPoint(map, `fx:nbp:${row.code}:PLN`, current.effectiveDate, Number(row.mid));
      }
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error(`NBP table ${table} history contained no rates`);
  return map;
}

export function parseNorgesHistory(csv: string, collectedAt: string): PointMap {
  const lines = csv.trim().split(/\r?\n/);
  const header = lines[0]?.split(';') ?? [];
  const index = (name: string) => {
    const found = header.indexOf(name);
    if (found < 0) throw new Error(`Norges Bank CSV missing ${name}`);
    return found;
  };
  const baseIdx = index('BASE_CUR'), quoteIdx = index('QUOTE_CUR'), calcIdx = index('CALCULATED'), unitIdx = index('UNIT_MULT'), dateIdx = index('TIME_PERIOD'), valueIdx = index('OBS_VALUE');
  const map: PointMap = new Map();
  for (const line of lines.slice(1)) {
    const cols = line.split(';');
    if (cols.length <= valueIdx) continue;
    const base = cols[baseIdx]!, quoteCur = cols[quoteIdx]!, observed = cols[dateIdx]!;
    if (cols[calcIdx] === 'true' || base === 'TWI' || base === 'I44') continue;
    if (!isIsoCurrency(base) || quoteCur !== 'NOK') continue;
    if (!withinDays(observed, collectedAt, FX_HISTORY_DAYS)) continue;
    const publishedUnit = 10 ** Number(cols[unitIdx]);
    const published = parsePublishedNumber(cols[valueIdx]!);
    if (!Number.isFinite(published) || published <= 0 || !Number.isInteger(publishedUnit) || publishedUnit < 1) continue;
    addPoint(map, `fx:norges-bank:${base}:NOK`, observed, published / publishedUnit);
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Norges Bank history contained no currency rates');
  return map;
}

export function parseRbaFxHistory(csv: string, collectedAt: string): PointMap {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length);
  const row = (label: string) => {
    const found = lines.find((line) => line.startsWith(`${label},`));
    if (!found) throw new Error(`RBA CSV missing ${label} row`);
    return parseCsvLine(found);
  };
  const units = row('Units');
  const sources = row('Source');
  const dataRows = lines.filter((line) => /^\d{2}-[A-Za-z]{3}-\d{4},/.test(line)).map(parseCsvLine);
  if (!dataRows.length) throw new Error('RBA CSV contained no observations');
  const map: PointMap = new Map();
  for (const latest of dataRows) {
    const observed = rbaFxDate(latest[0]!);
    if (!withinDays(observed, collectedAt, FX_HISTORY_DAYS)) continue;
    for (let i = 1; i < units.length; i++) {
      if (sources[i] !== 'RBA') continue;
      const unit = units[i] ?? '';
      if (!isIsoCurrency(unit) || unit === 'AUD') continue;
      const published = Number(latest[i]);
      if (!latest[i] || !Number.isFinite(published) || published <= 0) continue;
      addPoint(map, `fx:rba:AUD:${unit}`, observed, published);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('RBA history contained no reusable official rates');
  return map;
}

export function parseFedHistory(csv: string, collectedAt: string): PointMap {
  const rows = csv.split(/\r?\n/).filter((line) => line.length).map(parseCsvLine);
  const currencyRow = rows.find((row) => row[0] === 'Currency:');
  const idRow = rows.find((row) => row[0]?.startsWith('Unique Identifier'));
  if (!currencyRow || !idRow) throw new Error('Federal Reserve H.10 CSV missing currency metadata');
  const dataRows = rows.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row[0] ?? ''));
  if (!dataRows.length) throw new Error('Federal Reserve H.10 CSV contained no observations');
  const map: PointMap = new Map();
  for (const latest of dataRows) {
    if (!withinDays(latest[0]!, collectedAt, FX_HISTORY_DAYS)) continue;
    for (let i = 1; i < currencyRow.length; i++) {
      const identifier = idRow[i] ?? '';
      const listed = currencyRow[i] === 'VEB' && identifier.includes('VES') ? 'VES' : currencyRow[i]!;
      if (!isIsoCurrency(listed)) continue;
      const published = Number(latest[i]);
      if (!latest[i] || latest[i] === 'ND' || !Number.isFinite(published) || published <= 0) continue;
      const usdPerForeign = identifier.includes('RXI$US_');
      const base = usdPerForeign ? listed : 'USD';
      const quote = usdPerForeign ? 'USD' : listed;
      addPoint(map, `fx:federal-reserve:${base}:${quote}`, latest[0]!, published);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Federal Reserve H.10 history contained no rates');
  return map;
}

export function parseEcbMirHistory(totalCsv: string, fixationCsv: string, collectedAt: string): PointMap {
  const rows = [...parseCsvRecords(totalCsv), ...parseCsvRecords(fixationCsv)];
  if (!rows.length) throw new Error('ECB MIR history contained no observations');
  const byKey = new Map<string, Array<{ area: string; currency: string; maturity: string; period: string; rate: number }>>();
  for (const row of rows) {
    const area = row.REF_AREA === 'U2' ? 'EA' : row.REF_AREA;
    const maturity = row.MATURITY_NOT_IRATE;
    const currency = row.CURRENCY_TRANS;
    const period = row.TIME_PERIOD;
    const rate = Number(row.OBS_VALUE);
    if (!area || !maturity || !currency || !period || !ECB_FIXATION[maturity] || !Number.isFinite(rate) || rate <= 0) continue;
    if (!COUNTRY_NAMES[area]) continue;
    if (!withinYears(Number(period.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
    const key = `${area}|${maturity}`;
    const list = byKey.get(key) ?? [];
    list.push({ area, currency, maturity, period, rate });
    byKey.set(key, list);
  }
  const map: PointMap = new Map();
  for (const items of byKey.values()) {
    const preferred = preferredCurrencies(items[0]!.area);
    const available = preferred.find((currency) => items.some((item) => item.currency === currency));
    if (!available) continue;
    const spec = ECB_FIXATION[items[0]!.maturity]!;
    const id = `mortgage:ecb:${items[0]!.area}:${spec.product.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
    for (const item of items.filter((row) => row.currency === available)) {
      addPoint(map, id, monthEnd(item.period), item.rate, item.period);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('ECB MIR history contained no housing-loan rates');
  return map;
}

export function parseFreddieHistory(csv: string, collectedAt: string): PointMap {
  const rows = parseCsvRecords(csv).filter((row) => row.date);
  if (!rows.length) throw new Error('Freddie Mac PMMS history contained no observations');
  const map: PointMap = new Map();
  const products = [
    { field: 'pmms30', product: '30-year fixed-rate mortgage' },
    { field: 'pmms15', product: '15-year fixed-rate mortgage' },
    { field: 'pmms51', product: '5/1 adjustable-rate mortgage' }
  ];
  for (const row of rows) {
    const observed = usDate(row.date!);
    if (!withinYears(Number(observed.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
    for (const spec of products) {
      const rate = Number(row[spec.field]);
      if (!Number.isFinite(rate) || rate <= 0) continue;
      const id = `mortgage:freddie-mac:US:${spec.product.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      addPoint(map, id, observed, rate);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Freddie Mac PMMS history contained no mortgage products');
  return map;
}

export function parseBankOfEnglandHistory(csv: string, collectedAt: string): PointMap {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length);
  const headerLine = lines.find((line) => line.startsWith('DATE,'));
  if (!headerLine) throw new Error('Bank of England CSV missing DATE header');
  const header = parseCsvLine(headerLine);
  const dataRows = lines.filter((line) => /^\d{1,2} [A-Za-z]{3} \d{4},/.test(line)).map(parseCsvLine);
  if (!dataRows.length) throw new Error('Bank of England CSV contained no observations');
  const map: PointMap = new Map();
  for (const row of dataRows) {
    const observed = boeDate(row[0]!);
    if (!withinYears(Number(observed.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
    for (let i = 1; i < header.length; i++) {
      const spec = BOE_SERIES[header[i]!];
      if (!spec || !row[i] || row[i] === '..') continue;
      const rate = Number(row[i]);
      if (!Number.isFinite(rate) || rate <= 0) continue;
      const id = `mortgage:bank-of-england:GB:${spec.product.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      addPoint(map, id, observed, rate);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Bank of England history contained no mortgage rates');
  return map;
}

export function parseBankOfCanadaMortgageHistory(payload: string, collectedAt: string): PointMap {
  const data = JSON.parse(payload) as { observations?: Array<Record<string, { v?: string } | string>> };
  if (!Array.isArray(data.observations) || !data.observations.length) throw new Error('Bank of Canada mortgage history contained no observations');
  const map: PointMap = new Map();
  for (const row of data.observations) {
    if (typeof row.d !== 'string') continue;
    if (!withinYears(Number(row.d.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
    for (const [series, spec] of Object.entries(BOC_SERIES)) {
      const value = row[series];
      if (typeof value !== 'object' || !value?.v) continue;
      const rate = Number(value.v);
      if (!Number.isFinite(rate) || rate <= 0) continue;
      const id = `mortgage:bank-of-canada:CA:${spec.product.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      addPoint(map, id, row.d, rate);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Bank of Canada mortgage history contained no series');
  return map;
}

export function parseRbaMortgageHistory(csv: string, collectedAt: string): PointMap {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length);
  const seriesRow = lines.find((line) => line.startsWith('Series ID,'));
  if (!seriesRow) throw new Error('RBA F6 CSV missing Series ID row');
  const series = parseCsvLine(seriesRow);
  const dataRows = lines.filter((line) => /^\d{2}\/\d{2}\/\d{4},/.test(line)).map(parseCsvLine);
  if (!dataRows.length) throw new Error('RBA F6 CSV contained no observations');
  const map: PointMap = new Map();
  for (const row of dataRows) {
    const observed = rbaMortgageDate(row[0]!);
    if (!withinYears(Number(observed.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
    for (let i = 1; i < series.length; i++) {
      const spec = RBA_SERIES[series[i]!];
      if (!spec) continue;
      const rate = Number(row[i]);
      if (!row[i] || !Number.isFinite(rate) || rate <= 0) continue;
      const id = `mortgage:rba:AU:${spec.product.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      addPoint(map, id, observed, rate);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('RBA F6 history contained no housing-loan rates');
  return map;
}

export function parseStatisticsNorwayHistory(payload: string, collectedAt: string): PointMap {
  const data = JSON.parse(payload) as {
    id?: string[];
    size?: number[];
    dimension?: { Rentebinding?: { category?: { index?: Record<string, number> } }; Tid?: { category?: { index?: Record<string, number> } } };
    value?: Array<number | null>;
  };
  if (!Array.isArray(data.id) || !Array.isArray(data.size) || !Array.isArray(data.value)) throw new Error('Statistics Norway payload malformed');
  const bindingIndex = data.dimension?.Rentebinding?.category?.index;
  const timeIndex = data.dimension?.Tid?.category?.index;
  if (!bindingIndex || !timeIndex) throw new Error('Statistics Norway payload missing dimensions');
  const map: PointMap = new Map();
  for (const [period, timePos] of Object.entries(timeIndex)) {
    const observed = ssbMonth(period);
    if (!withinYears(Number(observed.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
    for (const [code, spec] of Object.entries(SSB_PRODUCTS)) {
      const binding = bindingIndex[code];
      if (binding === undefined) continue;
      const coords: Record<string, number> = { Utlanstype: 0, Sektor: 0, Rentebinding: binding, ContentsCode: 0, Tid: timePos };
      let offset = 0;
      for (let i = 0; i < data.id.length; i++) offset = offset * (data.size[i] ?? 1) + (coords[data.id[i]!] ?? 0);
      const rate = data.value[offset];
      if (rate === null || rate === undefined || !Number.isFinite(rate) || rate <= 0) continue;
      const id = `mortgage:statistics-norway:NO:${spec.product.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      addPoint(map, id, observed, rate, period);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Statistics Norway history contained no mortgage rates');
  return map;
}

const mortgageSlug = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function bcbHistoryDate(value: string): string {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) throw new Error(`Unparseable Banco Central do Brasil date: ${value}`);
  return monthEnd(`${match[3]}-${match[2]}`);
}

function namedMonthEnd(value: string): string {
  const months: Record<string, string> = {
    Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
    Ene: '01', Abr: '04', Ago: '08', Dic: '12'
  };
  const match = value.trim().match(/^([A-Za-z]{3})\.? ?(\d{4})$/);
  if (!match || !months[match[1]!]) throw new Error(`Unparseable month: ${value}`);
  return monthEnd(`${match[2]}-${months[match[1]!]}`);
}

export function parseBancoCentralBrasilHistory(payloads: Record<string, string>, collectedAt: string): PointMap {
  const map: PointMap = new Map();
  for (const [series, spec] of Object.entries(BCB_SERIES)) {
    const payload = payloads[series];
    if (!payload) continue;
    const rows = JSON.parse(payload) as Array<{ data?: string; valor?: string }>;
    if (!Array.isArray(rows)) throw new Error(`Banco Central do Brasil series ${series} history malformed`);
    const id = `mortgage:banco-central-brasil:BR:${mortgageSlug(spec.product)}`;
    for (const row of rows) {
      const rate = Number(row.valor);
      if (!row.data || !Number.isFinite(rate) || rate <= 0) continue;
      const observed = bcbHistoryDate(row.data);
      if (!withinYears(Number(observed.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
      addPoint(map, id, observed, rate);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Banco Central do Brasil history contained no housing-finance rates');
  return map;
}

export function parseBancoDeMexicoHistory(html: string, collectedAt: string): PointMap {
  const table = html.match(/id="tablaObservaciones_[^"]*SF43426"[\s\S]*?<\/table>/);
  if (!table) throw new Error('Banco de México history missing the average nominal mortgage series');
  const months = [...table[0].matchAll(/<th[^>]*>\s*([A-Za-z]{3} \d{4})\s*<\/th>/g)].map((match) => match[1]!);
  const values = [...table[0].matchAll(/tdObservacion[^>]*>\s*([0-9]+(?:\.[0-9]+)?)\s*</g)].map((match) => Number(match[1]));
  if (!months.length || months.length !== values.length) throw new Error('Banco de México mortgage history table was malformed');
  const map: PointMap = new Map();
  const id = 'mortgage:banco-de-mexico:MX:standard-15-year-fixed-rate-peso-mortgage-average-nominal-rate';
  for (let i = 0; i < months.length; i++) {
    const rate = values[i]!;
    if (!Number.isFinite(rate) || rate <= 0) continue;
    const observed = namedMonthEnd(months[i]!);
    if (!withinYears(Number(observed.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
    addPoint(map, id, observed, rate);
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Banco de México history contained no mortgage rates');
  return map;
}

export function parseBcrpHistory(payload: string, collectedAt: string): PointMap {
  const data = JSON.parse(payload) as { periods?: Array<{ name?: string; values?: string[] }> };
  if (!Array.isArray(data.periods) || !data.periods.length) throw new Error('BCRP history contained no observations');
  const map: PointMap = new Map();
  const id = 'mortgage:bcrp:PE:bank-mortgage-loans-in-soles-average-rate';
  for (const period of data.periods) {
    const rate = Number(period.values?.[0]);
    if (!period.name || !Number.isFinite(rate) || rate <= 0) continue;
    const observed = namedMonthEnd(period.name);
    if (!withinYears(Number(observed.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
    addPoint(map, id, observed, rate);
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('BCRP history contained no mortgage rates');
  return map;
}

export function parseBankOfKoreaHistory(payloads: Record<string, string>, collectedAt: string): PointMap {
  const map: PointMap = new Map();
  for (const [series, spec] of Object.entries(BOK_SERIES)) {
    const payload = payloads[series];
    if (!payload) continue;
    const data = JSON.parse(payload) as { StatisticSearch?: { row?: Array<{ TIME?: string; DATA_VALUE?: string }> } };
    const rows = data.StatisticSearch?.row;
    if (!Array.isArray(rows)) throw new Error(`Bank of Korea series ${series} history malformed`);
    const id = `mortgage:bank-of-korea:KR:${mortgageSlug(spec.product)}`;
    const seen = new Set<string>();
    for (const row of rows) {
      const rate = Number(row.DATA_VALUE);
      const match = row.TIME?.match(/^(\d{4})(\d{2})$/);
      if (!match || !Number.isFinite(rate) || rate <= 0) continue;
      const observed = monthEnd(`${match[1]}-${match[2]}`);
      if (!withinYears(Number(observed.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS) || seen.has(observed)) continue;
      seen.add(observed);
      addPoint(map, id, observed, rate);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Bank of Korea history contained no housing-loan rates');
  return map;
}

export function parseSouthAfricanReserveBankHistory(zipBytes: Buffer, collectedAt: string): PointMap {
  const observations = southAfricanReserveBankObservations(zipBytes);
  const map: PointMap = new Map();
  for (const [series, spec] of Object.entries(SARB_SERIES)) {
    const id = `mortgage:south-african-reserve-bank:ZA:${mortgageSlug(spec.product)}`;
    for (const row of observations[series] ?? []) {
      if (!withinYears(Number(row.observed_on.slice(0, 4)), collectedAt, MORTGAGE_HISTORY_YEARS)) continue;
      addPoint(map, id, row.observed_on, row.rate);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('South African Reserve Bank history contained no household mortgage rates');
  return map;
}

export function parseEurostatHicpHistory(payload: string, collectedAt: string): PointMap {
  const data = JSON.parse(payload) as {
    id?: string[];
    size?: number[];
    dimension?: Record<string, { category?: { index?: Record<string, number>; label?: Record<string, string> } }>;
    value?: Record<string, number>;
  };
  if (!Array.isArray(data.id) || !Array.isArray(data.size) || !data.value || !data.dimension?.geo?.category?.index || !data.dimension?.time?.category?.index) {
    throw new Error('Eurostat HICP payload malformed');
  }
  const geoIndex = data.dimension.geo.category.index;
  const geoLabel = data.dimension.geo.category.label ?? {};
  const timeIndex = data.dimension.time.category.index;
  const map: PointMap = new Map();
  for (const [geo, geoPos] of Object.entries(geoIndex)) {
    if (INF_EUROSTAT_SKIP.has(geo)) continue;
    const mapped = INF_EUROSTAT_GEO[geo] ?? { country: geo, country_name: (geoLabel[geo] ?? geo).replace(/\*$/, '') };
    if (mapped.country.length !== 2) continue;
    for (const [period, timePos] of Object.entries(timeIndex)) {
      const value = jsonStatValue({ id: data.id, size: data.size, value: data.value }, { freq: 0, unit: 0, coicop18: 0, geo: geoPos, time: timePos });
      if (value === null || !Number.isFinite(value)) continue;
      if (!withinYears(Number(period.slice(0, 4)), collectedAt, Math.ceil(INFLATION_HISTORY_MONTHS / 12))) continue;
      addPoint(map, `inflation:eurostat:${mapped.country}:hicp-all-items`, monthEnd(period), value, period);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Eurostat HICP history contained no annual rates');
  return map;
}

function parseOecdCpiHistoryCsv(csv: string, collectedAt: string): PointMap {
  const rows = parseCsvRecords(csv);
  if (!rows.length) throw new Error('OECD CPI history contained no observations');
  const map: PointMap = new Map();
  for (const row of rows) {
    const area = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const value = Number(row.OBS_VALUE);
    if (!area || !period || INF_OECD_SKIP.has(area) || row.METHODOLOGY !== 'N' || row.MEASURE !== 'CPI' || row.TRANSFORMATION !== 'GY' || row.EXPENDITURE !== '_T') continue;
    if (!Number.isFinite(value) || row.OBS_VALUE === '') continue;
    const mapped = INF_OECD_ISO3[area];
    if (!mapped) continue;
    if (!withinYears(Number(period.slice(0, 4)), collectedAt, Math.ceil(INFLATION_HISTORY_MONTHS / 12))) continue;
    addPoint(map, `inflation:oecd:${mapped.country}:cpi-all-items`, monthEnd(period), value, period);
  }
  return map;
}

export function parseOecdCpiHistory(c2018Csv: string, legacyCsv: string, collectedAt: string): PointMap {
  const preferred = parseOecdCpiHistoryCsv(c2018Csv, collectedAt);
  const legacy = parseOecdCpiHistoryCsv(legacyCsv, collectedAt);
  const map: PointMap = new Map(preferred);
  for (const [id, points] of legacy) {
    if (!map.has(id) || !(map.get(id)?.length)) map.set(id, points);
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('OECD CPI history contained no national year-over-year rates');
  return map;
}

export function parseOnsHistory(payload: string, collectedAt: string): PointMap {
  const data = JSON.parse(payload) as { months?: Array<{ date?: string; value?: string }> };
  if (!Array.isArray(data.months) || !data.months.length) throw new Error('ONS CPI payload contained no monthly observations');
  const months: Record<string, string> = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
  const map: PointMap = new Map();
  for (const row of data.months) {
    if (!row.date || !row.value || !Number.isFinite(Number(row.value))) continue;
    const match = row.date.trim().match(/^(\d{4}) ([A-Z]{3})$/);
    if (!match || !months[match[2]!]) continue;
    if (!withinYears(Number(match[1]), collectedAt, Math.ceil(INFLATION_HISTORY_MONTHS / 12))) continue;
    const period = `${match[1]}-${months[match[2]!]}`;
    addPoint(map, 'inflation:ons:GB:cpi-all-items', monthEnd(period), Number(row.value), period);
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('ONS CPI history contained no annual rates');
  return map;
}

export function parseIbgeHistory(payload: string, collectedAt: string): PointMap {
  const data = JSON.parse(payload) as Array<{ id?: string; resultados?: Array<{ series?: Array<{ serie?: Record<string, string> }> }> }>;
  const table = data[0];
  const serie = table?.resultados?.[0]?.series?.[0]?.serie;
  if (table?.id !== '2265' || !serie) throw new Error('IBGE IPCA payload malformed');
  const map: PointMap = new Map();
  for (const [raw, value] of Object.entries(serie)) {
    if (value === '' || !Number.isFinite(Number(value))) continue;
    const match = raw.match(/^(\d{4})(\d{2})$/);
    if (!match) continue;
    if (!withinYears(Number(match[1]), collectedAt, Math.ceil(INFLATION_HISTORY_MONTHS / 12))) continue;
    const period = `${match[1]}-${match[2]}`;
    addPoint(map, 'inflation:ibge:BR:ipca-all-items', monthEnd(period), Number(value), period);
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('IBGE IPCA history contained no 12-month rates');
  return map;
}

export function parseWorldBankInflationHistory(pages: string[], countriesPayload: string, collectedAt: string): PointMap {
  const countries = parseInflationWorldBankCountries(countriesPayload);
  const map: PointMap = new Map();
  for (const payload of pages) {
    const parsed = JSON.parse(payload) as [unknown, Array<{ country?: { id?: string }; date?: string; value?: number | null }>];
    if (!Array.isArray(parsed) || !Array.isArray(parsed[1])) throw new Error('World Bank inflation payload malformed');
    for (const row of parsed[1]) {
      const mapped = row.country?.id ? countries.get(row.country.id) : undefined;
      if (!mapped || !row.date || row.value === null || row.value === undefined || !Number.isFinite(row.value)) continue;
      if (!withinYears(Number(row.date), collectedAt, ANNUAL_HISTORY_YEARS)) continue;
      addPoint(map, `inflation:world-bank:${mapped.country}:cpi-all-items`, `${row.date}-12-31`, row.value, row.date);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('World Bank inflation history contained no annual rates');
  return map;
}

function usdPurchasingPower(priceLevelIndex: number): number {
  return 100 / priceLevelIndex;
}

export function parseWorldBankPriceLevelHistory(householdPages: string[], gdpPages: string[], countriesPayload: string, collectedAt: string, currentQuotes: ReturnType<typeof costOfLivingQuotes>): PointMap {
  const countries = parseCostWorldBankCountries(countriesPayload);
  const household = new Map<string, RateHistoryPoint[]>();
  const gdp = new Map<string, RateHistoryPoint[]>();
  const ingest = (pages: string[], indicator: string, target: Map<string, RateHistoryPoint[]>) => {
    for (const payload of pages) {
      const parsed = JSON.parse(payload) as [unknown, Array<{ indicator?: { id?: string }; country?: { id?: string }; date?: string; value?: number | null }>];
      if (!Array.isArray(parsed) || !Array.isArray(parsed[1])) throw new Error(`World Bank ${indicator} payload malformed`);
      for (const row of parsed[1]) {
        if (row.indicator?.id && row.indicator.id !== indicator) continue;
        const mapped = row.country?.id ? countries.get(row.country.id) : undefined;
        if (!mapped || !row.date || row.value === null || row.value === undefined || !Number.isFinite(row.value) || row.value <= 0) continue;
        if (!withinYears(Number(row.date), collectedAt, ANNUAL_HISTORY_YEARS)) continue;
        const list = target.get(mapped.country) ?? [];
        list.push({ observed_at: `${row.date}-12-31T00:00:00.000Z`, value: usdPurchasingPower(row.value), period: row.date });
        target.set(mapped.country, list);
      }
    }
  };
  ingest(householdPages, 'PA.NUS.PRVT.PLI', household);
  ingest(gdpPages, 'PA.NUS.GDP.PLI', gdp);
  const map: PointMap = new Map();
  for (const quote of currentQuotes.filter((item) => item.source === 'world-bank')) {
    const useGdp = /GDP price level/i.test(quote.measure);
    const points = (useGdp ? gdp.get(quote.country) : household.get(quote.country)) ?? [];
    if (points.length) map.set(rateId(quote), points);
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('World Bank price-level history contained no observations');
  return map;
}

export function parseOecdPriceLevelHistory(csv: string, collectedAt: string): PointMap {
  const rows = parseCsvRecords(csv);
  if (!rows.length) throw new Error('OECD PPP history contained no observations');
  const map: PointMap = new Map();
  for (const row of rows) {
    const area = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const value = Number(row.OBS_VALUE);
    if (!area || !period || COL_OECD_SKIP.has(area) || row.MEASURE !== 'PL' || row.ANALYTICAL_CATEGORIES !== 'A01' || row.BASE_REF_AREA !== 'USA') continue;
    if (!Number.isFinite(value) || row.OBS_VALUE === '' || value <= 0) continue;
    const mapped = COL_OECD_ISO3[area];
    if (!mapped || !withinYears(Number(period), collectedAt, ANNUAL_HISTORY_YEARS)) continue;
    addPoint(map, `cost-of-living:oecd:${mapped.country}`, `${period}-12-31`, usdPurchasingPower(value), period);
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('OECD PPP history contained no national price levels');
  return map;
}

export function parseEurostatPriceLevelHistory(payload: string, collectedAt: string): PointMap {
  const data = JSON.parse(payload) as {
    id?: string[];
    size?: number[];
    dimension?: Record<string, { category?: { index?: Record<string, number>; label?: Record<string, string> } }>;
    value?: Record<string, number>;
  };
  if (!Array.isArray(data.id) || !Array.isArray(data.size) || !data.value || !data.dimension?.geo?.category?.index || !data.dimension?.time?.category?.index) {
    throw new Error('Eurostat PPP payload malformed');
  }
  const geoIndex = data.dimension.geo.category.index;
  const geoLabel = data.dimension.geo.category.label ?? {};
  const timeIndex = data.dimension.time.category.index;
  const usGeo = geoIndex.US;
  if (usGeo === undefined) throw new Error('Eurostat PPP payload contained no United States price level');
  const usByYear = new Map<string, number>();
  for (const [period, timePos] of Object.entries(timeIndex)) {
    const value = jsonStatValue({ id: data.id, size: data.size, value: data.value }, { freq: 0, indic_ppp: 0, ppp_cat18: 0, geo: usGeo, time: timePos });
    if (value !== null && Number.isFinite(value) && value > 0) usByYear.set(period, value);
  }
  const map: PointMap = new Map();
  for (const [geo, geoPos] of Object.entries(geoIndex)) {
    if (COL_EUROSTAT_SKIP.has(geo)) continue;
    const mapped = COL_EUROSTAT_GEO[geo] ?? { country: geo, country_name: (geoLabel[geo] ?? geo).replace(/\*$/, '') };
    if (mapped.country.length !== 2) continue;
    for (const [period, timePos] of Object.entries(timeIndex)) {
      const value = jsonStatValue({ id: data.id, size: data.size, value: data.value }, { freq: 0, indic_ppp: 0, ppp_cat18: 0, geo: geoPos, time: timePos });
      const usPli = usByYear.get(period);
      if (value === null || !Number.isFinite(value) || value <= 0 || !usPli) continue;
      if (!withinYears(Number(period), collectedAt, ANNUAL_HISTORY_YEARS)) continue;
      addPoint(map, `cost-of-living:eurostat:${mapped.country}`, `${period}-12-31`, usdPurchasingPower((value / usPli) * 100), period);
    }
  }
  if (![...map.values()].some((points) => points.length)) throw new Error('Eurostat PPP history contained no price levels');
  return map;
}

async function fetchBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 40) throw new Error(`Malformed short response (${buffer.length} bytes)`);
  return buffer;
}

async function fetchText(url: string, init: RequestInit = {}): Promise<string> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { ...init, headers: { 'user-agent': UA, accept: '*/*', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      const text = await response.text();
      if (text.length < 20) throw new Error(`Malformed short response (${text.length} bytes)`);
      return text;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

async function fetchWorldBankPages(baseUrl: string): Promise<string[]> {
  const first = await fetchText(baseUrl);
  const meta = JSON.parse(first) as [{ pages?: number }];
  const pages = [first];
  const totalPages = Number(meta[0]?.pages ?? 1);
  for (let page = 2; page <= totalPages; page++) pages.push(await fetchText(`${baseUrl}&page=${page}`));
  return pages;
}

function nbpWindows(collectedAt: string, days: number, chunk = 90): Array<{ start: string; end: string }> {
  const end = new Date(`${collectedAt.slice(0, 10)}T00:00:00Z`);
  const start = new Date(end.getTime() - days * 86_400_000);
  const windows: Array<{ start: string; end: string }> = [];
  let cursor = new Date(start);
  while (cursor <= end) {
    const windowEnd = new Date(Math.min(end.getTime(), cursor.getTime() + (chunk - 1) * 86_400_000));
    windows.push({ start: cursor.toISOString().slice(0, 10), end: windowEnd.toISOString().slice(0, 10) });
    cursor = new Date(windowEnd.getTime() + 86_400_000);
  }
  return windows;
}

function mergeMaps(target: PointMap, extra: PointMap) {
  for (const [id, points] of extra) {
    const list = target.get(id) ?? [];
    list.push(...points);
    target.set(id, list);
  }
}

function yearsAgoDate(collectedAt: string, years: number): string {
  return `${Number(collectedAt.slice(0, 4)) - years}-01-01`;
}

function boeFrom(collectedAt: string): string {
  const year = Number(collectedAt.slice(0, 4)) - MORTGAGE_HISTORY_YEARS;
  return `01/Jan/${year}`;
}

function oecdStart(collectedAt: string, years: number): string {
  return `${Number(collectedAt.slice(0, 4)) - years}-01`;
}

function annualRange(collectedAt: string): string {
  const year = Number(collectedAt.slice(0, 4));
  return `${year - ANNUAL_HISTORY_YEARS}:${year}`;
}

async function collectOne(source: string, run: () => Promise<PointMap>): Promise<{ source: string; status: 'success' | 'failed'; points: PointMap; errors: string[] }> {
  try {
    return { source, status: 'success', points: await run(), errors: [] };
  } catch (error) {
    return { source, status: 'failed', points: new Map(), errors: [error instanceof Error ? error.message : String(error)] };
  }
}

function attachSeries(quotes: RateQuote[], points: PointMap): RateHistorySeries[] {
  const series: RateHistorySeries[] = [];
  for (const quote of quotes) {
    const history = points.get(rateId(quote)) ?? [];
    const built = seriesFromQuote(quote, history.length ? history : [{
      observed_at: quote.observed_at,
      value: currentQuoteValue(quote),
      ...('period' in quote && quote.period ? { period: quote.period } : {})
    }]);
    if (!built.points.some((point) => point.observed_at.slice(0, 10) === quote.observed_at.slice(0, 10))) {
      built.points.push({
        observed_at: quote.observed_at,
        value: currentQuoteValue(quote),
        ...('period' in quote && quote.period ? { period: quote.period } : {})
      });
      built.points.sort((a, b) => a.observed_at.localeCompare(b.observed_at));
    }
    series.push(built);
  }
  return series;
}

export async function collectRateHistory(collectedAt = new Date().toISOString()): Promise<{ snapshot: RateHistorySnapshot; results: HistoryCollectorResult[] }> {
  const fxQuotes = exchangeQuotes(loadFxSnapshot());
  const mortgage = mortgageQuotes(loadMortgageSnapshot());
  const inflation = inflationQuotes(loadInflationSnapshot());
  const cost = costOfLivingQuotes(loadCostOfLivingSnapshot());
  const year = Number(collectedAt.slice(0, 4));
  const fxStart = new Date(Date.parse(`${collectedAt.slice(0, 10)}T00:00:00Z`) - FX_HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);

  const fxResults = await Promise.all([
    collectOne('ecb-fx', async () => parseEcbFxHistory(await fetchText(RATE_HISTORY_FETCH_URLS.ecbFx), collectedAt)),
    collectOne('bank-of-canada-fx', async () => parseBankOfCanadaFxHistory(await fetchText(`${RATE_HISTORY_FETCH_URLS.bocFx}${fxStart}`), collectedAt)),
    collectOne('cnb', async () => {
      const map: PointMap = new Map();
      mergeMaps(map, parseCnbYearHistory(await fetchText(`${RATE_HISTORY_FETCH_URLS.cnbYear}${year - 1}`), collectedAt));
      mergeMaps(map, parseCnbYearHistory(await fetchText(`${RATE_HISTORY_FETCH_URLS.cnbYear}${year}`), collectedAt));
      if (![...map.values()].some((points) => points.length)) throw new Error('CNB history contained no rates');
      return map;
    }),
    collectOne('nbp', async () => {
      const windows = nbpWindows(collectedAt, FX_HISTORY_DAYS);
      const fetched = await Promise.all(windows.map(async (window) => {
        const tableA = await fetchText(`${RATE_HISTORY_FETCH_URLS.nbpA}${window.start}/${window.end}/?format=json`).catch(() => '');
        const tableB = await fetchText(`${RATE_HISTORY_FETCH_URLS.nbpB}${window.start}/${window.end}/?format=json`).catch(() => '');
        return { tableA, tableB };
      }));
      const tableA = fetched.map((item) => item.tableA).filter(Boolean);
      const tableB = fetched.map((item) => item.tableB).filter(Boolean);
      if (!tableA.length) throw new Error('NBP history contained no table A windows');
      const map = parseNbpHistory(tableA, collectedAt, 'A');
      if (tableB.length) mergeMaps(map, parseNbpHistory(tableB, collectedAt, 'B'));
      return map;
    }),
    collectOne('norges-bank', async () => parseNorgesHistory(await fetchText(RATE_HISTORY_FETCH_URLS.norges), collectedAt)),
    collectOne('rba-fx', async () => parseRbaFxHistory(await fetchText(RATE_HISTORY_FETCH_URLS.rbaFx), collectedAt)),
    collectOne('federal-reserve', async () => parseFedHistory(await fetchText(RATE_HISTORY_FETCH_URLS.fed), collectedAt))
  ]);

  const mortgageResults = await Promise.all([
    collectOne('ecb-mortgage', async () => parseEcbMirHistory(await fetchText(RATE_HISTORY_FETCH_URLS.ecbMirTotal), await fetchText(RATE_HISTORY_FETCH_URLS.ecbMirFixation), collectedAt)),
    collectOne('freddie-mac', async () => parseFreddieHistory(await fetchText(RATE_HISTORY_FETCH_URLS.freddie), collectedAt)),
    collectOne('bank-of-england', async () => parseBankOfEnglandHistory(await fetchText(`${RATE_HISTORY_FETCH_URLS.boe}${boeFrom(collectedAt)}&Dateto=now&SeriesCodes=CFMZ6JM,CFMZ6JV,CFMZ6JO,CFMZ6K6,CFMZ6KA,CFMZ6K8,IUMBV34,IUMBV42,IUMB482,IUMZICQ,IUMTLMV&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N`), collectedAt)),
    collectOne('bank-of-canada-mortgage', async () => parseBankOfCanadaMortgageHistory(await fetchText(`${RATE_HISTORY_FETCH_URLS.bocMortgage}${yearsAgoDate(collectedAt, MORTGAGE_HISTORY_YEARS)}`), collectedAt)),
    collectOne('rba-mortgage', async () => parseRbaMortgageHistory(await fetchText(RATE_HISTORY_FETCH_URLS.rbaMortgage), collectedAt)),
    collectOne('statistics-norway', async () => parseStatisticsNorwayHistory(await fetchText(RATE_HISTORY_FETCH_URLS.ssb, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(SSB_MORTGAGE_HISTORY_QUERY) }), collectedAt)),
    collectOne('banco-central-brasil', async () => parseBancoCentralBrasilHistory({
      '20774': await fetchText(bcbHistoryUrl('20774', collectedAt, MORTGAGE_HISTORY_YEARS)),
      '20772': await fetchText(bcbHistoryUrl('20772', collectedAt, MORTGAGE_HISTORY_YEARS)),
      '20773': await fetchText(bcbHistoryUrl('20773', collectedAt, MORTGAGE_HISTORY_YEARS))
    }, collectedAt)),
    collectOne('banco-de-mexico', async () => parseBancoDeMexicoHistory(await fetchText(RATE_HISTORY_FETCH_URLS.banxico), collectedAt)),
    collectOne('bcrp', async () => parseBcrpHistory(await fetchText(RATE_HISTORY_FETCH_URLS.bcrp), collectedAt)),
    collectOne('bank-of-korea', async () => {
      const payloads: Record<string, string> = {};
      for (const series of Object.keys(BOK_SERIES)) {
        const rows: Array<{ TIME?: string; DATA_VALUE?: string }> = [];
        for (const url of bokHistoryUrls(series, collectedAt, MORTGAGE_HISTORY_YEARS)) {
          const data = JSON.parse(await fetchText(url)) as { StatisticSearch?: { row?: Array<{ TIME?: string; DATA_VALUE?: string }> } };
          rows.push(...(data.StatisticSearch?.row ?? []));
        }
        payloads[series] = JSON.stringify({ StatisticSearch: { row: rows } });
      }
      return parseBankOfKoreaHistory(payloads, collectedAt);
    }),
    collectOne('south-african-reserve-bank', async () => {
      const errors: string[] = [];
      for (const url of sarbMoneyBankingZipUrls(collectedAt)) {
        try {
          return parseSouthAfricanReserveBankHistory(await fetchBuffer(url), collectedAt);
        } catch (error) {
          errors.push(`${url}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      throw new Error(errors.join('; ') || 'South African Reserve Bank mortgage archive unavailable');
    })
  ]);

  const inflationResults = await Promise.all([
    collectOne('eurostat-inflation', async () => parseEurostatHicpHistory(await fetchText(RATE_HISTORY_FETCH_URLS.eurostatHicp), collectedAt)),
    collectOne('oecd-inflation', async () => parseOecdCpiHistory(
      await fetchText(`${RATE_HISTORY_FETCH_URLS.oecdC2018}${oecdStart(collectedAt, Math.ceil(INFLATION_HISTORY_MONTHS / 12))}`),
      await fetchText(`${RATE_HISTORY_FETCH_URLS.oecdLegacy}${oecdStart(collectedAt, Math.ceil(INFLATION_HISTORY_MONTHS / 12))}`),
      collectedAt
    )),
    collectOne('ons', async () => parseOnsHistory(await fetchText(RATE_HISTORY_FETCH_URLS.ons), collectedAt)),
    collectOne('ibge', async () => parseIbgeHistory(await fetchText(RATE_HISTORY_FETCH_URLS.ibge), collectedAt)),
    collectOne('world-bank-inflation', async () => {
      const countries = await fetchText(RATE_HISTORY_FETCH_URLS.worldBankCountries);
      const pages = await fetchWorldBankPages(`${RATE_HISTORY_FETCH_URLS.worldBankInflation}${annualRange(collectedAt)}`);
      return parseWorldBankInflationHistory(pages, countries, collectedAt);
    })
  ]);

  const costResults = await Promise.all([
    collectOne('eurostat-cost', async () => parseEurostatPriceLevelHistory(await fetchText(RATE_HISTORY_FETCH_URLS.eurostatPli), collectedAt)),
    collectOne('oecd-cost', async () => parseOecdPriceLevelHistory(await fetchText(`${RATE_HISTORY_FETCH_URLS.oecdPli}${Number(collectedAt.slice(0, 4)) - ANNUAL_HISTORY_YEARS}&dimensionAtObservation=AllDimensions&format=csvfilewithlabels`), collectedAt)),
    collectOne('world-bank-cost', async () => {
      const years = annualRange(collectedAt);
      const countries = await fetchText(COST_OF_LIVING_FETCH_URLS.worldBankCountries);
      const household = await fetchWorldBankPages(`${RATE_HISTORY_FETCH_URLS.worldBankHouseholdPli}${years}`);
      const gdp = await fetchWorldBankPages(`${RATE_HISTORY_FETCH_URLS.worldBankGdpPli}${years}`);
      return parseWorldBankPriceLevelHistory(household, gdp, countries, collectedAt, cost);
    })
  ]);

  const all = [...fxResults, ...mortgageResults, ...inflationResults, ...costResults];
  const points: PointMap = new Map();
  for (const result of all) mergeMaps(points, result.points);
  const series = [
    ...attachSeries(fxQuotes, points),
    ...attachSeries(mortgage, points),
    ...attachSeries(inflation, points),
    ...attachSeries(cost, points)
  ].sort((a, b) => a.id.localeCompare(b.id));

  return {
    snapshot: { generated_at: collectedAt, series },
    results: all.map((result) => ({ source: result.source, status: result.status, series: result.points.size, errors: result.errors }))
  };
}

export async function writeRateHistorySnapshot(path = defaultRateHistorySnapshotPath()): Promise<RateHistorySnapshot> {
  const { snapshot, results } = await collectRateHistory();
  if (!snapshot.series.some((series) => series.points.length > 1)) {
    throw new Error(`Rate-history collection produced no historical series: ${results.filter((result) => result.status === 'failed').map((result) => `${result.source}: ${result.errors.join(', ')}`).join('; ') || 'no series'}`);
  }
  writeFileSync(path, `${JSON.stringify(snapshot)}\n`);
  return snapshot;
}

export const rateHistoryCollectorInternals = {
  parseEcbFxHistory,
  parseBankOfCanadaFxHistory,
  parseCnbYearHistory,
  parseNbpHistory,
  parseNorgesHistory,
  parseRbaFxHistory,
  parseFedHistory,
  parseEcbMirHistory,
  parseFreddieHistory,
  parseBankOfEnglandHistory,
  parseBankOfCanadaMortgageHistory,
  parseRbaMortgageHistory,
  parseStatisticsNorwayHistory,
  parseBancoCentralBrasilHistory,
  parseBancoDeMexicoHistory,
  parseBcrpHistory,
  parseBankOfKoreaHistory,
  parseSouthAfricanReserveBankHistory,
  bcbHistoryUrl,
  bokHistoryUrls,
  parseEurostatHicpHistory,
  parseOecdCpiHistory,
  parseOnsHistory,
  parseIbgeHistory,
  parseWorldBankInflationHistory,
  parseWorldBankPriceLevelHistory,
  parseOecdPriceLevelHistory,
  parseEurostatPriceLevelHistory
};

void COST_OF_LIVING_SOURCES;
void INFLATION_SOURCES;
void MORTGAGE_SOURCES;
void FX_SOURCES;
