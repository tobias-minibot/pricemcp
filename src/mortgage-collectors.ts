import { inflateRawSync } from 'node:zlib';
import { defaultMortgageSnapshotPath } from './mortgage-snapshot.js';
import { writeValidatedRatesSnapshot } from './rates-refresh.js';
import type { MortgageFigureKind, MortgageRateQuote, MortgageRateType, RatesSnapshot } from './rates.js';

const UA = 'PriceMCP/0.1 (+local prototype; respectful low-rate collector)';
const STALE_AFTER_DAYS = 150;

export const MORTGAGE_SOURCES = {
  ecb: {
    source: 'ecb',
    source_name: 'European Central Bank',
    source_url: 'https://data.ecb.europa.eu/data/datasets/MIR',
    attribution: 'Source: European Central Bank.',
    terms: 'ECB MFI interest-rate statistics on new loans to households for house purchase. Reuse requires citing the ECB and stating any modification. https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html'
  },
  'freddie-mac': {
    source: 'freddie-mac',
    source_name: 'Freddie Mac',
    source_url: 'https://www.freddiemac.com/pmms',
    attribution: 'Source: Freddie Mac Primary Mortgage Market Survey.',
    terms: 'Freddie Mac Primary Mortgage Market Survey data may be published as automatically updated data with attribution. Do not alter the published figures. PMMS is a registered trademark of Freddie Mac. https://www.freddiemac.com/terms/linking'
  },
  'bank-of-england': {
    source: 'bank-of-england',
    source_name: 'Bank of England',
    source_url: 'https://www.bankofengland.co.uk/boeapps/database/',
    attribution: 'Source: Bank of England, contains public sector information licensed under the Open Government Licence v3.0.',
    terms: 'Bank of England Database mortgage series are reused under the UK Open Government Licence v3.0 with attribution. These are quoted or effective mortgage rates, not Bank Rate. https://www.bankofengland.co.uk/legal'
  },
  'bank-of-canada': {
    source: 'bank-of-canada',
    source_name: 'Bank of Canada',
    source_url: 'https://www.bankofcanada.ca/rates/banking-and-financial-statistics/posted-interest-rates-offered-by-chartered-banks/',
    attribution: 'Source: Bank of Canada.',
    terms: 'Bank of Canada posted conventional mortgage rates from the major chartered banks. Attribute the Bank of Canada and indicate changes. https://www.bankofcanada.ca/terms/'
  },
  rba: {
    source: 'rba',
    source_name: 'Reserve Bank of Australia',
    source_url: 'https://www.rba.gov.au/statistics/tables/csv/f6-data.csv',
    attribution: 'Source: Reserve Bank of Australia and Australian Prudential Regulation Authority.',
    terms: 'RBA table F6 housing lending rates, compiled with APRA. Reuse with attribution and without implying endorsement. APRA material is CC BY 4.0. https://www.rba.gov.au/copyright/ https://www.apra.gov.au/copyright'
  },
  'statistics-norway': {
    source: 'statistics-norway',
    source_name: 'Statistics Norway',
    source_url: 'https://www.ssb.no/en/statbank/table/10748',
    attribution: 'Source: Statistics Norway.',
    terms: 'Statistics Norway StatBank table 10748, licensed under CC BY 4.0. Credit Statistics Norway and indicate processing. https://www.ssb.no/en/diverse/lisens'
  },
  'banco-central-brasil': {
    source: 'banco-central-brasil',
    source_name: 'Banco Central do Brasil',
    source_url: 'https://dadosabertos.bcb.gov.br/dataset/20774-taxa-media-de-juros-das-operacoes-de-credito-com-recursos-direcionados---pessoas-fisicas---fi',
    attribution: 'Source: Banco Central do Brasil.',
    terms: 'Banco Central do Brasil SGS housing-finance interest rates are published on the BCB open-data portal under the Open Data Commons Open Database License (ODbL) v1.0. Attribute Banco Central do Brasil and indicate any modification. https://opendatacommons.org/licenses/odbl/1-0/'
  },
  'banco-de-mexico': {
    source: 'banco-de-mexico',
    source_name: 'Banco de México',
    source_url: 'https://www.banxico.org.mx/SieInternet/consultarDirectorioInternetAction.do?accion=consultarCuadro&idCuadro=CF303&locale=en',
    attribution: 'Source: Banco de México.',
    terms: 'Banco de México authorizes reproduction of information published on its site if the source and the Banco de México internet address are cited. https://www.banxico.org.mx/footer-es/salvedad-politicas-uso-banco-.html'
  },
  bcrp: {
    source: 'bcrp',
    source_name: 'Banco Central de Reserva del Perú',
    source_url: 'https://estadisticas.bcrp.gob.pe/estadisticas/series/mensuales/resultados/PN07848NM/html',
    attribution: 'Source: Banco Central de Reserva del Perú.',
    terms: 'BCRPData series may be reproduced in whole or in part without express authorization if the source is cited. https://estadisticas.bcrp.gob.pe/estadisticas/series/ayuda/condiciones-de-uso'
  },
  'bank-of-korea': {
    source: 'bank-of-korea',
    source_name: 'Bank of Korea',
    source_url: 'https://ecos.bok.or.kr/',
    attribution: 'Source: Bank of Korea, ECOS.',
    terms: 'Bank of Korea ECOS statistics compiled by the Bank of Korea may be used, processed, and redistributed free of charge, including for commercial use, if the source is cited. Do not alter or distort the published figures. https://ecos.bok.or.kr/'
  },
  'south-african-reserve-bank': {
    source: 'south-african-reserve-bank',
    source_name: 'South African Reserve Bank',
    source_url: 'https://www.resbank.co.za/en/home/publications/quarterly-bulletin1/download-information-from-xlsx-data-files',
    attribution: 'Source: South African Reserve Bank, Quarterly Bulletin.',
    terms: 'South African Reserve Bank Quarterly Bulletin statistics may be reproduced if the Quarterly Bulletin of the South African Reserve Bank is fully acknowledged as the source. These are weighted-average mortgage rates, not the SARB policy rate or the prime lending rate. https://www.resbank.co.za/'
  }
} as const;

export const MORTGAGE_FETCH_URLS = {
  ecbTotal: 'https://data-api.ecb.europa.eu/service/data/MIR/M..B.A2C.A.R.A.2250..N?lastNObservations=3&format=csvdata&detail=dataonly',
  ecbFixation: 'https://data-api.ecb.europa.eu/service/data/MIR/M..B.A2C.F+I+O+P.R.A.2250..N?lastNObservations=3&format=csvdata&detail=dataonly',
  freddie: 'https://www.freddiemac.com/pmms/docs/PMMS_history.csv',
  boe: 'https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=01/Jan/2025&Dateto=now&SeriesCodes=CFMZ6JM,CFMZ6JV,CFMZ6JO,CFMZ6K6,CFMZ6KA,CFMZ6K8,IUMBV34,IUMBV42,IUMB482,IUMZICQ,IUMTLMV&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N',
  boc: 'https://www.bankofcanada.ca/valet/observations/V80691333,V80691334,V80691335/json?recent=8',
  rba: MORTGAGE_SOURCES.rba.source_url,
  ssb: 'https://data.ssb.no/api/v0/en/table/10748',
  bcb20774: 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.20774/dados/ultimos/8?formato=json',
  bcb20772: 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.20772/dados/ultimos/8?formato=json',
  bcb20773: 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.20773/dados/ultimos/8?formato=json',
  banxico: MORTGAGE_SOURCES['banco-de-mexico'].source_url,
  bcrp: 'https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PN07848NM/json',
  bok: 'https://ecos.bok.or.kr/api/StatisticSearch/sample/json/en/1/10/121Y006/M',
  sarbIndex: MORTGAGE_SOURCES['south-african-reserve-bank'].source_url
} as const;

export const SSB_MORTGAGE_QUERY = {
  query: [
    { code: 'Utlanstype', selection: { filter: 'item', values: ['04'] } },
    { code: 'Sektor', selection: { filter: 'item', values: ['04b'] } },
    { code: 'Rentebinding', selection: { filter: 'item', values: ['99', '08', '12'] } },
    { code: 'ContentsCode', selection: { filter: 'item', values: ['RenterNyeBolig'] } },
    { code: 'Tid', selection: { filter: 'top', values: ['1'] } }
  ],
  response: { format: 'json-stat2' }
} as const;

type SourceMeta = (typeof MORTGAGE_SOURCES)[keyof typeof MORTGAGE_SOURCES];

export interface MortgageCollectorResult {
  source: string;
  status: 'success' | 'failed';
  quotes: MortgageRateQuote[];
  errors: string[];
}

export const COUNTRY_NAMES: Record<string, string> = {
  AT: 'Austria', BE: 'Belgium', BG: 'Bulgaria', CY: 'Cyprus', CZ: 'Czechia', DE: 'Germany', DK: 'Denmark',
  EE: 'Estonia', ES: 'Spain', FI: 'Finland', FR: 'France', GR: 'Greece', HR: 'Croatia', HU: 'Hungary',
  IE: 'Ireland', IT: 'Italy', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia', MT: 'Malta', NL: 'Netherlands',
  PL: 'Poland', PT: 'Portugal', RO: 'Romania', SE: 'Sweden', SI: 'Slovenia', SK: 'Slovakia', EA: 'Euro area',
  US: 'United States', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia', NO: 'Norway',
  BR: 'Brazil', MX: 'Mexico', PE: 'Peru', KR: 'South Korea', ZA: 'South Africa'
};

export const PREFERRED_CURRENCY: Record<string, string[]> = {
  BG: ['EUR', 'BGN'], CZ: ['CZK'], DK: ['DKK'], HU: ['HUF'], PL: ['PLN'], RO: ['RON'], SE: ['SEK'], EA: ['EUR']
};

export const ECB_FIXATION: Record<string, { product: string; loan_type: string; rate_type: MortgageRateType; measure: string; term_months?: number }> = {
  A: {
    product: 'New housing loans, all fixation periods',
    loan_type: 'House purchase, new business',
    rate_type: 'mixed',
    measure: 'National average annualised agreed rate on new loans to households for house purchase, all initial rate-fixation periods. This is a bank lending rate, not a central-bank policy rate.'
  },
  F: {
    product: 'New housing loans, floating or fixation up to 1 year',
    loan_type: 'House purchase, new business',
    rate_type: 'variable',
    measure: 'National average annualised agreed rate on new housing loans with a floating rate or initial fixation of up to one year. This is a bank lending rate, not a central-bank policy rate.',
    term_months: 12
  },
  I: {
    product: 'New housing loans, fixation over 1 and up to 5 years',
    loan_type: 'House purchase, new business',
    rate_type: 'fixed',
    measure: 'National average annualised agreed rate on new housing loans with initial fixation over one and up to five years. This is a bank lending rate, not a central-bank policy rate.',
    term_months: 60
  },
  O: {
    product: 'New housing loans, fixation over 5 and up to 10 years',
    loan_type: 'House purchase, new business',
    rate_type: 'fixed',
    measure: 'National average annualised agreed rate on new housing loans with initial fixation over five and up to ten years. This is a bank lending rate, not a central-bank policy rate.',
    term_months: 120
  },
  P: {
    product: 'New housing loans, fixation over 10 years',
    loan_type: 'House purchase, new business',
    rate_type: 'fixed',
    measure: 'National average annualised agreed rate on new housing loans with initial fixation over ten years. This is a bank lending rate, not a central-bank policy rate.'
  }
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

function rbaDate(value: string): string {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) throw new Error(`Unparseable RBA date: ${value}`);
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function ssbMonth(value: string): string {
  const match = value.trim().match(/^(\d{4})M(\d{2})$/);
  if (!match) throw new Error(`Unparseable SSB month: ${value}`);
  return monthEnd(`${match[1]}-${match[2]}`);
}

function countryName(code: string): string {
  const name = COUNTRY_NAMES[code];
  if (!name) throw new Error(`Unknown country ${code}`);
  return name;
}

function preferredCurrencies(area: string): string[] {
  return PREFERRED_CURRENCY[area] ?? ['EUR'];
}

function quote(meta: SourceMeta, collectedAt: string, fields: {
  country: string;
  product: string;
  loan_type: string;
  rate: number;
  rate_type: MortgageRateType;
  measure: string;
  figure_kind: MortgageFigureKind;
  observed_on: string;
  term_months?: number;
  source_url?: string;
}): MortgageRateQuote {
  if (!Number.isFinite(fields.rate) || fields.rate <= 0 || fields.rate > 40) throw new Error(`Invalid mortgage rate for ${fields.country} ${fields.product}`);
  if (daysBetween(collectedDay(collectedAt), fields.observed_on) > STALE_AFTER_DAYS) throw new Error(`Stale mortgage observation ${fields.observed_on} for ${fields.country}`);
  return {
    kind: 'mortgage_rate',
    source: meta.source,
    source_name: meta.source_name,
    source_url: fields.source_url ?? meta.source_url,
    attribution: meta.attribution,
    terms: meta.terms,
    collected_at: collectedAt,
    observed_at: `${fields.observed_on}T00:00:00.000Z`,
    geography: fields.country,
    country: fields.country,
    country_name: countryName(fields.country),
    product: fields.product,
    loan_type: fields.loan_type,
    rate: fields.rate,
    rate_unit: 'percent',
    rate_type: fields.rate_type,
    measure: fields.measure,
    figure_kind: fields.figure_kind,
    ...(fields.term_months ? { term_months: fields.term_months } : {})
  };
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

export function parseEcbMir(totalCsv: string, fixationCsv: string, collectedAt: string): MortgageRateQuote[] {
  const rows = [...parseCsvRecords(totalCsv), ...parseCsvRecords(fixationCsv)];
  if (!rows.length) throw new Error('ECB MIR payload contained no observations');
  const latest = new Map<string, { area: string; currency: string; maturity: string; period: string; rate: number }>();
  for (const row of rows) {
    const area = row.REF_AREA === 'U2' ? 'EA' : row.REF_AREA;
    const maturity = row.MATURITY_NOT_IRATE;
    const currency = row.CURRENCY_TRANS;
    const period = row.TIME_PERIOD;
    const rate = Number(row.OBS_VALUE);
    if (!area || !maturity || !currency || !period || !ECB_FIXATION[maturity] || !Number.isFinite(rate) || rate <= 0) continue;
    if (!COUNTRY_NAMES[area]) continue;
    const key = `${area}|${currency}|${maturity}`;
    const previous = latest.get(key);
    if (!previous || period > previous.period) latest.set(key, { area, currency, maturity, period, rate });
  }
  const chosen = new Map<string, { area: string; currency: string; maturity: string; period: string; rate: number }>();
  for (const item of latest.values()) {
    const observed = monthEnd(item.period);
    if (daysBetween(collectedDay(collectedAt), observed) > STALE_AFTER_DAYS) continue;
    const key = `${item.area}|${item.maturity}`;
    const current = chosen.get(key);
    const rank = preferredCurrencies(item.area).indexOf(item.currency);
    if (rank < 0) continue;
    if (!current) { chosen.set(key, item); continue; }
    const currentRank = preferredCurrencies(item.area).indexOf(current.currency);
    if (rank < currentRank || (rank === currentRank && item.period > current.period)) chosen.set(key, item);
  }
  const quotes = [...chosen.values()].map((item) => {
    const spec = ECB_FIXATION[item.maturity]!;
    return quote(MORTGAGE_SOURCES.ecb, collectedAt, {
      country: item.area,
      product: spec.product,
      loan_type: spec.loan_type,
      rate: item.rate,
      rate_type: spec.rate_type,
      measure: spec.measure,
      figure_kind: 'national_average',
      observed_on: monthEnd(item.period),
      term_months: spec.term_months,
      source_url: `https://data.ecb.europa.eu/data/datasets/MIR/MIR.M.${item.area === 'EA' ? 'U2' : item.area}.B.A2C.${item.maturity}.R.A.2250.${item.currency}.N`
    });
  });
  if (!quotes.length) throw new Error('ECB MIR payload contained no current housing-loan rates');
  return quotes;
}

export function parseFreddieMac(csv: string, collectedAt: string): MortgageRateQuote[] {
  const rows = parseCsvRecords(csv).filter((row) => row.date);
  const latest = [...rows].reverse().find((row) => Number(row.pmms30) > 0 || Number(row.pmms15) > 0);
  if (!latest?.date) throw new Error('Freddie Mac PMMS payload contained no current rates');
  const observed = usDate(latest.date);
  const quotes: MortgageRateQuote[] = [];
  if (Number(latest.pmms30) > 0) {
    quotes.push(quote(MORTGAGE_SOURCES['freddie-mac'], collectedAt, {
      country: 'US',
      product: '30-year fixed-rate mortgage',
      loan_type: 'Prime conventional conforming home purchase, 80% loan-to-value',
      rate: Number(latest.pmms30),
      rate_type: 'fixed',
      measure: 'Freddie Mac Primary Mortgage Market Survey national average of lender rates on 30-year fixed-rate mortgages. This is a weekly lender survey, not a single lender offer and not the federal funds rate.',
      figure_kind: 'lender_survey',
      observed_on: observed,
      term_months: 360
    }));
  }
  if (Number(latest.pmms15) > 0) {
    quotes.push(quote(MORTGAGE_SOURCES['freddie-mac'], collectedAt, {
      country: 'US',
      product: '15-year fixed-rate mortgage',
      loan_type: 'Prime conventional conforming home purchase, 80% loan-to-value',
      rate: Number(latest.pmms15),
      rate_type: 'fixed',
      measure: 'Freddie Mac Primary Mortgage Market Survey national average of lender rates on 15-year fixed-rate mortgages. This is a weekly lender survey, not a single lender offer and not the federal funds rate.',
      figure_kind: 'lender_survey',
      observed_on: observed,
      term_months: 180
    }));
  }
  if (Number(latest.pmms51) > 0) {
    quotes.push(quote(MORTGAGE_SOURCES['freddie-mac'], collectedAt, {
      country: 'US',
      product: '5/1 adjustable-rate mortgage',
      loan_type: 'Prime conventional conforming home purchase, 80% loan-to-value',
      rate: Number(latest.pmms51),
      rate_type: 'variable',
      measure: 'Freddie Mac Primary Mortgage Market Survey national average initial rate on 5/1 hybrid adjustable-rate mortgages. This is a weekly lender survey, not a single lender offer and not the federal funds rate.',
      figure_kind: 'lender_survey',
      observed_on: observed,
      term_months: 60
    }));
  }
  if (!quotes.length) throw new Error('Freddie Mac PMMS payload contained no current mortgage products');
  return quotes;
}

export const BOE_SERIES: Record<string, { product: string; loan_type: string; rate_type: MortgageRateType; measure: string; figure_kind: MortgageFigureKind; term_months?: number }> = {
  CFMZ6JM: {
    product: 'New mortgages, all types',
    loan_type: 'Loans secured on dwellings, new advances to individuals',
    rate_type: 'mixed',
    measure: 'Effective average interest rate on new UK mortgages. This is the rate charged on newly agreed loans, not Bank Rate.',
    figure_kind: 'effective_average'
  },
  CFMZ6JV: {
    product: 'New fixed-rate mortgages',
    loan_type: 'Loans secured on dwellings, new fixed-rate advances to individuals',
    rate_type: 'fixed',
    measure: 'Effective average interest rate on new UK fixed-rate mortgages. This is the rate charged on newly agreed loans, not Bank Rate.',
    figure_kind: 'effective_average'
  },
  CFMZ6JO: {
    product: 'New floating-rate mortgages',
    loan_type: 'Loans secured on dwellings, new floating-rate advances to individuals',
    rate_type: 'variable',
    measure: 'Effective average interest rate on new UK floating-rate mortgages. This is the rate charged on newly agreed loans, not Bank Rate.',
    figure_kind: 'effective_average'
  },
  CFMZ6K6: {
    product: 'Outstanding mortgages, all types',
    loan_type: 'Stock of loans secured on dwellings to individuals',
    rate_type: 'mixed',
    measure: 'Effective average interest rate on the outstanding stock of UK mortgages. This is not Bank Rate.',
    figure_kind: 'effective_average'
  },
  CFMZ6KA: {
    product: 'Outstanding fixed-rate mortgages',
    loan_type: 'Stock of fixed-rate loans secured on dwellings to individuals',
    rate_type: 'fixed',
    measure: 'Effective average interest rate on outstanding UK fixed-rate mortgages. This is not Bank Rate.',
    figure_kind: 'effective_average'
  },
  CFMZ6K8: {
    product: 'Outstanding floating-rate mortgages',
    loan_type: 'Stock of floating-rate loans secured on dwellings to individuals',
    rate_type: 'variable',
    measure: 'Effective average interest rate on outstanding UK floating-rate mortgages. This is not Bank Rate.',
    figure_kind: 'effective_average'
  },
  IUMBV34: {
    product: '2-year fixed mortgage, 75% LTV',
    loan_type: 'Quoted household mortgage, 2-year fix, 75% loan-to-value',
    rate_type: 'fixed',
    measure: 'Average quoted UK rate for a 2-year fixed mortgage at 75% loan-to-value. This is an advertised-rate average, not Bank Rate.',
    figure_kind: 'quoted_average',
    term_months: 24
  },
  IUMBV42: {
    product: '5-year fixed mortgage, 75% LTV',
    loan_type: 'Quoted household mortgage, 5-year fix, 75% loan-to-value',
    rate_type: 'fixed',
    measure: 'Average quoted UK rate for a 5-year fixed mortgage at 75% loan-to-value. This is an advertised-rate average, not Bank Rate.',
    figure_kind: 'quoted_average',
    term_months: 60
  },
  IUMB482: {
    product: '2-year fixed mortgage, 90% LTV',
    loan_type: 'Quoted household mortgage, 2-year fix, 90% loan-to-value',
    rate_type: 'fixed',
    measure: 'Average quoted UK rate for a 2-year fixed mortgage at 90% loan-to-value. This is an advertised-rate average, not Bank Rate.',
    figure_kind: 'quoted_average',
    term_months: 24
  },
  IUMZICQ: {
    product: '2-year fixed mortgage, 60% LTV',
    loan_type: 'Quoted household mortgage, 2-year fix, 60% loan-to-value',
    rate_type: 'fixed',
    measure: 'Average quoted UK rate for a 2-year fixed mortgage at 60% loan-to-value. This is an advertised-rate average, not Bank Rate.',
    figure_kind: 'quoted_average',
    term_months: 24
  },
  IUMTLMV: {
    product: 'Revert-to rate mortgage',
    loan_type: 'Quoted household mortgage, revert-to rate',
    rate_type: 'variable',
    measure: 'Average quoted UK revert-to rate, the variable rate borrowers typically move to after a deal ends. This is an advertised-rate average, not Bank Rate.',
    figure_kind: 'quoted_average'
  }
};

export function parseBankOfEngland(csv: string, collectedAt: string): MortgageRateQuote[] {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length);
  const headerLine = lines.find((line) => line.startsWith('DATE,'));
  if (!headerLine) throw new Error('Bank of England CSV missing DATE header');
  const header = parseCsvLine(headerLine);
  const dataRows = lines.filter((line) => /^\d{1,2} [A-Za-z]{3} \d{4},/.test(line)).map(parseCsvLine);
  if (!dataRows.length) throw new Error('Bank of England CSV contained no observations');
  const quotes: MortgageRateQuote[] = [];
  for (let i = 1; i < header.length; i++) {
    const series = header[i]!;
    const spec = BOE_SERIES[series];
    if (!spec) continue;
    const latest = [...dataRows].reverse().find((row) => row[i] && row[i] !== '..' && Number(row[i]) > 0);
    if (!latest) continue;
    quotes.push(quote(MORTGAGE_SOURCES['bank-of-england'], collectedAt, {
      country: 'GB',
      product: spec.product,
      loan_type: spec.loan_type,
      rate: Number(latest[i]),
      rate_type: spec.rate_type,
      measure: spec.measure,
      figure_kind: spec.figure_kind,
      observed_on: boeDate(latest[0]!),
      term_months: spec.term_months,
      source_url: `https://www.bankofengland.co.uk/boeapps/database/fromshowcolumns.asp?Travel=NIxAZxSUx&FromSeries=1&ToSeries=50&DAT=RNG&FNY=Y&CSVF=TN&html.x=66&SeriesCodes=${series}&UsingCodes=Y&VPD=Y&VFD=N`
    }));
  }
  if (!quotes.length) throw new Error('Bank of England CSV contained no current mortgage rates');
  return quotes;
}

export const BOC_SERIES: Record<string, { product: string; term_months: number }> = {
  V80691333: { product: 'Posted 1-year conventional mortgage', term_months: 12 },
  V80691334: { product: 'Posted 3-year conventional mortgage', term_months: 36 },
  V80691335: { product: 'Posted 5-year conventional mortgage', term_months: 60 }
};

export function parseBankOfCanada(payload: string, collectedAt: string): MortgageRateQuote[] {
  const data = JSON.parse(payload) as { observations?: Array<Record<string, { v?: string } | string>> };
  if (!Array.isArray(data.observations) || !data.observations.length) throw new Error('Bank of Canada payload contained no observations');
  const latest = [...data.observations].sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1);
  if (!latest || typeof latest.d !== 'string') throw new Error('Bank of Canada latest observation missing');
  const quotes: MortgageRateQuote[] = [];
  for (const [series, spec] of Object.entries(BOC_SERIES)) {
    const value = latest[series];
    if (typeof value !== 'object' || !value?.v) continue;
    quotes.push(quote(MORTGAGE_SOURCES['bank-of-canada'], collectedAt, {
      country: 'CA',
      product: spec.product,
      loan_type: 'Conventional mortgage posted by the major chartered banks',
      rate: Number(value.v),
      rate_type: 'fixed',
      measure: `Posted ${spec.term_months / 12}-year conventional mortgage rate typical of the major Canadian chartered banks. This is a posted offer rate, not the discounted contract rate many borrowers receive, and not the Bank of Canada policy rate.`,
      figure_kind: 'posted_rate',
      observed_on: latest.d,
      term_months: spec.term_months,
      source_url: `https://www.bankofcanada.ca/valet/observations/${series}/json`
    }));
  }
  if (!quotes.length) throw new Error('Bank of Canada payload contained no current mortgage series');
  return quotes;
}

export const RBA_SERIES: Record<string, { product: string; loan_type: string; rate_type: MortgageRateType; measure: string; term_months?: number }> = {
  FLRHOFTA: {
    product: 'New owner-occupier housing loans, all types',
    loan_type: 'Owner-occupier housing credit, new loans funded in the month, all institutions',
    rate_type: 'mixed',
    measure: 'Weighted average interest rate on new Australian owner-occupier housing loans. This is a lender average, not the RBA cash rate.'
  },
  FLRHOFVA: {
    product: 'New owner-occupier variable-rate housing loans',
    loan_type: 'Owner-occupier housing credit, new variable-rate loans, all institutions',
    rate_type: 'variable',
    measure: 'Weighted average interest rate on new Australian owner-occupier variable-rate housing loans. This is a lender average, not the RBA cash rate.'
  },
  FLRHOFFA: {
    product: 'New owner-occupier fixed-rate housing loans, residual term up to 3 years',
    loan_type: 'Owner-occupier housing credit, new fixed-rate loans with residual term of 3 years or less',
    rate_type: 'fixed',
    measure: 'Weighted average interest rate on new Australian owner-occupier fixed-rate housing loans with a residual term of 3 years or less. This is a lender average, not the RBA cash rate.',
    term_months: 36
  },
  FLRHOFFB: {
    product: 'New owner-occupier fixed-rate housing loans, residual term over 3 years',
    loan_type: 'Owner-occupier housing credit, new fixed-rate loans with residual term over 3 years',
    rate_type: 'fixed',
    measure: 'Weighted average interest rate on new Australian owner-occupier fixed-rate housing loans with a residual term over 3 years. This is a lender average, not the RBA cash rate.'
  },
  FLRHOOTA: {
    product: 'Outstanding owner-occupier housing loans, all types',
    loan_type: 'Owner-occupier housing credit, outstanding loans, all institutions',
    rate_type: 'mixed',
    measure: 'Weighted average interest rate on outstanding Australian owner-occupier housing loans. This is a lender average, not the RBA cash rate.'
  },
  FLRHIFTA: {
    product: 'New investment housing loans, all types',
    loan_type: 'Investment housing credit, new loans funded in the month, all institutions',
    rate_type: 'mixed',
    measure: 'Weighted average interest rate on new Australian investment housing loans. This is a lender average, not the RBA cash rate.'
  }
};

export function parseRba(csv: string, collectedAt: string): MortgageRateQuote[] {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length);
  const seriesRow = lines.find((line) => line.startsWith('Series ID,'));
  if (!seriesRow) throw new Error('RBA F6 CSV missing Series ID row');
  const series = parseCsvLine(seriesRow);
  const dataRows = lines.filter((line) => /^\d{2}\/\d{2}\/\d{4},/.test(line)).map(parseCsvLine);
  const latest = dataRows.at(-1);
  if (!latest) throw new Error('RBA F6 CSV contained no observations');
  const observed = rbaDate(latest[0]!);
  const quotes: MortgageRateQuote[] = [];
  for (let i = 1; i < series.length; i++) {
    const spec = RBA_SERIES[series[i]!];
    if (!spec) continue;
    const rate = Number(latest[i]);
    if (!latest[i] || !Number.isFinite(rate) || rate <= 0) continue;
    quotes.push(quote(MORTGAGE_SOURCES.rba, collectedAt, {
      country: 'AU',
      product: spec.product,
      loan_type: spec.loan_type,
      rate,
      rate_type: spec.rate_type,
      measure: spec.measure,
      figure_kind: 'national_average',
      observed_on: observed,
      term_months: spec.term_months
    }));
  }
  if (!quotes.length) throw new Error('RBA F6 CSV contained no reusable housing-loan rates');
  return quotes;
}

export const SSB_PRODUCTS: Record<string, { product: string; rate_type: MortgageRateType; measure: string; term_months?: number }> = {
  '99': {
    product: 'New loans secured on dwellings, all fixation periods',
    rate_type: 'mixed',
    measure: 'Statistics Norway average interest rate on new loans to households secured on dwellings, all fixed-interest periods. This is a national average, not the Norges Bank policy rate.'
  },
  '08': {
    product: 'New loans secured on dwellings, floating up to 3 months',
    rate_type: 'variable',
    measure: 'Statistics Norway average interest rate on new household loans secured on dwellings with floating interest or fixation up to 3 months. This is a national average, not the Norges Bank policy rate.',
    term_months: 3
  },
  '12': {
    product: 'New loans secured on dwellings, fixed more than 3 months',
    rate_type: 'fixed',
    measure: 'Statistics Norway average interest rate on new household loans secured on dwellings with interest fixed for more than 3 months. This is a national average, not the Norges Bank policy rate.'
  }
};

export function parseStatisticsNorway(payload: string, collectedAt: string): MortgageRateQuote[] {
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
  const latestPeriod = Object.entries(timeIndex).sort((a, b) => a[1] - b[1]).at(-1)?.[0];
  if (!latestPeriod) throw new Error('Statistics Norway payload contained no month');
  const observed = ssbMonth(latestPeriod);
  const quotes: MortgageRateQuote[] = [];
  for (const [code, spec] of Object.entries(SSB_PRODUCTS)) {
    const binding = bindingIndex[code];
    if (binding === undefined) continue;
    const coords: Record<string, number> = { Utlanstype: 0, Sektor: 0, Rentebinding: binding, ContentsCode: 0, Tid: timeIndex[latestPeriod] ?? 0 };
    let offset = 0;
    for (let i = 0; i < data.id.length; i++) offset = offset * (data.size[i] ?? 1) + (coords[data.id[i]!] ?? 0);
    const rate = data.value[offset];
    if (rate === null || rate === undefined || !Number.isFinite(rate) || rate <= 0) continue;
    quotes.push(quote(MORTGAGE_SOURCES['statistics-norway'], collectedAt, {
      country: 'NO',
      product: spec.product,
      loan_type: 'New loans to households secured on dwellings',
      rate,
      rate_type: spec.rate_type,
      measure: spec.measure,
      figure_kind: 'national_average',
      observed_on: observed,
      term_months: spec.term_months
    }));
  }
  if (!quotes.length) throw new Error('Statistics Norway payload contained no current mortgage rates');
  return quotes;
}

export const BCB_SERIES: Record<string, { product: string; loan_type: string; measure: string }> = {
  '20774': {
    product: 'New household real-estate financing, all directed credit',
    loan_type: 'Household real-estate financing, new operations, directed credit',
    measure: 'Banco Central do Brasil average annual interest rate on new household real-estate financing with directed credit, weighted by the value of new loans. This is a bank housing-loan rate, not the Selic policy rate.'
  },
  '20772': {
    product: 'New household real-estate financing, market rates',
    loan_type: 'Household real-estate financing, new operations, market rates',
    measure: 'Banco Central do Brasil average annual interest rate on new household real-estate financing at market rates, weighted by the value of new loans. This is a bank housing-loan rate, not the Selic policy rate.'
  },
  '20773': {
    product: 'New household real-estate financing, regulated rates',
    loan_type: 'Household real-estate financing, new operations, regulated rates',
    measure: 'Banco Central do Brasil average annual interest rate on new household real-estate financing at regulated rates, weighted by the value of new loans. This is a bank housing-loan rate, not the Selic policy rate.'
  }
};

export const BOK_SERIES: Record<string, { product: string; rate_type: MortgageRateType; measure: string }> = {
  BECBLA0302: {
    product: 'New household housing loans, all types',
    rate_type: 'mixed',
    measure: 'Bank of Korea weighted average interest rate on new household housing loans from deposit banks, based on newly extended amounts. This is a bank lending rate, not the Bank of Korea base rate.'
  },
  BECBLA030201: {
    product: 'New household housing loans, fixed rate',
    rate_type: 'fixed',
    measure: 'Bank of Korea weighted average interest rate on new fixed-rate household housing loans from deposit banks, based on newly extended amounts. This is a bank lending rate, not the Bank of Korea base rate.'
  },
  BECBLA030202: {
    product: 'New household housing loans, variable rate',
    rate_type: 'variable',
    measure: 'Bank of Korea weighted average interest rate on new variable-rate household housing loans from deposit banks, based on newly extended amounts. This is a bank lending rate, not the Bank of Korea base rate.'
  }
};

export const SARB_SERIES: Record<string, { product: string; rate_type: MortgageRateType; measure: string }> = {
  KBP1637M: {
    product: 'Household mortgage advances, flexible rate',
    rate_type: 'variable',
    measure: 'South African Reserve Bank weighted average interest rate on outstanding household mortgage advances at a flexible rate. This is a bank mortgage rate, not the SARB policy rate and not the prime lending rate.'
  },
  KBP1638M: {
    product: 'Household mortgage advances, fixed rate',
    rate_type: 'fixed',
    measure: 'South African Reserve Bank weighted average interest rate on outstanding household mortgage advances at a fixed rate. This is a bank mortgage rate, not the SARB policy rate and not the prime lending rate.'
  }
};

function bcbDate(value: string): string {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) throw new Error(`Unparseable Banco Central do Brasil date: ${value}`);
  return monthEnd(`${match[3]}-${match[2]}`);
}

function banxicoMonth(value: string): string {
  const months: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
  const match = value.trim().match(/^([A-Za-z]{3}) (\d{4})$/);
  if (!match || !months[match[1]!]) throw new Error(`Unparseable Banco de México month: ${value}`);
  return monthEnd(`${match[2]}-${months[match[1]!]}`);
}

function bcrpMonth(value: string): string {
  const months: Record<string, string> = {
    Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
    Ene: '01', Abr: '04', Ago: '08', Dic: '12'
  };
  const match = value.trim().match(/^([A-Za-z]{3})\.?(\d{4})$/);
  if (!match || !months[match[1]!]) throw new Error(`Unparseable BCRP month: ${value}`);
  return monthEnd(`${match[2]}-${months[match[1]!]}`);
}

function bokMonth(value: string): string {
  const match = value.trim().match(/^(\d{4})(\d{2})$/);
  if (!match) throw new Error(`Unparseable Bank of Korea month: ${value}`);
  return monthEnd(`${match[1]}-${match[2]}`);
}

function sarbMonth(value: string): string {
  const match = value.trim().match(/^(\d{4})(\d{2})00$/);
  if (!match) throw new Error(`Unparseable South African Reserve Bank month: ${value}`);
  return monthEnd(`${match[1]}-${match[2]}`);
}

function latestByDate<T extends { observed_on: string }>(rows: T[]): T | undefined {
  return [...rows].sort((a, b) => a.observed_on.localeCompare(b.observed_on)).at(-1);
}

export function parseBancoCentralBrasil(payloads: Record<string, string>, collectedAt: string): MortgageRateQuote[] {
  const quotes: MortgageRateQuote[] = [];
  for (const [series, spec] of Object.entries(BCB_SERIES)) {
    const payload = payloads[series];
    if (!payload) continue;
    const rows = JSON.parse(payload) as Array<{ data?: string; valor?: string }>;
    if (!Array.isArray(rows) || !rows.length) throw new Error(`Banco Central do Brasil series ${series} contained no observations`);
    const parsed = rows.flatMap((row) => {
      const rate = Number(row.valor);
      if (!row.data || !Number.isFinite(rate) || rate <= 0) return [];
      return [{ observed_on: bcbDate(row.data), rate }];
    });
    const latest = latestByDate(parsed);
    if (!latest) continue;
    quotes.push(quote(MORTGAGE_SOURCES['banco-central-brasil'], collectedAt, {
      country: 'BR',
      product: spec.product,
      loan_type: spec.loan_type,
      rate: latest.rate,
      rate_type: 'mixed',
      measure: spec.measure,
      figure_kind: 'national_average',
      observed_on: latest.observed_on,
      source_url: `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados?formato=json`
    }));
  }
  if (!quotes.length) throw new Error('Banco Central do Brasil payload contained no current housing-finance rates');
  return quotes;
}

export function parseBancoDeMexico(html: string, collectedAt: string): MortgageRateQuote[] {
  const table = html.match(/id="tablaObservaciones_[^"]*SF43426"[\s\S]*?<\/table>/);
  if (!table) throw new Error('Banco de México payload missing the average nominal mortgage series');
  const months = [...table[0].matchAll(/<th[^>]*>\s*([A-Za-z]{3} \d{4})\s*<\/th>/g)].map((match) => match[1]!);
  const values = [...table[0].matchAll(/tdObservacion[^>]*>\s*([0-9]+(?:\.[0-9]+)?)\s*</g)].map((match) => Number(match[1]));
  if (!months.length || months.length !== values.length) throw new Error('Banco de México mortgage table was malformed');
  const latestIndex = months.length - 1;
  const rate = values[latestIndex]!;
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Banco de México payload contained no current mortgage rate');
  return [quote(MORTGAGE_SOURCES['banco-de-mexico'], collectedAt, {
    country: 'MX',
    product: 'Standard 15-year fixed-rate peso mortgage, average nominal rate',
    loan_type: 'Fixed-rate peso mortgage from banks, sofoles, and regulated sofomes, standard 15-year example',
    rate,
    rate_type: 'fixed',
    measure: 'Banco de México simple average nominal interest rate on a standard 15-year fixed-rate peso mortgage. This is a published mortgage-cost indicator for that standard loan, not a national average of every new mortgage and not the Banco de México policy rate.',
    figure_kind: 'quoted_average',
    observed_on: banxicoMonth(months[latestIndex]!),
    term_months: 180,
    source_url: 'https://www.banxico.org.mx/SieInternet/consultarDirectorioInternetAction.do?accion=consultarCuadro&idCuadro=CF303&locale=en'
  })];
}

export function parseBcrp(payload: string, collectedAt: string): MortgageRateQuote[] {
  const data = JSON.parse(payload) as { periods?: Array<{ name?: string; values?: string[] }> };
  if (!Array.isArray(data.periods) || !data.periods.length) throw new Error('BCRP payload contained no observations');
  const parsed = data.periods.flatMap((period) => {
    const rate = Number(period.values?.[0]);
    if (!period.name || !Number.isFinite(rate) || rate <= 0) return [];
    return [{ observed_on: bcrpMonth(period.name), rate }];
  });
  const latest = latestByDate(parsed);
  if (!latest) throw new Error('BCRP payload contained no current mortgage rates');
  return [quote(MORTGAGE_SOURCES.bcrp, collectedAt, {
    country: 'PE',
    product: 'Bank mortgage loans in soles, average rate',
    loan_type: 'Average mortgage interest rate of banking companies, domestic currency, effective annual terms',
    rate: latest.rate,
    rate_type: 'mixed',
    measure: 'Banco Central de Reserva del Perú average mortgage interest rate of banking companies in soles, in effective annual terms. This is a bank mortgage rate, not the BCRP policy rate.',
    figure_kind: 'national_average',
    observed_on: latest.observed_on,
    source_url: 'https://estadisticas.bcrp.gob.pe/estadisticas/series/mensuales/resultados/PN07848NM/html'
  })];
}

export function parseBankOfKorea(payloads: Record<string, string>, collectedAt: string): MortgageRateQuote[] {
  const quotes: MortgageRateQuote[] = [];
  for (const [series, spec] of Object.entries(BOK_SERIES)) {
    const payload = payloads[series];
    if (!payload) continue;
    const data = JSON.parse(payload) as { StatisticSearch?: { row?: Array<{ TIME?: string; DATA_VALUE?: string; ITEM_CODE1?: string }> } };
    const rows = data.StatisticSearch?.row;
    if (!Array.isArray(rows) || !rows.length) throw new Error(`Bank of Korea series ${series} contained no observations`);
    const parsed = rows.flatMap((row) => {
      const rate = Number(row.DATA_VALUE);
      if (!row.TIME || (row.ITEM_CODE1 && row.ITEM_CODE1 !== series) || !Number.isFinite(rate) || rate <= 0) return [];
      return [{ observed_on: bokMonth(row.TIME), rate }];
    });
    const latest = latestByDate(parsed);
    if (!latest) continue;
    quotes.push(quote(MORTGAGE_SOURCES['bank-of-korea'], collectedAt, {
      country: 'KR',
      product: spec.product,
      loan_type: 'Household housing loans from deposit banks, newly extended amounts',
      rate: latest.rate,
      rate_type: spec.rate_type,
      measure: spec.measure,
      figure_kind: 'national_average',
      observed_on: latest.observed_on,
      source_url: `https://ecos.bok.or.kr/api/StatisticSearch/sample/json/en/1/10/121Y006/M/${series}`
    }));
  }
  if (!quotes.length) throw new Error('Bank of Korea payload contained no current housing-loan rates');
  return quotes;
}

function unzipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Zip archive missing central directory');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Zip central directory entry malformed');
    const method = buffer.readUInt16LE(offset + 10);
    const compSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = buffer.subarray(dataStart, dataStart + compSize);
    const raw = method === 0 ? Buffer.from(data) : method === 8 ? inflateRawSync(data) : null;
    if (!raw) throw new Error(`Unsupported zip compression ${method}`);
    entries.set(name, raw);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  if (!entries.size) throw new Error('Zip archive contained no files');
  return entries;
}

function xmlText(xml: string): string[] {
  return [...xml.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((match) => match[1] ?? '');
}

function columnIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? '';
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index;
}

function parseXlsxSheet(xlsx: Buffer, sheetName: string): string[][] {
  const files = unzipEntries(xlsx);
  const workbook = files.get('xl/workbook.xml')?.toString('utf8');
  const rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8');
  if (!workbook || !rels) throw new Error('Spreadsheet missing workbook metadata');
  const sheetTag = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((match) => match[0]).find((tag) => tag.includes(`name="${sheetName}"`));
  const relId = sheetTag?.match(/r:id="([^"]+)"/)?.[1];
  const target = relId ? rels.match(new RegExp(`Id="${relId}"[^>]*Target="([^"]+)"`))?.[1] ?? rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${relId}"`))?.[1] : undefined;
  if (!target) throw new Error(`Spreadsheet missing sheet ${sheetName}`);
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const sheet = files.get(sheetPath)?.toString('utf8') ?? files.get(`xl/${target}`)?.toString('utf8');
  if (!sheet) throw new Error(`Spreadsheet missing sheet data for ${sheetName}`);
  const shared = xmlText(files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '');
  const rows: string[][] = [];
  for (const rowXml of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const values: string[] = [];
    for (const cell of rowXml[1]!.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cell[1] ?? '';
      const ref = attrs.match(/\br="([^"]+)"/)?.[1];
      const raw = cell[2]!.match(/<v>([^<]*)<\/v>/)?.[1] ?? '';
      const value = /\bt="s"/.test(attrs) ? (shared[Number(raw)] ?? '') : raw;
      if (!ref) continue;
      values[columnIndex(ref) - 1] = value;
    }
    rows.push(values);
  }
  return rows;
}

export function southAfricanReserveBankObservations(zipBytes: Buffer): Record<string, Array<{ observed_on: string; rate: number }>> {
  const files = unzipEntries(zipBytes);
  const workbookName = [...files.keys()].find((name) => name.toLowerCase().endsWith('.xlsx'));
  if (!workbookName) throw new Error('South African Reserve Bank archive contained no spreadsheet');
  const rows = parseXlsxSheet(files.get(workbookName)!, 'M1');
  const header = rows[0] ?? [];
  if (header[0] !== 'date') throw new Error('South African Reserve Bank spreadsheet missing date header');
  const observations: Record<string, Array<{ observed_on: string; rate: number }>> = {};
  for (const series of Object.keys(SARB_SERIES)) {
    const column = header.indexOf(series);
    if (column < 0) continue;
    observations[series] = rows.slice(1).flatMap((row) => {
      const rate = Number(row[column]);
      if (!row[0] || !Number.isFinite(rate) || rate <= 0) return [];
      return [{ observed_on: sarbMonth(row[0]), rate: Math.round(rate * 100) / 100 }];
    });
  }
  return observations;
}

export function parseSouthAfricanReserveBank(zipBytes: Buffer, collectedAt: string): MortgageRateQuote[] {
  const observations = southAfricanReserveBankObservations(zipBytes);
  const quotes: MortgageRateQuote[] = [];
  for (const [series, spec] of Object.entries(SARB_SERIES)) {
    const parsed = observations[series] ?? [];
    const latest = latestByDate(parsed.filter((row) => daysBetween(collectedDay(collectedAt), row.observed_on) <= STALE_AFTER_DAYS));
    if (!latest) continue;
    quotes.push(quote(MORTGAGE_SOURCES['south-african-reserve-bank'], collectedAt, {
      country: 'ZA',
      product: spec.product,
      loan_type: 'Household sector mortgage advances, weighted average on outstanding balances',
      rate: latest.rate,
      rate_type: spec.rate_type,
      measure: spec.measure,
      figure_kind: 'national_average',
      observed_on: latest.observed_on,
      source_url: 'https://www.resbank.co.za/en/home/publications/quarterly-bulletin1/download-information-from-xlsx-data-files'
    }));
  }
  if (!quotes.length) throw new Error('South African Reserve Bank spreadsheet contained no current household mortgage rates');
  return quotes;
}

export function sarbMoneyBankingZipUrls(collectedAt: string): string[] {
  const date = new Date(collectedAt);
  let year = date.getUTCFullYear();
  let month = date.getUTCMonth();
  const publications = [
    { month: 11, slug: 'december', label: 'December' },
    { month: 8, slug: 'september', label: 'September' },
    { month: 5, slug: 'june', label: 'June' },
    { month: 2, slug: 'march', label: 'March' }
  ];
  const urls: string[] = [];
  for (let i = 0; i < 4; i++) {
    const publication = publications.find((item) => month >= item.month) ?? { month: 11, slug: 'december', label: 'December' };
    const publicationYear = month >= 2 ? year : year - 1;
    urls.push(`https://www.resbank.co.za/content/dam/sarb/publications/quarterly-bulletins/download-information-from-xlsx-data-files/${publicationYear}/${publication.slug}/01Kbp1%20Money%20and%20Banking%20${publication.label}%20${publicationYear}.zip`);
    year = publicationYear;
    month = publication.month - 3;
    if (month < 0) { month += 12; year -= 1; }
  }
  return urls;
}

export function bokMortgageUrl(series: string, collectedAt: string): string {
  const end = collectedAt.slice(0, 7).replace('-', '');
  const startDate = new Date(Date.UTC(Number(collectedAt.slice(0, 4)), Number(collectedAt.slice(5, 7)) - 10, 1));
  const start = `${startDate.getUTCFullYear()}${String(startDate.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${MORTGAGE_FETCH_URLS.bok}/${start}/${end}/${series}`;
}

export function bokHistoryUrls(series: string, collectedAt: string, years = 5): string[] {
  const end = new Date(Date.UTC(Number(collectedAt.slice(0, 4)), Number(collectedAt.slice(5, 7)) - 1, 1));
  const start = new Date(Date.UTC(end.getUTCFullYear() - years, end.getUTCMonth(), 1));
  const urls: string[] = [];
  let cursor = new Date(start);
  while (cursor <= end) {
    const windowStart = `${cursor.getUTCFullYear()}${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
    const windowEndDate = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 9, 1));
    const capped = windowEndDate > end ? end : windowEndDate;
    const windowEnd = `${capped.getUTCFullYear()}${String(capped.getUTCMonth() + 1).padStart(2, '0')}`;
    urls.push(`${MORTGAGE_FETCH_URLS.bok}/${windowStart}/${windowEnd}/${series}`);
    cursor = new Date(Date.UTC(capped.getUTCFullYear(), capped.getUTCMonth() + 1, 1));
  }
  return urls;
}

export function bcbHistoryUrl(series: string, collectedAt: string, years = 5): string {
  const end = collectedAt.slice(0, 10).split('-');
  const startYear = Number(collectedAt.slice(0, 4)) - years;
  return `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados?formato=json&dataInicial=01/01/${startYear}&dataFinal=${end[2]}/${end[1]}/${end[0]}`;
}

async function fetchText(url: string, init: RequestInit = {}): Promise<string> {
  const response = await fetch(url, { ...init, headers: { 'user-agent': UA, accept: '*/*', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
  const text = await response.text();
  if (text.length < 40) throw new Error(`Malformed short response (${text.length} bytes)`);
  return text;
}

async function fetchBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(40_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 40) throw new Error(`Malformed short response (${buffer.length} bytes)`);
  return buffer;
}

async function collectOne(source: string, run: () => Promise<MortgageRateQuote[]>): Promise<MortgageCollectorResult> {
  try {
    return { source, status: 'success', quotes: await run(), errors: [] };
  } catch (error) {
    return { source, status: 'failed', quotes: [], errors: [error instanceof Error ? error.message : String(error)] };
  }
}

export async function collectMortgageRates(collectedAt = new Date().toISOString()): Promise<{ snapshot: RatesSnapshot; results: MortgageCollectorResult[] }> {
  const results = await Promise.all([
    collectOne('ecb', async () => parseEcbMir(await fetchText(MORTGAGE_FETCH_URLS.ecbTotal), await fetchText(MORTGAGE_FETCH_URLS.ecbFixation), collectedAt)),
    collectOne('freddie-mac', async () => parseFreddieMac(await fetchText(MORTGAGE_FETCH_URLS.freddie), collectedAt)),
    collectOne('bank-of-england', async () => parseBankOfEngland(await fetchText(MORTGAGE_FETCH_URLS.boe), collectedAt)),
    collectOne('bank-of-canada', async () => parseBankOfCanada(await fetchText(MORTGAGE_FETCH_URLS.boc), collectedAt)),
    collectOne('rba', async () => parseRba(await fetchText(MORTGAGE_FETCH_URLS.rba), collectedAt)),
    collectOne('statistics-norway', async () => parseStatisticsNorway(await fetchText(MORTGAGE_FETCH_URLS.ssb, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(SSB_MORTGAGE_QUERY) }), collectedAt)),
    collectOne('banco-central-brasil', async () => parseBancoCentralBrasil({
      '20774': await fetchText(MORTGAGE_FETCH_URLS.bcb20774),
      '20772': await fetchText(MORTGAGE_FETCH_URLS.bcb20772),
      '20773': await fetchText(MORTGAGE_FETCH_URLS.bcb20773)
    }, collectedAt)),
    collectOne('banco-de-mexico', async () => parseBancoDeMexico(await fetchText(MORTGAGE_FETCH_URLS.banxico), collectedAt)),
    collectOne('bcrp', async () => parseBcrp(await fetchText(MORTGAGE_FETCH_URLS.bcrp), collectedAt)),
    collectOne('bank-of-korea', async () => parseBankOfKorea({
      BECBLA0302: await fetchText(bokMortgageUrl('BECBLA0302', collectedAt)),
      BECBLA030201: await fetchText(bokMortgageUrl('BECBLA030201', collectedAt)),
      BECBLA030202: await fetchText(bokMortgageUrl('BECBLA030202', collectedAt))
    }, collectedAt)),
    collectOne('south-african-reserve-bank', async () => {
      const errors: string[] = [];
      for (const url of sarbMoneyBankingZipUrls(collectedAt)) {
        try {
          return parseSouthAfricanReserveBank(await fetchBuffer(url), collectedAt);
        } catch (error) {
          errors.push(`${url}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      throw new Error(errors.join('; ') || 'South African Reserve Bank mortgage archive unavailable');
    })
  ]);
  const quotes = results.flatMap((result) => result.quotes)
    .sort((a, b) => a.country.localeCompare(b.country) || a.source.localeCompare(b.source) || a.product.localeCompare(b.product));
  return { snapshot: { generated_at: collectedAt, quotes }, results };
}

export async function writeMortgageSnapshot(path = defaultMortgageSnapshotPath()): Promise<RatesSnapshot> {
  return writeValidatedRatesSnapshot('mortgage_rate', collectMortgageRates, path);
}

export const mortgageCollectorInternals = { parseEcbMir, parseFreddieMac, parseBankOfEngland, parseBankOfCanada, parseRba, parseStatisticsNorway, parseBancoCentralBrasil, parseBancoDeMexico, parseBcrp, parseBankOfKorea, parseSouthAfricanReserveBank };
