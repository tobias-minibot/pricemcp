import { writeFileSync } from 'node:fs';
import { defaultMortgageSnapshotPath } from './mortgage-snapshot.js';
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
  }
} as const;

export const MORTGAGE_FETCH_URLS = {
  ecbTotal: 'https://data-api.ecb.europa.eu/service/data/MIR/M..B.A2C.A.R.A.2250..N?lastNObservations=3&format=csvdata&detail=dataonly',
  ecbFixation: 'https://data-api.ecb.europa.eu/service/data/MIR/M..B.A2C.F+I+O+P.R.A.2250..N?lastNObservations=3&format=csvdata&detail=dataonly',
  freddie: 'https://www.freddiemac.com/pmms/docs/PMMS_history.csv',
  boe: 'https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=01/Jan/2025&Dateto=now&SeriesCodes=CFMZ6JM,CFMZ6JV,CFMZ6JO,CFMZ6K6,CFMZ6KA,CFMZ6K8,IUMBV34,IUMBV42,IUMB482,IUMZICQ,IUMTLMV&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N',
  boc: 'https://www.bankofcanada.ca/valet/observations/V80691333,V80691334,V80691335/json?recent=8',
  rba: MORTGAGE_SOURCES.rba.source_url,
  ssb: 'https://data.ssb.no/api/v0/en/table/10748'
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
  US: 'United States', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia', NO: 'Norway'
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

async function fetchText(url: string, init: RequestInit = {}): Promise<string> {
  const response = await fetch(url, { ...init, headers: { 'user-agent': UA, accept: '*/*', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
  const text = await response.text();
  if (text.length < 40) throw new Error(`Malformed short response (${text.length} bytes)`);
  return text;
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
    collectOne('statistics-norway', async () => parseStatisticsNorway(await fetchText(MORTGAGE_FETCH_URLS.ssb, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(SSB_MORTGAGE_QUERY) }), collectedAt))
  ]);
  const quotes = results.flatMap((result) => result.quotes)
    .sort((a, b) => a.country.localeCompare(b.country) || a.source.localeCompare(b.source) || a.product.localeCompare(b.product));
  return { snapshot: { generated_at: collectedAt, quotes }, results };
}

export async function writeMortgageSnapshot(path = defaultMortgageSnapshotPath()): Promise<RatesSnapshot> {
  const { snapshot, results } = await collectMortgageRates();
  const failed = results.filter((result) => result.status === 'failed');
  if (!snapshot.quotes.length || failed.length) throw new Error(`Mortgage collection incomplete: ${failed.map((result) => `${result.source}: ${result.errors.join(', ')}`).join('; ') || 'no quotes'}`);
  writeFileSync(path, `${JSON.stringify(snapshot, null, 2)}\n`);
  return snapshot;
}

export const mortgageCollectorInternals = { parseEcbMir, parseFreddieMac, parseBankOfEngland, parseBankOfCanada, parseRba, parseStatisticsNorway };
