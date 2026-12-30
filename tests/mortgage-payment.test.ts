import { describe, expect, it } from 'vitest';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import {
  estimateMortgagePayment,
  findStoredMortgageQuote,
  formatMoney,
  monthlyMortgagePayment,
  mortgagePaymentPage,
  parseLoanAmount,
  parseLoanYears,
  parsePaymentCountry,
  parseRateChoice,
  publishedLoanYears,
  publishedTermLabel,
  storedMortgageQuotesForCountry,
  storedMortgageRateIdentity
} from '../src/mortgage-payment.js';
import { mortgageQuotes, type MortgageRateQuote, type RatesSnapshot } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

const quote = (overrides: Partial<MortgageRateQuote>): MortgageRateQuote => ({
  kind: 'mortgage_rate',
  source: 'freddie-mac',
  source_name: 'Freddie Mac',
  source_url: 'https://www.freddiemac.com/pmms',
  attribution: 'Source: Freddie Mac.',
  terms: 'Freddie Mac Primary Mortgage Market Survey.',
  collected_at: '2026-12-28T02:06:19.414Z',
  observed_at: '2026-12-24T00:00:00.000Z',
  geography: 'US',
  country: 'US',
  country_name: 'United States',
  product: '30-year fixed-rate mortgage',
  loan_type: 'Prime conventional conforming home purchase, 80% loan-to-value',
  rate: 7.21,
  rate_unit: 'percent',
  rate_type: 'fixed',
  measure: 'Freddie Mac Primary Mortgage Market Survey national average of lender rates on 30-year fixed-rate mortgages. This is a weekly lender survey, not a single lender offer and not the federal funds rate.',
  figure_kind: 'lender_survey',
  term_months: 360,
  ...overrides
});

describe('mortgage payment helpers', () => {
  it('parses a consumer loan amount, term, and country without inventing unusable values', () => {
    expect(parseLoanAmount('')).toMatchObject({ amount: 300000, valid: true });
    expect(parseLoanAmount('250000.5')).toMatchObject({ amount: 250000.5, valid: true });
    expect(parseLoanAmount('300,000')).toMatchObject({ amount: 300000, valid: true });
    expect(parseLoanAmount('0').valid).toBe(false);
    expect(parseLoanAmount('-20').valid).toBe(false);
    expect(parseLoanAmount('lots').valid).toBe(false);
    expect(parseLoanAmount('1000000001').valid).toBe(false);
    expect(parseLoanYears('')).toMatchObject({ years: 30, valid: true });
    expect(parseLoanYears('15')).toMatchObject({ years: 15, valid: true });
    expect(parseLoanYears('0').valid).toBe(false);
    expect(parseLoanYears('30.5').valid).toBe(false);
    expect(parseLoanYears('51').valid).toBe(false);
    expect(parseLoanYears('', 15)).toMatchObject({ years: 15, valid: true });
    expect(publishedLoanYears(quote({ term_months: 180 }))).toBe(15);
    expect(publishedLoanYears(quote({ source: 'bank-of-canada', term_months: 60 }))).toBeNull();
    expect(parsePaymentCountry('', 'US')).toMatchObject({ code: 'US', valid: true });
    expect(parsePaymentCountry('uk', 'US')).toMatchObject({ code: 'GB', valid: true });
    expect(parsePaymentCountry('USA', 'US').valid).toBe(false);
    expect(parseRateChoice('freddie-mac::30-year fixed-rate mortgage')).toEqual({
      source: 'freddie-mac',
      product: '30-year fixed-rate mortgage'
    });
  });

  it('calculates a standard monthly principal-and-interest payment from a stored rate', () => {
    expect(monthlyMortgagePayment(300000, 7.21, 30)).toBeCloseTo(2038.395, 2);
    expect(monthlyMortgagePayment(120000, 0, 10)).toBeCloseTo(1000, 10);
    expect(monthlyMortgagePayment(300000, 7.21, 0)).toBeNull();
    const snapshot: RatesSnapshot = {
      generated_at: '2026-12-28T02:06:19.414Z',
      quotes: [
        quote({ observed_at: '2026-12-17T00:00:00.000Z', rate: 7.1 }),
        quote({ observed_at: '2026-12-24T00:00:00.000Z', rate: 7.21 }),
        quote({ product: '15-year fixed-rate mortgage', rate: 6.59, term_months: 180 })
      ]
    };
    const latest = storedMortgageQuotesForCountry(snapshot, 'US');
    expect(latest.map((item) => item.product)).toEqual(['15-year fixed-rate mortgage', '30-year fixed-rate mortgage']);
    expect(latest[1]).toMatchObject({ observed_at: '2026-12-24T00:00:00.000Z', rate: 7.21 });
    expect(findStoredMortgageQuote(latest, '', '')?.product).toBe('30-year fixed-rate mortgage');
    const selected = findStoredMortgageQuote(latest, 'freddie-mac', '30-year fixed-rate mortgage');
    expect(selected?.rate).toBe(7.21);
    const estimate = estimateMortgagePayment(300000, 30, selected!);
    expect(estimate?.monthly).toBeCloseTo(2038.395, 2);
    expect(estimate?.currency).toBe('USD');
    expect(storedMortgageQuotesForCountry(snapshot, 'NG')).toEqual([]);
  });

  it('labels the stored mortgage term, type, source, and date without inventing a missing term', () => {
    expect(publishedTermLabel(quote({}))).toBe('30-year mortgage term');
    expect(publishedTermLabel(quote({ product: '15-year fixed-rate mortgage', term_months: 180 }))).toBe('15-year mortgage term');
    expect(publishedTermLabel(quote({
      product: '5/1 adjustable-rate mortgage',
      rate_type: 'variable',
      term_months: 60
    }))).toBe('5-year initial fixed period, then variable');
    expect(publishedTermLabel(quote({
      source: 'bank-of-canada',
      source_name: 'Bank of Canada',
      product: 'Posted 5-year conventional mortgage',
      term_months: 60
    }))).toBe('5-year posted term');
    expect(publishedTermLabel(quote({
      source: 'ecb',
      source_name: 'European Central Bank',
      product: 'New housing loans, fixation over 10 years',
      term_months: undefined
    }))).toBe('Initial fixation over 10 years');
    expect(publishedTermLabel(quote({
      source: 'bank-of-england',
      source_name: 'Bank of England',
      product: 'New floating-rate mortgages',
      rate_type: 'variable',
      term_months: undefined
    }))).toBe('No single term named by the source');
    expect(storedMortgageRateIdentity(quote({}))).toContain('30-year mortgage term');
    expect(storedMortgageRateIdentity(quote({}))).toContain('fixed');
    expect(storedMortgageRateIdentity(quote({}))).toContain('Freddie Mac');
    expect(storedMortgageRateIdentity(quote({}))).toContain('24 Dec 2026');
  });
});

describe('mortgage payment consumer view', () => {
  it('estimates a monthly payment from a selected country rate and explains what the rate represents', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const snapshot = loadMortgageSnapshot();
    const us30 = mortgageQuotes(snapshot).find((item) => item.country === 'US' && item.product === '30-year fixed-rate mortgage');
    expect(us30).toBeTruthy();
    const monthly = monthlyMortgagePayment(300000, us30!.rate, 30);
    expect(monthly).toBeTruthy();
    const page = await app.inject({
      url: '/payment?country=US&source=freddie-mac&product=30-year%20fixed-rate%20mortgage&amount=300000&years=30'
    });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Estimate a monthly mortgage payment.');
    expect(page.body).toContain('Loan amount');
    expect(page.body).toContain('Published mortgage rate');
    expect(page.body).toContain('Estimated monthly payment');
    expect(page.body).toContain(formatMoney(monthly!, 'USD'));
    expect(page.body).toContain('This is an estimate, not a lender offer');
    expect(page.body).toContain('What this stored rate actually is');
    expect(page.body).toContain('Stored mortgage rate used by this calculator');
    expect(page.body).toContain('30-year fixed-rate mortgage');
    expect(page.body).toContain('Term: 30-year mortgage term');
    expect(page.body).toContain('Type: fixed');
    expect(page.body).toContain('Figure: lender survey');
    expect(page.body).toContain('lender survey');
    expect(page.body).toContain(us30!.measure);
    expect(page.body).toContain(us30!.source_name);
    expect(page.body).toContain(us30!.terms);
    expect(page.body).toContain(new Date(us30!.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(page.body).toContain(`from ${us30!.source_name} on ${new Date(us30!.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`);
    expect(page.body).toContain('A central-bank policy rate is never used as a mortgage rate');
    expect(page.body).toContain('not financial advice');
    expect(page.body).toContain('does not invent a missing rate');
    expect(page.body).toContain('If no published mortgage rate is stored for the chosen country');
    expect(page.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('uses another stored country rate, refuses missing countries, and does not invent a rate', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const snapshot = loadMortgageSnapshot();
    const canada = storedMortgageQuotesForCountry(snapshot, 'CA');
    expect(canada.length).toBeGreaterThan(0);
    const posted = canada.find((item) => item.product === 'Posted 5-year conventional mortgage') || canada[0]!;
    const monthly = monthlyMortgagePayment(400000, posted.rate, 25);
    const page = await app.inject({
      url: `/payment?country=CA&source=${encodeURIComponent(posted.source)}&product=${encodeURIComponent(posted.product)}&amount=400000&years=25`
    });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Canada');
    expect(page.body).toContain(formatMoney(monthly!, 'CAD'));
    expect(page.body).toContain(posted.product);
    expect(page.body).toContain(posted.measure);
    expect(page.body).toContain('posted rate');
    expect(page.body).toContain('Term: 5-year posted term');
    expect(page.body).toContain('Type: fixed');
    expect(page.body).toContain(posted.source_name);
    expect(page.body).toContain(new Date(posted.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(page.body).toContain('60-month period');

    const fromRateField = await app.inject({
      url: `/payment?country=GB&rate=${encodeURIComponent('bank-of-england::2-year fixed mortgage, 75% LTV')}&amount=200000&years=25`
    });
    expect(fromRateField.statusCode).toBe(200);
    expect(fromRateField.body).toContain('United Kingdom');
    expect(fromRateField.body).toContain('2-year fixed mortgage, 75% LTV');
    expect(fromRateField.body).toContain('quoted average');
    expect(fromRateField.body).toContain('Term: 2-year fixed period');
    expect(fromRateField.body).toContain('Type: fixed');
    expect(fromRateField.body).toContain('Bank of England');

    const germany = await app.inject({
      url: `/payment?country=DE&rate=${encodeURIComponent('ecb::New housing loans, fixation over 10 years')}&amount=200000&years=25`
    });
    expect(germany.statusCode).toBe(200);
    expect(germany.body).toContain('Term: Initial fixation over 10 years');
    expect(germany.body).toContain('Type: fixed');
    expect(germany.body).toContain('European Central Bank');

    const paymentHome = await app.inject({ url: '/payment' });
    expect(paymentHome.body).toContain('<option value="NG">Nigeria</option>');

    const missing = await app.inject({ url: '/payment?country=NG&amount=300000&years=30' });
    expect(missing.body).toContain('No published mortgage rate is stored for Nigeria');
    expect(missing.body).toContain('a central-bank policy rate is not shown as a mortgage rate');
    expect(missing.body).toContain('<option value="NG" selected>Nigeria</option>');
    expect(missing.body).toContain('No published rate stored');
    expect(missing.body).toContain('Choose a country with a stored published mortgage rate to estimate a monthly payment.');
    expect(missing.body).not.toContain('Estimated monthly payment');
    expect(missing.body).not.toContain('Stored mortgage rate used by this calculator');
    expect(missing.body).not.toContain('federal funds rate');
    expect(missing.body).toContain('Share this page');

    const unknownRate = await app.inject({ url: '/payment?country=US&source=freddie-mac&product=invented%20rate&amount=300000&years=30' });
    expect(unknownRate.body).toContain('That stored mortgage rate is not available');
    expect(unknownRate.body).not.toContain('Estimated monthly payment');

    const switchedCountry = await app.inject({
      url: '/payment?country=DE&source=freddie-mac&product=30-year%20fixed-rate%20mortgage&amount=300000&years=30'
    });
    expect(switchedCountry.statusCode).toBe(200);
    expect(switchedCountry.body).toContain('Germany');
    expect(switchedCountry.body).toContain('Estimated monthly payment');
    expect(switchedCountry.body).toContain('European Central Bank');
    expect(switchedCountry.body).not.toContain('That stored mortgage rate is not available');

    const invalid = await app.inject({ url: '/payment?country=USA&amount=nope&years=half' });
    expect(invalid.body).toContain('Choose a 2-letter country code');
    expect(invalid.body).toContain('Enter a loan amount greater than zero');
    expect(invalid.body).toContain('Enter a whole number of years from 1 to 50');
    expect(invalid.body).toContain('id="payment-error"');
    expect(invalid.body).not.toContain('Estimated monthly payment');

    const empty = mortgagePaymentPage({ generated_at: '', quotes: [] }, { amount: '250000', years: '20' });
    expect(empty).toContain('PriceMCP does not invent missing rates');
    await app.close();
  });

  it('links the rates home screen to the mortgage payment calculator', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.body).toContain('href="/payment"');
    expect(home.body).toContain('Mortgage payment');
    expect(home.body).toContain('the mortgage payment calculator');
    const payment = await app.inject({ url: '/payment' });
    expect(payment.statusCode).toBe(200);
    expect(payment.body).toContain('href="/"');
    expect(payment.body).toContain('Estimate payment');
    expect(payment.body).toContain('United States');
    expect(payment.body).toContain('30-year fixed-rate mortgage');
    expect(payment.body).toContain('Term: 30-year mortgage term');
    expect(payment.body).toContain('Type: fixed');
    expect(payment.body).toContain('Freddie Mac');
    expect(payment.body).toContain('value="30"');
    await app.close();
  });
});
