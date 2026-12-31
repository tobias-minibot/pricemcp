# PriceMCP

PriceMCP is a consumer rates app. Anyone can look up, compare, and follow official mortgage rates, exchange rates, inflation, and cost of living worldwide. Every figure keeps its source, date, and terms. For each country, PriceMCP also shows what one US dollar is worth there in purchasing power.

The same stored figures are available to AI agents over MCP. PriceMCP does not invent a missing rate, and it does not give personalized financial advice.

## What you can do

- Search a country or currency on the home screen and see published mortgage rates, exchange rates, inflation, and cost of living.
- Browse the country list, or show only countries that have a stored published mortgage rate, only countries that have a stored exchange rate against the US dollar, or only countries that have a stored cost-of-living figure. Copy or share a link that opens the same filtered list. Opening that shared link shows which filter is selected and how many countries match. You can clear that filter and see every country again. If a shared country-list link keeps a filter that matches no countries, PriceMCP says that none match, and you can clear the filter. If a country has none, PriceMCP says that no published mortgage rate is stored, that no stored exchange rate is available, that no stored inflation figure is available, or that no stored cost-of-living figure is available, instead of inventing one. A stored mortgage rate is not a central-bank policy rate. A stored exchange rate keeps its source and date. Next to each stored inflation figure, PriceMCP shows what it measures, its source, and its date. Next to each stored cost-of-living figure, PriceMCP shows the measure and year used and its source, and it is a national comparison, not a precise personal budget. Each shown figure keeps its source, date, and what it measures.
- Open a country page to see that country’s local currency name and code, official mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power. When a stored official US dollar quote exists, the page links to that exchange rate. If no stored inflation figure is available, the page says so instead of inventing one. When an inflation figure is shown, it keeps the label of what it measures, its source, and its date. If no stored cost-of-living figure is available, the page says so instead of inventing one. When a cost-of-living figure is shown, it keeps the measure and year, its source, and the note that it is not a precise personal budget. If no stored purchasing-power figure is available, the page says so instead of inventing one. When a purchasing-power figure is shown, it keeps the measure and year, its source, and the note that it is not a precise personal budget. From that page, follow or unfollow the country, start a side-by-side comparison with the country already included, open the currency converter with that country’s currency already selected, or copy the published figures as plain text with each figure’s source, date, and what it measures. Favorites stay in this browser, with no account. If a figure is missing, the copied text says so instead of inventing one. If no stored quote covers the converter pair, PriceMCP says so instead of inventing a rate.
- Open any figure to see what it measures, the official source, the observation date, and how that published number has changed.
- Compare several countries or currencies side by side, then copy or share a link to that comparison, or copy the compared figures as plain text with each figure’s source, date, and what it measures. From a country comparison, open each country’s own page to see its mortgage rates, exchange rate, inflation, cost of living, and dollar purchasing power together. Mortgage comparisons flag when the underlying figures are not the same kind of rate. Each shared figure still shows its source, date, and what it measures. If a figure is missing, the copied text says so instead of inventing one.
- Convert an amount with a stored official exchange rate. Each result also shows the reverse conversion from the same stored quote, with its source and date. If no stored quote covers the pair, PriceMCP says so instead of inventing a cross rate or a reverse conversion.
- Estimate a monthly mortgage payment from a selected country’s stored official rate. The calculator labels what that stored rate actually is, including term, whether it is fixed or variable, the source, and the date. If no published mortgage rate is stored for the chosen country, PriceMCP says so instead of using a policy rate or inventing a rate. The result is labeled as an estimate, not a lender offer.
- Enter a US dollar amount and see what it is worth in purchasing power in each country. That figure is a national comparison, not a precise personal budget.
- Follow favorite countries and currencies in the browser. Favorites stay on that device. No account is needed. On the followed list, open a followed country to see its mortgage rates, exchange rate, inflation, cost of living, and dollar purchasing power together, unfollow one country or currency without clearing the rest, or copy the followed figures as plain text with each figure’s source, date, and what it measures. Each remaining stored figure still shows its source, date, and how it changed from the previous published observation, or says that no earlier observation is stored. If a followed country has no stored cost-of-living figure, PriceMCP says so instead of inventing one. When a cost-of-living figure is shown, it keeps the measure and year, its source, and the note that it is a national comparison, not a precise personal budget. If a figure is missing, the copied text says so instead of inventing one.
- Open a short plain-language guide that explains the labels already shown on rates, such as fixed or variable, national average versus a lender offer, headline CPI year over year, and a purchasing-power price level.

Each mortgage rate is labeled by term or product, whether it is fixed or variable, and whether it is a national average, lender survey, posted rate, or quoted average. A central-bank policy rate is never shown as a mortgage rate.

Each inflation figure is labeled by what it measures, such as headline CPI year over year or an annual average, and the period it covers.

Each cost-of-living figure states the purchasing-power measure and year, such as a purchasing-power parity price level.

If a stored figure is older than PriceMCP treats as current, or if its source could not be refreshed, the last stored official figure stays visible with its source and date and is marked instead of being shown as current.

## Sources

PriceMCP uses free, public, keyless official or openly licensed sources from central banks and statistics agencies. Credit the source named on each quote and follow that source’s terms. Sources and quotes are listed without ranking one country, currency, or publisher above another.

Current stored coverage includes:

- Exchange rates from the European Central Bank, Federal Reserve, Bank of Canada, Czech National Bank, National Bank of Poland, Reserve Bank of Australia, and Norges Bank.
- Mortgage rates from official housing-loan series, including Freddie Mac, the European Central Bank, Bank of England, Bank of Canada, Reserve Bank of Australia, Statistics Norway, Banco Central do Brasil, Banco de México, Banco Central de Reserva del Perú, Bank of Korea, and the South African Reserve Bank.
- Inflation from the OECD, Eurostat, the UK Office for National Statistics, IBGE, and the World Bank.
- Cost of living from Eurostat, the OECD, and the World Bank purchasing-power price levels.

## Run

```bash
npm install
npm test
npm start
```

The website listens on `http://127.0.0.1:3199` by default. Runtime settings are documented in `.env.example`.

Refresh the stored official snapshots with:

```bash
npm run collect:rates
npm run collect:history
```

`npm run collect:rates` rebuilds the exchange-rate, mortgage, inflation, and cost-of-living snapshots after validation. If a source fails, the last stored official figures stay available and are marked as not current. Tests use fixtures and do not call live network sources.

## Pages

- `/` worldwide rates home screen
- `/countries` country list, with a filter to show only countries that have a stored published mortgage rate, a stored exchange rate against the US dollar, or a stored cost-of-living figure, a shareable link that keeps that filter, a plain statement of which filter a shared link opened, a count of how many countries match that shared filter, a way to clear that filter and see every country again, a plain statement when a shared filter matches no countries, what each stored inflation figure measures with its source and date, the measure and year used and the source next to each stored cost-of-living figure, and a plain statement when no published mortgage rate is stored, when no stored exchange rate is available, when no stored inflation figure is available, or when no stored cost-of-living figure is available
- `/country/JP` one country’s local currency, official rates together, with missing figures labeled instead of invented, including a plain statement when no stored inflation figure is available, when no stored cost-of-living figure is available, or when no stored purchasing-power figure is available, a link to a stored official US dollar exchange rate when one exists, a way to follow or unfollow that country in this browser with no account, a way to start a comparison with that country already included, a way to open the currency converter with that country’s currency already selected, and a way to copy the published figures as plain text with source, date, and what each figure measures
- `/compare` side-by-side country and currency comparison, with a shareable link for the countries or currencies you chose, a way to copy the compared figures as plain text with source, date, and what each figure measures, and a link from each compared country to that country’s page
- `/payment` mortgage payment estimate, with the stored rate labeled by term, whether it is fixed or variable, source, and date
- `/convert` currency converter, including the reverse conversion from the same stored official quote
- `/dollar` what a US dollar is worth in purchasing power
- `/guide` plain-language guide to the labels shown on rates
- `/rates/...` shareable page for one official figure, with history
- `/developer` MCP onboarding, examples, and source attribution

The earlier Apple price pages remain available at `/apple` and `/cheap-apples`. They are not the main product.

## JSON and MCP

Stored snapshots:

- `GET /v1/fx`
- `GET /v1/mortgages`
- `GET /v1/inflation`
- `GET /v1/cost-of-living`
- `GET /v1/rate-history`

MCP:

- HTTP: `POST /mcp` (stateless Streamable HTTP)
- stdio: `npm run mcp`
- Browser JSON tool list: `GET /v1/mcp/tools`

Rates tools:

- `get_exchange_rates` with optional `base`, `quote`, and `source`
- `get_mortgage_rates` with optional `country`, `source`, and `rate_type`
- `get_inflation_rates` with optional `country` and `source`
- `get_cost_of_living` with optional `country` and `source`

Each tool returns the stored official quotes with source, date, and terms. If nothing matches, the tool says so instead of inventing a figure.

Example stdio configuration:

```json
{
  "mcpServers": {
    "pricemcp": {
      "command": "npm",
      "args": ["run", "mcp"],
      "cwd": "/absolute/path/to/pricemcp"
    }
  }
}
```

A local Strands companion agent is documented in [`agents/strands/README.md`](agents/strands/README.md).

## Tests

```bash
npm run check
npm test
```

The suite covers snapshot parsing, labeling, freshness, consumer pages, REST shapes, MCP tools, and the rule that missing rates are not invented.
