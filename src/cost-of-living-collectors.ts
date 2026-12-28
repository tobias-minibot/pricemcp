import { writeFileSync } from 'node:fs';
import { defaultCostOfLivingSnapshotPath } from './cost-of-living-snapshot.js';
import type { CostOfLivingQuote, RatesSnapshot } from './rates.js';

const UA = 'PriceMCP/0.1 (+local prototype; respectful low-rate collector)';
const ANNUAL_STALE_AFTER_YEARS = 3;

export const COST_OF_LIVING_SOURCES = {
  eurostat: {
    source: 'eurostat',
    source_name: 'Eurostat',
    source_url: 'https://ec.europa.eu/eurostat/databrowser/view/prc_ppp_ind_1/default/table?lang=en',
    attribution: 'Source: Eurostat.',
    terms: 'Eurostat purchasing-power parity price level indices may be reused with attribution under CC BY 4.0. State any modification, including rebasing from EU27=100 to the United States. https://ec.europa.eu/eurostat/help/copyright-notice'
  },
  oecd: {
    source: 'oecd',
    source_name: 'OECD',
    source_url: 'https://data-explorer.oecd.org/vis?df[ds]=DisseminateFinalDMZ&df[id]=DSD_PPP%40DF_PPP',
    attribution: 'Source: OECD.',
    terms: 'OECD purchasing-power parity statistics may be reused with attribution. Cite the OECD as the source and indicate any processing. https://www.oecd.org/en/about/terms-conditions.html'
  },
  'world-bank': {
    source: 'world-bank',
    source_name: 'World Bank',
    source_url: 'https://data.worldbank.org/indicator/PA.NUS.PRVT.PLI',
    attribution: 'Source: World Bank.',
    terms: 'World Bank World Development Indicators price level indexes PA.NUS.PRVT.PLI and PA.NUS.GDP.PLI are licensed under CC BY 4.0. Attribute the World Bank and indicate any modification. https://datacatalog.worldbank.org/public-licenses'
  }
} as const;

export const COST_OF_LIVING_FETCH_URLS = {
  eurostat: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_ppp_ind_1?format=JSON&lang=EN&indic_ppp=PLI_EU27_2020&ppp_cat18=A01&lastTimePeriod=3',
  oecd: 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PPP@DF_PPP/.A.PL.A01.IX.USA?startPeriod=',
  worldBankCountries: 'https://api.worldbank.org/v2/country?format=json&per_page=400',
  worldBankHouseholdPli: 'https://api.worldbank.org/v2/country/all/indicator/PA.NUS.PRVT.PLI?format=json&per_page=400&date=',
  worldBankGdpPli: 'https://api.worldbank.org/v2/country/all/indicator/PA.NUS.GDP.PLI?format=json&per_page=400&date='
} as const;

type SourceMeta = (typeof COST_OF_LIVING_SOURCES)[keyof typeof COST_OF_LIVING_SOURCES];

export interface CostOfLivingCollectorResult {
  source: string;
  status: 'success' | 'failed';
  quotes: CostOfLivingQuote[];
  errors: string[];
}

export const EUROSTAT_SKIP = new Set(['CPC1', 'EA19', 'EA20']);
export const EUROSTAT_GEO: Record<string, { country: string; country_name: string }> = {
  EU27_2020: { country: 'EU', country_name: 'European Union' },
  EA21: { country: 'EA', country_name: 'Euro area' },
  EL: { country: 'GR', country_name: 'Greece' },
  UK: { country: 'GB', country_name: 'United Kingdom' }
};

export const OECD_SKIP = new Set(['OECD', 'OECDE', 'G20', 'G7', 'EU27_2020', 'EA20', 'EA21', 'EA']);
export const OECD_ISO3: Record<string, { country: string; country_name: string }> = {
  ALB: { country: 'AL', country_name: 'Albania' },
  AUS: { country: 'AU', country_name: 'Australia' },
  AUT: { country: 'AT', country_name: 'Austria' },
  BEL: { country: 'BE', country_name: 'Belgium' },
  BGR: { country: 'BG', country_name: 'Bulgaria' },
  BIH: { country: 'BA', country_name: 'Bosnia and Herzegovina' },
  CAN: { country: 'CA', country_name: 'Canada' },
  CHE: { country: 'CH', country_name: 'Switzerland' },
  CHL: { country: 'CL', country_name: 'Chile' },
  COL: { country: 'CO', country_name: 'Colombia' },
  CRI: { country: 'CR', country_name: 'Costa Rica' },
  CYP: { country: 'CY', country_name: 'Cyprus' },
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
  MKD: { country: 'MK', country_name: 'North Macedonia' },
  MLT: { country: 'MT', country_name: 'Malta' },
  MNE: { country: 'ME', country_name: 'Montenegro' },
  NLD: { country: 'NL', country_name: 'Netherlands' },
  NOR: { country: 'NO', country_name: 'Norway' },
  NZL: { country: 'NZ', country_name: 'New Zealand' },
  POL: { country: 'PL', country_name: 'Poland' },
  PRT: { country: 'PT', country_name: 'Portugal' },
  ROU: { country: 'RO', country_name: 'Romania' },
  SRB: { country: 'RS', country_name: 'Serbia' },
  SVK: { country: 'SK', country_name: 'Slovakia' },
  SVN: { country: 'SI', country_name: 'Slovenia' },
  SWE: { country: 'SE', country_name: 'Sweden' },
  TUR: { country: 'TR', country_name: 'Türkiye' },
  USA: { country: 'US', country_name: 'United States' }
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

function isoTimestamp(value: string, fallback: string): string {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return fallback;
  return new Date(parsed).toISOString();
}

function minYear(collectedAt: string): number {
  return Number(collectedAt.slice(0, 4)) - ANNUAL_STALE_AFTER_YEARS;
}

function oecdStartPeriod(now = new Date()): string {
  return String(now.getUTCFullYear() - ANNUAL_STALE_AFTER_YEARS);
}

function worldBankYears(now = new Date()): string {
  const year = now.getUTCFullYear();
  return `${year - ANNUAL_STALE_AFTER_YEARS}:${year}`;
}

function jsonStatValue(data: { id: string[]; size: number[]; value: Record<string, number> | Array<number | null> }, coords: Record<string, number>): number | null {
  let offset = 0;
  for (let i = 0; i < data.id.length; i++) offset = offset * (data.size[i] ?? 1) + (coords[data.id[i]!] ?? 0);
  const raw = Array.isArray(data.value) ? data.value[offset] : data.value[String(offset)];
  return raw === undefined || raw === null ? null : Number(raw);
}

function usdPurchasingPower(priceLevelIndex: number): number {
  if (!Number.isFinite(priceLevelIndex) || priceLevelIndex <= 0) {
    throw new Error(`Invalid price level index ${priceLevelIndex}`);
  }
  return 100 / priceLevelIndex;
}

function quote(meta: SourceMeta, collectedAt: string, fields: {
  country: string;
  country_name: string;
  measure: string;
  period: string;
  price_level_index: number;
  published_price_level_index: number;
  published_base: string;
  published_at: string;
  source_url?: string;
}): CostOfLivingQuote {
  if (!Number.isFinite(fields.price_level_index) || fields.price_level_index <= 0 || fields.price_level_index > 1_000) {
    throw new Error(`Invalid cost-of-living price level for ${fields.country} ${fields.period}`);
  }
  if (!Number.isFinite(fields.published_price_level_index) || fields.published_price_level_index <= 0) {
    throw new Error(`Invalid published price level for ${fields.country} ${fields.period}`);
  }
  if (Number(fields.period) < minYear(collectedAt)) {
    throw new Error(`Stale cost-of-living observation ${fields.period} for ${fields.country}`);
  }
  const usd = usdPurchasingPower(fields.price_level_index);
  return {
    kind: 'cost_of_living',
    source: meta.source,
    source_name: meta.source_name,
    source_url: fields.source_url ?? meta.source_url,
    attribution: meta.attribution,
    terms: meta.terms,
    collected_at: collectedAt,
    observed_at: `${fields.period}-12-31T00:00:00.000Z`,
    published_at: isoTimestamp(fields.published_at, collectedAt),
    geography: fields.country,
    country: fields.country,
    country_name: fields.country_name,
    measure: fields.measure,
    period: fields.period,
    price_level_index: fields.price_level_index,
    published_price_level_index: fields.published_price_level_index,
    published_base: fields.published_base,
    usd_purchasing_power: usd,
    value: usd,
    unit: 'usd_purchasing_power',
    reference_currency: 'USD'
  };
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

function latestWorldBankSeries(pages: string[], countries: Map<string, { country: string; country_name: string }>, collectedAt: string, indicator: string): {
  published: string;
  latest: Map<string, { country: string; country_name: string; year: string; value: number }>;
} {
  const latest = new Map<string, { country: string; country_name: string; year: string; value: number }>();
  let published = collectedAt;
  for (const payload of pages) {
    const parsed = JSON.parse(payload) as [{ lastupdated?: string }, Array<{ indicator?: { id?: string }; country?: { id?: string }; date?: string; value?: number | null }>];
    if (!Array.isArray(parsed) || !parsed[0] || !Array.isArray(parsed[1])) throw new Error(`World Bank ${indicator} payload malformed`);
    if (parsed[0].lastupdated) published = `${parsed[0].lastupdated}T00:00:00.000Z`;
    for (const row of parsed[1]) {
      if (row.indicator?.id && row.indicator.id !== indicator) continue;
      const code = row.country?.id;
      const mapped = code ? countries.get(code) : undefined;
      if (!mapped || !row.date || row.value === null || row.value === undefined || !Number.isFinite(row.value) || row.value <= 0) continue;
      const previous = latest.get(mapped.country);
      if (!previous || row.date > previous.year) latest.set(mapped.country, { ...mapped, year: row.date, value: row.value });
    }
  }
  return { published, latest };
}

export function parseWorldBankPriceLevels(householdPages: string[], gdpPages: string[], countriesPayload: string, collectedAt: string): CostOfLivingQuote[] {
  const countries = parseWorldBankCountries(countriesPayload);
  const household = latestWorldBankSeries(householdPages, countries, collectedAt, 'PA.NUS.PRVT.PLI');
  const gdp = latestWorldBankSeries(gdpPages, countries, collectedAt, 'PA.NUS.GDP.PLI');
  const quotes: CostOfLivingQuote[] = [];
  for (const item of household.latest.values()) {
    if (Number(item.year) < minYear(collectedAt)) continue;
    quotes.push(quote(COST_OF_LIVING_SOURCES['world-bank'], collectedAt, {
      country: item.country,
      country_name: item.country_name,
      measure: `Purchasing power parity price level for household consumption, ${item.year}: World Bank price level index for households and NPISH final consumption expenditure (United States = 100). One US dollar is worth ${usdPurchasingPower(item.value).toFixed(2)} US dollars of purchasing power here compared with the United States. This is a national comparison, not a precise personal budget.`,
      period: item.year,
      price_level_index: item.value,
      published_price_level_index: item.value,
      published_base: 'United States = 100',
      published_at: household.published,
      source_url: `https://data.worldbank.org/indicator/PA.NUS.PRVT.PLI?locations=${item.country}`
    }));
  }
  for (const item of gdp.latest.values()) {
    if (household.latest.has(item.country) || Number(item.year) < minYear(collectedAt)) continue;
    quotes.push(quote(COST_OF_LIVING_SOURCES['world-bank'], collectedAt, {
      country: item.country,
      country_name: item.country_name,
      measure: `Purchasing power parity price level for GDP, ${item.year}: World Bank GDP price level index (United States = 100). Household consumption price levels were not published for this country, so the GDP price level is shown instead. One US dollar is worth ${usdPurchasingPower(item.value).toFixed(2)} US dollars of purchasing power here compared with the United States. This is a national comparison, not a precise personal budget.`,
      period: item.year,
      price_level_index: item.value,
      published_price_level_index: item.value,
      published_base: 'United States = 100',
      published_at: gdp.published,
      source_url: `https://data.worldbank.org/indicator/PA.NUS.GDP.PLI?locations=${item.country}`
    }));
  }
  if (!quotes.some((item) => item.country === 'US')) throw new Error('World Bank payload contained no United States price level');
  if (quotes.length < 50) throw new Error('World Bank payload contained too few current price levels');
  return quotes;
}

export function parseOecdPriceLevels(csv: string, collectedAt: string): CostOfLivingQuote[] {
  const rows = parseCsvRecords(csv);
  if (!rows.length) throw new Error('OECD PPP payload contained no observations');
  const latest = new Map<string, { area: string; name: string; period: string; value: number }>();
  for (const row of rows) {
    const area = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const value = Number(row.OBS_VALUE);
    if (!area || !period || OECD_SKIP.has(area) || row.MEASURE !== 'PL' || row.ANALYTICAL_CATEGORIES !== 'A01' || row.BASE_REF_AREA !== 'USA') continue;
    if (!Number.isFinite(value) || row.OBS_VALUE === '') continue;
    const previous = latest.get(area);
    if (!previous || period > previous.period) latest.set(area, { area, name: row['Reference area'] || area, period, value });
  }
  const quotes: CostOfLivingQuote[] = [];
  for (const item of latest.values()) {
    const mapped = OECD_ISO3[item.area];
    if (!mapped || Number(item.period) < minYear(collectedAt)) continue;
    quotes.push(quote(COST_OF_LIVING_SOURCES.oecd, collectedAt, {
      country: mapped.country,
      country_name: mapped.country_name,
      measure: `Purchasing power parity price level for actual individual consumption, ${item.period}: OECD comparative price level (United States = 100). One US dollar is worth ${usdPurchasingPower(item.value).toFixed(2)} US dollars of purchasing power here compared with the United States. This is a national comparison, not a precise personal budget.`,
      period: item.period,
      price_level_index: item.value,
      published_price_level_index: item.value,
      published_base: 'United States = 100',
      published_at: collectedAt,
      source_url: 'https://data-explorer.oecd.org/vis?df[ds]=DisseminateFinalDMZ&df[id]=DSD_PPP%40DF_PPP'
    }));
  }
  if (!quotes.some((item) => item.country === 'US')) throw new Error('OECD PPP payload contained no United States price level');
  if (!quotes.length) throw new Error('OECD PPP payload contained no current national price levels');
  return quotes;
}

export function parseEurostatPriceLevels(payload: string, collectedAt: string): CostOfLivingQuote[] {
  const data = JSON.parse(payload) as {
    updated?: string;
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
  const published = data.updated ?? collectedAt;
  const usGeo = geoIndex.US;
  if (usGeo === undefined) throw new Error('Eurostat PPP payload contained no United States price level');
  const usByYear = new Map<string, number>();
  for (const [period, timePos] of Object.entries(timeIndex)) {
    const value = jsonStatValue({ id: data.id, size: data.size, value: data.value }, { freq: 0, indic_ppp: 0, ppp_cat18: 0, geo: usGeo, time: timePos });
    if (value !== null && Number.isFinite(value) && value > 0) usByYear.set(period, value);
  }
  const quotes: CostOfLivingQuote[] = [];
  for (const [geo, geoPos] of Object.entries(geoIndex)) {
    if (EUROSTAT_SKIP.has(geo)) continue;
    const mapped = EUROSTAT_GEO[geo] ?? { country: geo, country_name: (geoLabel[geo] ?? geo).replace(/\*$/, '') };
    if (mapped.country.length !== 2) continue;
    const latest = Object.entries(timeIndex)
      .map(([period, timePos]) => ({ period, value: jsonStatValue({ id: data.id!, size: data.size!, value: data.value! }, { freq: 0, indic_ppp: 0, ppp_cat18: 0, geo: geoPos, time: timePos }) }))
      .filter((item) => item.value !== null && Number.isFinite(item.value) && (item.value as number) > 0 && usByYear.has(item.period))
      .sort((a, b) => a.period.localeCompare(b.period))
      .at(-1);
    if (!latest || latest.value === null || Number(latest.period) < minYear(collectedAt)) continue;
    const usPli = usByYear.get(latest.period)!;
    const vsUs = (latest.value / usPli) * 100;
    quotes.push(quote(COST_OF_LIVING_SOURCES.eurostat, collectedAt, {
      country: mapped.country,
      country_name: mapped.country_name,
      measure: `Purchasing power parity price level for actual individual consumption, ${latest.period}: Eurostat price level index published as EU27_2020 = 100 and rebased to the United States = 100. One US dollar is worth ${usdPurchasingPower(vsUs).toFixed(2)} US dollars of purchasing power here compared with the United States. This is a national comparison, not a precise personal budget.`,
      period: latest.period,
      price_level_index: vsUs,
      published_price_level_index: latest.value,
      published_base: 'EU27_2020 = 100',
      published_at: published,
      source_url: `https://ec.europa.eu/eurostat/databrowser/view/prc_ppp_ind_1/default/table?lang=en&geo=${geo}`
    }));
  }
  if (!quotes.some((item) => item.country === 'US' && Math.abs(item.price_level_index - 100) < 1e-9)) {
    throw new Error('Eurostat PPP payload could not rebase the United States to 100');
  }
  if (quotes.length < 20) throw new Error('Eurostat PPP payload contained too few current price levels');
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

async function collectOne(source: string, run: () => Promise<CostOfLivingQuote[]>): Promise<CostOfLivingCollectorResult> {
  try {
    return { source, status: 'success', quotes: await run(), errors: [] };
  } catch (error) {
    return { source, status: 'failed', quotes: [], errors: [error instanceof Error ? error.message : String(error)] };
  }
}

async function fetchWorldBankPages(baseUrl: string): Promise<string[]> {
  const first = await fetchText(baseUrl);
  const meta = JSON.parse(first) as [{ pages?: number }];
  const pages = [first];
  const totalPages = Number(meta[0]?.pages ?? 1);
  for (let page = 2; page <= totalPages; page++) {
    pages.push(await fetchText(`${baseUrl}&page=${page}`));
  }
  return pages;
}

async function collectWorldBank(collectedAt: string): Promise<CostOfLivingQuote[]> {
  const years = worldBankYears(new Date(collectedAt));
  const countries = await fetchText(COST_OF_LIVING_FETCH_URLS.worldBankCountries);
  const household = await fetchWorldBankPages(`${COST_OF_LIVING_FETCH_URLS.worldBankHouseholdPli}${years}`);
  const gdp = await fetchWorldBankPages(`${COST_OF_LIVING_FETCH_URLS.worldBankGdpPli}${years}`);
  return parseWorldBankPriceLevels(household, gdp, countries, collectedAt);
}

export async function collectCostOfLiving(collectedAt = new Date().toISOString()): Promise<{ snapshot: RatesSnapshot; results: CostOfLivingCollectorResult[] }> {
  const startPeriod = oecdStartPeriod(new Date(collectedAt));
  const results = await Promise.all([
    collectOne('eurostat', async () => parseEurostatPriceLevels(await fetchText(COST_OF_LIVING_FETCH_URLS.eurostat), collectedAt)),
    collectOne('oecd', async () => parseOecdPriceLevels(await fetchText(`${COST_OF_LIVING_FETCH_URLS.oecd}${startPeriod}&dimensionAtObservation=AllDimensions&format=csvfilewithlabels`), collectedAt)),
    collectOne('world-bank', async () => collectWorldBank(collectedAt))
  ]);
  const quotes = results.flatMap((result) => result.quotes)
    .sort((a, b) => a.country.localeCompare(b.country) || a.source.localeCompare(b.source) || a.measure.localeCompare(b.measure));
  return { snapshot: { generated_at: collectedAt, quotes }, results };
}

export async function writeCostOfLivingSnapshot(path = defaultCostOfLivingSnapshotPath()): Promise<RatesSnapshot> {
  const { snapshot, results } = await collectCostOfLiving();
  const failed = results.filter((result) => result.status === 'failed');
  if (!snapshot.quotes.length || failed.length) throw new Error(`Cost-of-living collection incomplete: ${failed.map((result) => `${result.source}: ${result.errors.join(', ')}`).join('; ') || 'no quotes'}`);
  writeFileSync(path, `${JSON.stringify(snapshot, null, 2)}\n`);
  return snapshot;
}

export const costOfLivingCollectorInternals = { parseEurostatPriceLevels, parseOecdPriceLevels, parseWorldBankPriceLevels, parseWorldBankCountries, usdPurchasingPower };
