import { describe, expect, it } from 'vitest';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';
import {
  countriesUsingCurrency,
  countrySearchText,
  currenciesMatchingQuery,
  matchesRatesQuery
} from '../src/rates-search.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

const countryCodes = (html: string) => [...new Set([...html.matchAll(/data-country="([^"]+)"/g)].map((match) => match[1]!))];
const dollarCodes = (html: string) => [...new Set([...html.matchAll(/data-code="([^"]+)"/g)].map((match) => match[1]!))];

describe('currency-aware country search', () => {
  it('treats a currency name or code as the countries that use it', () => {
    expect(currenciesMatchingQuery('JPY')).toEqual(['JPY']);
    expect(currenciesMatchingQuery('yen')).toEqual(['JPY']);
    expect(currenciesMatchingQuery('Japanese yen')).toEqual(['JPY']);
    expect(currenciesMatchingQuery('euro')).toEqual(['EUR']);
    expect(currenciesMatchingQuery('baht')).toEqual(['THB']);
    expect(currenciesMatchingQuery('peso')).toEqual(expect.arrayContaining(['MXN', 'ARS', 'PHP']));
    expect(currenciesMatchingQuery('Japan')).toEqual([]);
    expect(matchesRatesQuery(countrySearchText('JP', 'Japan'), 'yen', 'JP')).toBe(true);
    expect(matchesRatesQuery(countrySearchText('JP', 'Japan'), 'JPY', 'JP')).toBe(true);
    expect(matchesRatesQuery(countrySearchText('DE', 'Germany'), 'euro', 'DE')).toBe(true);
    expect(matchesRatesQuery(`${countrySearchText('CZ', 'Czechia')} European Central Bank Eurostat`, 'euro', 'CZ')).toBe(false);
    expect(matchesRatesQuery(`${countrySearchText('JP', 'Japan')} Eurostat purchasing power`, 'euro', 'JP')).toBe(false);
    expect(matchesRatesQuery(countrySearchText('JP', 'Japan'), 'Jap', 'JP')).toBe(true);
    expect(matchesRatesQuery(countrySearchText('TH', 'Thailand'), 'baht', 'TH')).toBe(true);
    expect(countriesUsingCurrency('JPY', [{ code: 'JP', name: 'Japan' }, { code: 'US', name: 'United States' }])).toEqual([{ code: 'JP', name: 'Japan' }]);
    expect(countriesUsingCurrency('EUR', [{ code: 'FR', name: 'France' }, { code: 'DE', name: 'Germany' }, { code: 'JP', name: 'Japan' }]).map((country) => country.code)).toEqual(['FR', 'DE']);
  });

  it('lets a visitor type a currency on the rates home screen and open the countries that use it', async () => {
    const app = buildApp(setup(), { readOnly: true });

    const yen = await app.inject({ url: '/?q=yen' });
    expect(yen.statusCode).toBe(200);
    expect(yen.body).toContain('Japan');
    expect(yen.body).toContain('href="/country/JP"');
    expect(yen.body).toContain('USD → JPY');
    expect(yen.body).toContain('What 1 US dollar is worth here');
    expect(yen.body).toContain('What this measures');
    expect(yen.body).toContain('No mortgage rates matched');
    expect(yen.body).toContain('PriceMCP does not invent missing rates');
    expect(yen.body).not.toContain('data-country="US"');
    expect(yen.body).not.toContain('data-country="DE"');
    expect(countryCodes(yen.body)).toEqual(['JP']);

    const code = await app.inject({ url: '/?q=THB' });
    expect(code.body).toContain('Thailand');
    expect(code.body).toContain('href="/country/TH"');
    expect(countryCodes(code.body)).toEqual(['TH']);

    const baht = await app.inject({ url: '/?q=baht' });
    expect(baht.body).toContain('Thailand');
    expect(countryCodes(baht.body)).toEqual(['TH']);

    const euro = await app.inject({ url: '/?q=euro' });
    expect(euro.body).toContain('Germany');
    expect(euro.body).toContain('href="/country/DE"');
    expect(euro.body).toContain('EUR');
    expect(countryCodes(euro.body)).toEqual(expect.arrayContaining(['DE', 'FR', 'EA']));
    expect(countryCodes(euro.body)).not.toContain('JP');
    expect(countryCodes(euro.body)).not.toContain('CZ');
    expect(countryCodes(euro.body)).not.toContain('US');
    expect(euro.body).toContain('without ranking one above another');

    const peso = await app.inject({ url: '/?q=Mexican%20peso' });
    expect(peso.body).toContain('Mexico');
    expect(peso.body).toContain('href="/country/MX"');
    expect(countryCodes(peso.body)).toEqual(['MX']);

    const missing = await app.inject({ url: '/?q=doubloon' });
    expect(missing.body).toContain('No official rates matched “doubloon”');
    expect(missing.body).toContain('PriceMCP does not invent missing rates');
    await app.close();
  });

  it('lets a visitor find dollar-worth countries by currency name or code', async () => {
    const app = buildApp(setup(), { readOnly: true });

    const yen = await app.inject({ url: '/dollar?q=yen' });
    expect(yen.statusCode).toBe(200);
    expect(yen.body).toContain('Search a country or currency');
    expect(yen.body).toContain('Japan');
    expect(yen.body).toContain('not a precise personal budget');
    expect(dollarCodes(yen.body)).toEqual(['JP']);

    const baht = await app.inject({ url: '/dollar?q=baht' });
    expect(baht.body).toContain('Thailand');
    expect(dollarCodes(baht.body)).toEqual(['TH']);

    const euro = await app.inject({ url: '/dollar?q=EUR' });
    expect(euro.body).toContain('Germany');
    expect(dollarCodes(euro.body)).toEqual(expect.arrayContaining(['DE', 'FR']));
    expect(dollarCodes(euro.body)).not.toContain('JP');
    expect(dollarCodes(euro.body)).not.toContain('CZ');

    const namedEuro = await app.inject({ url: '/dollar?q=euro' });
    expect(dollarCodes(namedEuro.body)).toEqual(expect.arrayContaining(['DE', 'FR']));
    expect(dollarCodes(namedEuro.body)).not.toContain('JP');
    expect(namedEuro.body).toContain('No country or source is ranked above another');

    const missing = await app.inject({ url: '/dollar?q=doubloon' });
    expect(missing.body).toContain('No countries matched “doubloon”');
    expect(missing.body).toContain('does not invent missing figures');
    await app.close();
  });
});
