import { writeFileSync } from 'node:fs';
import { defaultInflationSnapshotPath } from './inflation-snapshot.js';
import type { InflationQuote, RatesSnapshot } from './rates.js';

const UA = 'PriceMCP/0.1 (+local prototype; respectful low-rate collector)';
const MONTHLY_STALE_AFTER_DAYS = 150;
const ANNUAL_STALE_AFTER_YEARS = 2;

export const INFLATION_SOURCES = {
  eurostat: {
    source: 'eurostat',
    source_name: 'Eurostat',
    source_url: 'https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table?lang=en',
    attribution: 'Source: Eurostat.',
    terms: 'Eurostat HICP monthly annual rates of change may be reused with attribution under CC BY 4.0. State any modification. https://ec.europa.eu/eurostat/help/copyright-notice'
  },
  oecd: {
    source: 'oecd',
    source_name: 'OECD',
    source_url: 'https://data-explorer.oecd.org/',
    attribution: 'Source: OECD.',
    terms: 'OECD consumer-price statistics may be reused with attribution. Cite the OECD as the source and indicate any processing. https://www.oecd.org/en/about/terms-conditions.html'
  },
  ons: {
    source: 'ons',
    source_name: 'Office for National Statistics',
    source_url: 'https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7g7/mm23',
    attribution: 'Source: Office for National Statistics, licensed under the Open Government Licence v3.0.',
    terms: 'ONS CPI annual rates are reused under the UK Open Government Licence v3.0 with attribution. https://www.ons.gov.uk/methodology/geography/licences'
  },
  ibge: {
    source: 'ibge',
    source_name: 'Instituto Brasileiro de Geografia e Estatística',
    source_url: 'https://sidra.ibge.gov.br/tabela/1737',
    attribution: 'Source: IBGE.',
    terms: 'IBGE IPCA statistics may be reused with attribution to IBGE. https://www.ibge.gov.br/acesso-informacao/institucional/acesso-a-informacao.html'
  },
  'world-bank': {
    source: 'world-bank',
    source_name: 'World Bank',
    source_url: 'https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG',
    attribution: 'Source: World Bank.',
    terms: 'World Bank World Development Indicators inflation series FP.CPI.TOTL.ZG is licensed under CC BY 4.0. Attribute the World Bank and indicate any modification. https://datacatalog.worldbank.org/public-licenses'
  }
} as const;

export const INFLATION_FETCH_URLS = {
  eurostat: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?format=JSON&lang=EN&coicop18=TOTAL&unit=RCH_A&lastTimePeriod=3',
  oecdC2018: 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES_COICOP2018@DF_PRICES_C2018_ALL,1.0/.M.N.CPI.PA._T.N.GY?dimensionAtObservation=AllDimensions&format=csvfilewithlabels&startPeriod=',
  oecdLegacy: 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/.M.N.CPI.PA._T.N.GY?dimensionAtObservation=AllDimensions&format=csvfilewithlabels&startPeriod=',
  ons: 'https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7g7/mm23/data',
  ibge: 'https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos/-3/variaveis/2265?localidades=N1[all]',
  worldBankCountries: 'https://api.worldbank.org/v2/country?format=json&per_page=400',
  worldBankInflation: 'https://api.worldbank.org/v2/country/all/indicator/FP.CPI.TOTL.ZG?format=json&per_page=400&date='
} as const;

type SourceMeta = (typeof INFLATION_SOURCES)[keyof typeof INFLATION_SOURCES];

export interface InflationCollectorResult {
  source: string;
  status: 'success' | 'failed';
  quotes: InflationQuote[];
  errors: string[];
}

export const EUROSTAT_SKIP = new Set(['EU', 'EA21', 'EA20', 'EA19', 'EEA']);
export const EUROSTAT_GEO: Record<string, { country: string; country_name: string }> = {
  EU27_2020: { country: 'EU', country_name: 'European Union' },
  EA: { country: 'EA', country_name: 'Euro area' },
  EL: { country: 'GR', country_name: 'Greece' },
  UK: { country: 'GB', country_name: 'United Kingdom' }
};

export const OECD_SKIP = new Set(['OECD', 'OECDE', 'G20', 'G7', 'EU27_2020', 'EA']);
export const OECD_ISO3: Record<string, { country: string; country_name: string }> = {
  ARG: { country: 'AR', country_name: 'Argentina' },
  AUS: { country: 'AU', country_name: 'Australia' },
  AUT: { country: 'AT', country_name: 'Austria' },
  BEL: { country: 'BE', country_name: 'Belgium' },
  BGR: { country: 'BG', country_name: 'Bulgaria' },
  BRA: { country: 'BR', country_name: 'Brazil' },
  CAN: { country: 'CA', country_name: 'Canada' },
  CHE: { country: 'CH', country_name: 'Switzerland' },
  CHL: { country: 'CL', country_name: 'Chile' },
  CHN: { country: 'CN', country_name: 'China' },
  COL: { country: 'CO', country_name: 'Colombia' },
  CRI: { country: 'CR', country_name: 'Costa Rica' },
  CZE: { country: 'CZ', country_name: 'Czechia' },
  DEU: { country: 'DE', country_name: 'Germany' },
  DNK: { country: 'DK', country_name: 'Denmark' },
  ESP: { country: 'ES', country_name: 'Spain' },
  EST: { country: 'EE', country_name: 'Estonia' },
  FIN: { country: 'FI', country_name: 'Finland' },
  FRA: { country: 'FR', country_name: 'France' },
  GBR: { country: 'GB', country_name: 'United Kingdom' },
  GRC: { country: 'GR', country_name: 'Greece' },
  HRV: { country: 'HR', country_name: 'Croatia' },
  HUN: { country: 'HU', country_name: 'Hungary' },
  IDN: { country: 'ID', country_name: 'Indonesia' },
  IND: { country: 'IN', country_name: 'India' },
  IRL: { country: 'IE', country_name: 'Ireland' },
  ISL: { country: 'IS', country_name: 'Iceland' },
  ISR: { country: 'IL', country_name: 'Israel' },
  ITA: { country: 'IT', country_name: 'Italy' },
  JPN: { country: 'JP', country_name: 'Japan' },
  KOR: { country: 'KR', country_name: 'South Korea' },
  LTU: { country: 'LT', country_name: 'Lithuania' },
  LUX: { country: 'LU', country_name: 'Luxembourg' },
  LVA: { country: 'LV', country_name: 'Latvia' },
  MEX: { country: 'MX', country_name: 'Mexico' },
  NLD: { country: 'NL', country_name: 'Netherlands' },
  NOR: { country: 'NO', country_name: 'Norway' },
  POL: { country: 'PL', country_name: 'Poland' },
  PRT: { country: 'PT', country_name: 'Portugal' },
  ROU: { country: 'RO', country_name: 'Romania' },
  SAU: { country: 'SA', country_name: 'Saudi Arabia' },
  SVK: { country: 'SK', country_name: 'Slovakia' },
  SVN: { country: 'SI', country_name: 'Slovenia' },
  SWE: { country: 'SE', country_name: 'Sweden' },
  TUR: { country: 'TR', country_name: 'Türkiye' },
  USA: { country: 'US', country_name: 'United States' },
  ZAF: { country: 'ZA', country_name: 'South Africa' }
};

const ONS_MONTHS: Record<string, string> = {
  JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
  JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12'
};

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

function daysBetween(later: string, earlier: string): number {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86_400_000);
}

function collectedDay(collectedAt: string): string {
  return collectedAt.slice(0, 10);
}

function monthEnd(period: string): string {
  const match = period.match(/^(\d{4})-(\d{2})$/);
  if (!match) throw new Error(`Unparseable month: ${period}`);
  const year = Number(match[1]), month = Number(match[2]);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${match[1]}-${match[2]}-${String(last).padStart(2, '0')}`;
}

function isoTimestamp(value: string, fallback: string): string {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return fallback;
  return new Date(parsed).toISOString();
}

function oecdStartPeriod(now = new Date()): string {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 8, 1));
  return `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}`;
}

function worldBankYears(now = new Date()): string {
  const year = now.getUTCFullYear();
  return `${year - 2}:${year}`;
}

function jsonStatValue(data: { id: string[]; size: number[]; value: Record<string, number> | Array<number | null> }, coords: Record<string, number>): number | null {
  let offset = 0;
  for (let i = 0; i < data.id.length; i++) offset = offset * (data.size[i] ?? 1) + (coords[data.id[i]!] ?? 0);
  const raw = Array.isArray(data.value) ? data.value[offset] : data.value[String(offset)];
  return raw === undefined || raw === null ? null : Number(raw);
}

function quote(meta: SourceMeta, collectedAt: string, fields: {
  country: string;
  country_name: string;
  index: string;
  measure: string;
  period: string;
  value: number;
  observed_on: string;
  published_at: string;
  source_url?: string;
  stale_after_days?: number;
}): InflationQuote {
  if (!Number.isFinite(fields.value) || fields.value <= -50 || fields.value > 10_000) {
    throw new Error(`Invalid inflation rate for ${fields.country} ${fields.period}`);
  }
  if (fields.stale_after_days !== undefined && daysBetween(collectedDay(collectedAt), fields.observed_on) > fields.stale_after_days) {
    throw new Error(`Stale inflation observation ${fields.observed_on} for ${fields.country}`);
  }
  return {
    kind: 'inflation',
    source: meta.source,
    source_name: meta.source_name,
    source_url: fields.source_url ?? meta.source_url,
    attribution: meta.attribution,
    terms: meta.terms,
    collected_at: collectedAt,
    observed_at: `${fields.observed_on}T00:00:00.000Z`,
    published_at: isoTimestamp(fields.published_at, collectedAt),
    geography: fields.country,
    country: fields.country,
    country_name: fields.country_name,
    index: fields.index,
    measure: fields.measure,
    period: fields.period,
    value: fields.value,
    unit: 'percent'
  };
}

export function parseEurostatHicp(payload: string, collectedAt: string): InflationQuote[] {
  const data = JSON.parse(payload) as {
    updated?: string;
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
  const published = data.updated ?? collectedAt;
  const quotes: InflationQuote[] = [];
  for (const [geo, geoPos] of Object.entries(geoIndex)) {
    if (EUROSTAT_SKIP.has(geo)) continue;
    const mapped = EUROSTAT_GEO[geo] ?? { country: geo, country_name: (geoLabel[geo] ?? geo).replace(/\*$/, '') };
    if (mapped.country.length !== 2) continue;
    const latest = Object.entries(timeIndex)
      .map(([period, timePos]) => ({ period, value: jsonStatValue({ id: data.id!, size: data.size!, value: data.value! }, { freq: 0, unit: 0, coicop18: 0, geo: geoPos, time: timePos }) }))
      .filter((item) => item.value !== null && Number.isFinite(item.value))
      .sort((a, b) => a.period.localeCompare(b.period))
      .at(-1);
    if (!latest || latest.value === null) continue;
    const observed = monthEnd(latest.period);
    if (daysBetween(collectedDay(collectedAt), observed) > MONTHLY_STALE_AFTER_DAYS) continue;
    quotes.push(quote(INFLATION_SOURCES.eurostat, collectedAt, {
      country: mapped.country,
      country_name: mapped.country_name,
      index: 'HICP all-items',
      measure: 'Headline HICP inflation, annual rate of change: the all-items Harmonised Index of Consumer Prices in this month compared with the same month a year earlier.',
      period: latest.period,
      value: latest.value,
      observed_on: observed,
      published_at: published,
      source_url: `https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table?lang=en&geo=${geo}`
    }));
  }
  if (!quotes.length) throw new Error('Eurostat HICP payload contained no current annual rates');
  return quotes;
}

function parseOecdCsv(csv: string, collectedAt: string, dataset: 'c2018' | 'legacy'): Array<InflationQuote & { dataset: 'c2018' | 'legacy' }> {
  const rows = parseCsvRecords(csv);
  if (!rows.length) throw new Error(`OECD ${dataset} payload contained no observations`);
  const latest = new Map<string, { area: string; name: string; period: string; value: number }>();
  for (const row of rows) {
    const area = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const value = Number(row.OBS_VALUE);
    if (!area || !period || OECD_SKIP.has(area) || row.METHODOLOGY !== 'N' || row.MEASURE !== 'CPI' || row.TRANSFORMATION !== 'GY' || row.EXPENDITURE !== '_T') continue;
    if (!Number.isFinite(value) || row.OBS_VALUE === '') continue;
    const previous = latest.get(area);
    if (!previous || period > previous.period) latest.set(area, { area, name: row['Reference area'] || area, period, value });
  }
  const quotes: Array<InflationQuote & { dataset: 'c2018' | 'legacy' }> = [];
  for (const item of latest.values()) {
    const mapped = OECD_ISO3[item.area];
    if (!mapped) continue;
    const observed = monthEnd(item.period);
    if (daysBetween(collectedDay(collectedAt), observed) > MONTHLY_STALE_AFTER_DAYS) continue;
    quotes.push({
      ...quote(INFLATION_SOURCES.oecd, collectedAt, {
        country: mapped.country,
        country_name: mapped.country_name,
        index: 'CPI all-items',
        measure: 'Headline national CPI inflation, year over year: the all-items consumer price index in this month compared with the same month a year earlier, as compiled by the OECD from the national statistics office.',
        period: item.period,
        value: item.value,
        observed_on: observed,
        published_at: collectedAt,
        source_url: dataset === 'c2018'
          ? 'https://data-explorer.oecd.org/vis?df[ds]=DisseminateFinalDMZ&df[id]=DSD_PRICES_COICOP2018%40DF_PRICES_C2018_ALL'
          : 'https://data-explorer.oecd.org/vis?df[ds]=DisseminateFinalDMZ&df[id]=DSD_PRICES%40DF_PRICES_ALL'
      }),
      dataset
    });
  }
  return quotes;
}

export function parseOecdCpi(c2018Csv: string, legacyCsv: string, collectedAt: string): InflationQuote[] {
  const combined = [...parseOecdCsv(c2018Csv, collectedAt, 'c2018'), ...parseOecdCsv(legacyCsv, collectedAt, 'legacy')];
  const chosen = new Map<string, InflationQuote & { dataset: 'c2018' | 'legacy' }>();
  for (const item of combined) {
    const current = chosen.get(item.country);
    if (!current || item.period > current.period || (item.period === current.period && item.dataset === 'c2018' && current.dataset !== 'c2018')) {
      chosen.set(item.country, item);
    }
  }
  const quotes = [...chosen.values()].map(({ dataset: _dataset, ...item }) => item);
  if (!quotes.length) throw new Error('OECD CPI payload contained no current national year-over-year rates');
  return quotes;
}

export function parseOnsCpi(payload: string, collectedAt: string): InflationQuote[] {
  const data = JSON.parse(payload) as {
    months?: Array<{ date?: string; value?: string; year?: string; month?: string; updateDate?: string }>;
    description?: { title?: string; releaseDate?: string; cdid?: string };
  };
  if (!Array.isArray(data.months) || !data.months.length) throw new Error('ONS CPI payload contained no monthly observations');
  const latest = [...data.months].reverse().find((row) => row.value && Number.isFinite(Number(row.value)));
  if (!latest?.date || !latest.value) throw new Error('ONS CPI payload contained no current annual rate');
  const match = latest.date.trim().match(/^(\d{4}) ([A-Z]{3})$/);
  if (!match) throw new Error(`Unparseable ONS month: ${latest.date}`);
  const month = ONS_MONTHS[match[2]!];
  if (!month) throw new Error(`Unparseable ONS month: ${latest.date}`);
  const period = `${match[1]}-${month}`;
  return [quote(INFLATION_SOURCES.ons, collectedAt, {
    country: 'GB',
    country_name: 'United Kingdom',
    index: 'CPI all-items',
    measure: 'Headline CPI inflation, annual rate: the UK Consumer Prices Index all-items 12-month rate. This is CPI, not CPIH.',
    period,
    value: Number(latest.value),
    observed_on: monthEnd(period),
    published_at: data.description?.releaseDate ?? latest.updateDate ?? collectedAt,
    stale_after_days: MONTHLY_STALE_AFTER_DAYS
  })];
}

export function parseIbgeIpca(payload: string, collectedAt: string): InflationQuote[] {
  const data = JSON.parse(payload) as Array<{
    id?: string;
    variavel?: string;
    resultados?: Array<{ series?: Array<{ serie?: Record<string, string> }> }>;
  }>;
  const table = data[0];
  const serie = table?.resultados?.[0]?.series?.[0]?.serie;
  if (table?.id !== '2265' || !serie) throw new Error('IBGE IPCA payload malformed');
  const latest = Object.entries(serie)
    .filter(([, value]) => value !== '' && Number.isFinite(Number(value)))
    .sort((a, b) => a[0].localeCompare(b[0]))
    .at(-1);
  if (!latest) throw new Error('IBGE IPCA payload contained no current 12-month rate');
  const match = latest[0].match(/^(\d{4})(\d{2})$/);
  if (!match) throw new Error(`Unparseable IBGE period: ${latest[0]}`);
  const period = `${match[1]}-${match[2]}`;
  return [quote(INFLATION_SOURCES.ibge, collectedAt, {
    country: 'BR',
    country_name: 'Brazil',
    index: 'IPCA all-items',
    measure: 'Headline IPCA inflation, 12-month accumulated change: Brazil’s official consumer price index over the latest 12 months.',
    period,
    value: Number(latest[1]),
    observed_on: monthEnd(period),
    published_at: collectedAt,
    stale_after_days: MONTHLY_STALE_AFTER_DAYS
  })];
}

export function parseWorldBankCountries(payload: string): Map<string, { country: string; country_name: string }> {
  const parsed = JSON.parse(payload) as [unknown, Array<{ iso2Code?: string; name?: string; region?: { value?: string } }>];
  if (!Array.isArray(parsed) || !Array.isArray(parsed[1])) throw new Error('World Bank country payload malformed');
  const countries = new Map<string, { country: string; country_name: string }>();
  for (const row of parsed[1]) {
    if (!row.iso2Code || row.iso2Code.length !== 2 || row.region?.value === 'Aggregates') continue;
    countries.set(row.iso2Code, { country: row.iso2Code, country_name: row.name ?? row.iso2Code });
  }
  if (!countries.size) throw new Error('World Bank country payload contained no countries');
  return countries;
}

export function parseWorldBankInflation(pages: string[], countriesPayload: string, collectedAt: string): InflationQuote[] {
  const countries = parseWorldBankCountries(countriesPayload);
  const latest = new Map<string, { country: string; country_name: string; year: string; value: number; published: string }>();
  let published = collectedAt;
  for (const payload of pages) {
    const parsed = JSON.parse(payload) as [{ lastupdated?: string; pages?: number }, Array<{ country?: { id?: string; value?: string }; date?: string; value?: number | null }>];
    if (!Array.isArray(parsed) || !parsed[0] || !Array.isArray(parsed[1])) throw new Error('World Bank inflation payload malformed');
    if (parsed[0].lastupdated) published = `${parsed[0].lastupdated}T00:00:00.000Z`;
    for (const row of parsed[1]) {
      const code = row.country?.id;
      const mapped = code ? countries.get(code) : undefined;
      if (!mapped || !row.date || row.value === null || row.value === undefined || !Number.isFinite(row.value)) continue;
      const previous = latest.get(mapped.country);
      if (!previous || row.date > previous.year) latest.set(mapped.country, { ...mapped, year: row.date, value: row.value, published });
    }
  }
  const minYear = Number(collectedAt.slice(0, 4)) - ANNUAL_STALE_AFTER_YEARS;
  const quotes = [...latest.values()]
    .filter((item) => Number(item.year) >= minYear)
    .map((item) => quote(INFLATION_SOURCES['world-bank'], collectedAt, {
      country: item.country,
      country_name: item.country_name,
      index: 'CPI all-items',
      measure: `Annual average consumer-price inflation for ${item.year}: the World Bank yearly figure, not a monthly year-over-year CPI print.`,
      period: item.year,
      value: item.value,
      observed_on: `${item.year}-12-31`,
      published_at: item.published,
      source_url: `https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG?locations=${item.country}`
    }));
  if (!quotes.length) throw new Error('World Bank payload contained no current annual inflation rates');
  return quotes;
}

async function fetchText(url: string): Promise<string> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      const text = await response.text();
      if (text.length < 40) throw new Error(`Malformed short response (${text.length} bytes)`);
      return text;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

async function collectOne(source: string, run: () => Promise<InflationQuote[]>): Promise<InflationCollectorResult> {
  try {
    return { source, status: 'success', quotes: await run(), errors: [] };
  } catch (error) {
    return { source, status: 'failed', quotes: [], errors: [error instanceof Error ? error.message : String(error)] };
  }
}

async function collectWorldBank(collectedAt: string): Promise<InflationQuote[]> {
  const countries = await fetchText(INFLATION_FETCH_URLS.worldBankCountries);
  const first = await fetchText(`${INFLATION_FETCH_URLS.worldBankInflation}${worldBankYears()}`);
  const meta = JSON.parse(first) as [{ pages?: number }];
  const pages = [first];
  const totalPages = Number(meta[0]?.pages ?? 1);
  for (let page = 2; page <= totalPages; page++) {
    pages.push(await fetchText(`${INFLATION_FETCH_URLS.worldBankInflation}${worldBankYears()}&page=${page}`));
  }
  return parseWorldBankInflation(pages, countries, collectedAt);
}

export async function collectInflationRates(collectedAt = new Date().toISOString()): Promise<{ snapshot: RatesSnapshot; results: InflationCollectorResult[] }> {
  const startPeriod = oecdStartPeriod(new Date(collectedAt));
  const results = await Promise.all([
    collectOne('eurostat', async () => parseEurostatHicp(await fetchText(INFLATION_FETCH_URLS.eurostat), collectedAt)),
    collectOne('oecd', async () => parseOecdCpi(
      await fetchText(`${INFLATION_FETCH_URLS.oecdC2018}${startPeriod}`),
      await fetchText(`${INFLATION_FETCH_URLS.oecdLegacy}${startPeriod}`),
      collectedAt
    )),
    collectOne('ons', async () => parseOnsCpi(await fetchText(INFLATION_FETCH_URLS.ons), collectedAt)),
    collectOne('ibge', async () => parseIbgeIpca(await fetchText(INFLATION_FETCH_URLS.ibge), collectedAt)),
    collectOne('world-bank', async () => collectWorldBank(collectedAt))
  ]);
  const quotes = results.flatMap((result) => result.quotes)
    .sort((a, b) => a.country.localeCompare(b.country) || a.source.localeCompare(b.source) || a.measure.localeCompare(b.measure));
  return { snapshot: { generated_at: collectedAt, quotes }, results };
}

export async function writeInflationSnapshot(path = defaultInflationSnapshotPath()): Promise<RatesSnapshot> {
  const { snapshot, results } = await collectInflationRates();
  const failed = results.filter((result) => result.status === 'failed');
  if (!snapshot.quotes.length || failed.length) throw new Error(`Inflation collection incomplete: ${failed.map((result) => `${result.source}: ${result.errors.join(', ')}`).join('; ') || 'no quotes'}`);
  writeFileSync(path, `${JSON.stringify(snapshot, null, 2)}\n`);
  return snapshot;
}

export const inflationCollectorInternals = { parseEurostatHicp, parseOecdCpi, parseOnsCpi, parseIbgeIpca, parseWorldBankInflation, parseWorldBankCountries };
