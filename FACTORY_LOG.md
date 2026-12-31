# Factory log

## p01 — Clear the dependency audit failures in CI

CI verify was failing on known high and critical advisories in the production dependency tree, including cross-spawn, domutils, and parse5. Those packages are now on patched releases, and the existing HTML parser still extracts the same Apple product evidence. Typecheck and the automated tests continue to pass, so the verify audit gate can succeed again.

## p02 — Add worldwide exchange rates

Anyone can now look up official exchange-rate quotes for currencies worldwide, with each quote showing its source, observation date, and terms. The same timestamped snapshot is available through the JSON endpoint and an MCP tool, and quotes are listed without ranking one source above another.

## p03 — Add worldwide mortgage rates

Anyone can now look up official mortgage rates for dozens of countries, with each figure labeled by loan type or term, whether it is fixed or variable, and what it actually measures. Every quote keeps its source, observation date, and terms, and the same timestamped snapshot is available through the JSON endpoint and an MCP tool without ranking one country or source above another.

## p04 — Add worldwide inflation rates

Anyone can now look up official inflation rates for countries worldwide, with each figure labeled by what it measures, such as headline CPI year over year or an annual average, and the period it covers. Every quote keeps its source, publication date, and terms, and the same timestamped snapshot is available through the JSON endpoint and an MCP tool without ranking one country or source above another.

## p05 — Add cost of living for each country

Anyone can now look up what one US dollar is worth in purchasing power in countries worldwide, using official purchasing-power price levels. Each figure states the measure and year, such as a household consumption price level index, and keeps its source and source URL. The same timestamped snapshot is available through the JSON endpoint and an MCP tool, and the figures are a national comparison rather than a precise personal budget.

## p06 — Build the consumer rates home screen

The homepage is now a consumer rates screen where anyone can see published mortgage rates, exchange rates, inflation, and cost of living, then search for a country or currency. Each figure shows its date and source, mortgage rates are labeled by what they actually measure, and the earlier Apple price pages remain available on secondary routes.

## p07 — Show what a dollar is worth in each country

Anyone can now enter an amount in US dollars and see what it is worth in purchasing power in each country. Countries are easy to browse, search, and sort, and each figure explains in plain language what the number means, which year the data is from, and the official source. The comparison is a national purchasing-power figure, not a currency conversion or a precise personal budget.

## p08 — Add a currency converter

Anyone can now convert an amount from one currency to another using the latest stored official exchange rate for that pair. Each result shows the converted amount together with the source and date of the rate, and if more than one official source covers the pair, every conversion is listed without ranking one above another. The converter uses stored quotes only and does not invent a missing rate or a cross rate.

## p09 — Add a mortgage payment calculator

Anyone can now estimate a monthly mortgage payment by choosing a country and one of its stored official mortgage rates, then entering a loan amount and term. The result is labeled as an estimate and explains what the rate represents, including whether it is fixed or variable and whether it is a national average, survey, or posted rate. Each estimate keeps the source and date of the rate, and PriceMCP does not invent a missing rate or treat a central-bank policy rate as a mortgage rate.

## p10 — Show how rates have changed

Anyone can now open a mortgage rate, exchange rate, inflation figure, or cost-of-living figure and see a simple chart of how that official published number has changed over time. Each page keeps the source, date, and what the figure measures, including mortgage type and whether an inflation or purchasing-power number is a national comparison rather than personal advice. PriceMCP charts only observations the official sources published and does not invent missing history.

## p11 — Let people compare countries and currencies

Anyone can now compare several countries’ mortgage rates, inflation, or cost of living side by side, or put several currencies next to one base currency. Each figure keeps its source, date, and terms, and mortgage comparisons clearly flag when the underlying definitions differ, such as a lender survey versus a posted rate. PriceMCP does not invent a missing rate or treat unlike figures as if they measured the same thing.

## p12 — Let people follow their favorite rates

Anyone can now follow favorite countries and currencies in the browser, with no account. When they come back, those favorites appear first, and each figure still shows its source, date, and what it measures. Favorites stay on that device only, and PriceMCP does not invent a missing rate for a followed country or currency.

## p13 — Keep the rates snapshot fresh

Anyone looking up mortgage rates, exchange rates, inflation, or cost of living can now see when a stored figure is older than PriceMCP treats as current, or when its source could not be refreshed. Those last stored official figures stay visible with their source and date, and they are marked instead of being shown as current. PriceMCP still does not invent a missing rate.

## p14 — Rework the developer page around rates

Agent builders can now open the developer page, connect to PriceMCP over MCP, and copy examples that query exchange rates, mortgage rates, inflation, and cost of living. The page lists the official sources behind those figures with the attribution and terms each source requires. Every example uses stored published rates and keeps source, date, and what the figure measures.

## p15 — Polish sharing and accessibility

Anyone can now open a dedicated link for a mortgage rate, exchange rate, inflation figure, or cost-of-living figure and copy or share that page, with the source, date, and terms still attached. The rates home screen and related tools have a skip link, clearer keyboard focus, and live status updates for search and sharing. Shared links show a PriceMCP title, description, and preview image for the consumer rates product.

## p16 — QA pass on the consumer rates app

Anyone can now search, compare, convert, and estimate mortgage payments on the consumer rates app with clearer empty-search messages, visible matching results, and payment estimates that follow the country they choose. Each figure still shows its source, date, and what it measures, including when a history chart has later official observations than the stored current quote. The README now describes this worldwide rates product, and AI agents can still read the same stored figures over MCP.

## p17 — Expand mortgage rate coverage beyond Europe

Anyone can now look up official mortgage rates for Brazil, Mexico, Peru, South Korea, and South Africa, in addition to the earlier coverage in Europe, the United States, Canada, and Australia. Each figure keeps its source, date, and a plain-language label of what it measures, such as a national average housing-loan rate or a standard 15-year fixed mortgage indicator, and none of these figures is a central-bank policy rate. People can also open those rates to see how the published official numbers have changed over time.

## p18 — Give each country one page with its rates together

Anyone can now open one country page and see that country’s official mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power. Each figure keeps its source, date, and a label of what it measures, and a missing figure is stated clearly instead of being invented.

## p19 — Let people find a country by its currency

Anyone can now type a currency name or code, such as yen or EUR, on the rates home screen and the dollar-worth screen and reach the countries that use that currency. Matching countries stay listed without ranking one above another, each figure still shows its source and date, and PriceMCP does not invent a missing rate.

## p20 — Explain rate labels in plain language

Anyone can now open a short guide that explains the labels already shown on rates, such as fixed or variable, national average versus a lender offer, headline CPI year over year, and a purchasing-power price level. The guide is written in everyday language, keeps the same source-and-date approach as the rest of the rates app, and does not give personalized financial advice.

## p21 — Show followed rates' latest change

On the followed countries and currencies list, each stored official figure now shows how it changed versus the previous published observation. The comparison uses only history already stored, and each figure still keeps its source, date, and what it measures. If there is no earlier observation, PriceMCP says so instead of inventing a change.

## p22 — Let people share a country comparison

Anyone can now copy or share a link to a side-by-side comparison of the countries or currencies they chose. Opening that link shows the same comparison, and each figure still shows its source, date, and what it measures. PriceMCP does not invent a missing rate for a shared comparison.

## p23 — Link each compared country to its country page

On a side-by-side country comparison, anyone can now open each country’s own page. That page shows the country’s mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power. Each figure still keeps its source, date, and what it measures.

## p24 — Let people start a comparison from a country page

On a country page, anyone can now start a side-by-side comparison with that country already included, then choose the other countries or the local currency. The comparison still shows each figure’s source, date, and what it measures, and PriceMCP still says when a stored figure is missing instead of inventing one.

## p25 — Show a country's currency on its country page

On a country page, anyone can now see the local currency name and code in plain language, such as Japanese yen (JPY). When a stored official exchange-rate quote against the US dollar exists, the page links to that rate with its source and date. If no stored quote is available, PriceMCP says so instead of inventing a missing rate.

## p26 — Let people copy a country page's figures

On a country page, anyone can now copy that country’s published figures as plain text. The copied text keeps each figure’s source, date, and what it measures, including mortgage labels, inflation measures, and the cost-of-living year. If a figure is missing, the copied text says so instead of inventing one.

## p27 — Let people unfollow one country or currency

On the followed countries and currencies list, anyone can now unfollow one country or currency without clearing the rest. Favorites stay in this browser, with no account. Each remaining figure still shows its source, date, and latest change.

## p28 — Link a conversion result to the countries that use each currency

After converting an amount, anyone can now open the countries that use each of those currencies and see that country’s rates together. The conversion still shows the stored official rate with its source and date, and countries are listed without ranking one above another. If no stored rate covers the pair, PriceMCP still does not invent a missing rate.

## p29 — Let people copy a country comparison

On a side-by-side comparison, anyone can now copy the compared figures as plain text. The copied text keeps each figure’s source, date, and what it measures, including mortgage labels, inflation measures, and the cost-of-living year. If a figure is missing, the copied text says so instead of inventing one.

## p30 — Let people follow a country from its country page

On a country page, anyone can now follow or unfollow that country. Favorites stay in this browser, with no account. The page still shows each figure’s source, date, and what it measures.

## p31 — Show the reverse of a currency conversion

On a currency converter result, anyone can now also see the reverse conversion, such as the converted amount back into the original currency. That reverse figure uses the same stored official quote, with its source and date. If no stored quote covers the pair, PriceMCP says so instead of inventing a reverse rate.

## p32 — Link a followed country to its country page

On the followed countries and currencies list, anyone can now open a followed country’s own page. That page shows the country’s mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power together. Each figure still keeps its source, date, and what it measures.

## p33 — Say when a country has no published mortgage rate

Anyone can now browse the country list and show only countries that have a stored published mortgage rate. If a country has none, PriceMCP says plainly that no published mortgage rate is stored, instead of inventing one or showing a central-bank policy rate as a mortgage rate. Each stored mortgage figure still keeps its source, date, and a label of what it measures.

## p34 — Open the converter with a country's currency selected

On a country page, anyone can now open the currency converter with that country’s currency already selected. The converter uses a stored official quote and shows its source and date. If no stored quote covers the pair, PriceMCP says so instead of inventing a rate.

## p35 — Let people copy the followed countries list

On the followed countries and currencies list, anyone can now copy the followed figures as plain text. The copied text keeps each figure’s source, date, and what it measures, including mortgage labels, inflation measures, and the cost-of-living note. If a figure is missing, the copied text says so instead of inventing one.

## p36 — Label the mortgage rate used by the payment calculator

On the mortgage payment calculator, anyone can now see what the stored rate actually is, including the term, whether it is fixed or variable, the source, and the date. If no published mortgage rate is stored for the chosen country, PriceMCP says so instead of using a policy rate or inventing a rate. The monthly figure remains an estimate, not a lender offer.

## p37 — Say when a country has no stored inflation figure

On a country page, anyone can now see a plain statement when no stored inflation figure is available, instead of an invented number. When a stored inflation figure is shown, the page still labels what it measures, and it keeps the source and date. The same missing-figure statement appears in the copied country figures.

## p38 — Say when a country has no stored cost-of-living figure

On the country list, anyone can now show only countries that have a stored cost-of-living figure. If a country has none, PriceMCP says plainly that no stored cost-of-living figure is available, instead of inventing one. When a figure is shown, it keeps the measure and year, its source, and the note that it is a national comparison, not a precise personal budget.

## p39 — Say when a country has no stored purchasing-power figure

On a country page, anyone can now see a plain statement when no stored purchasing-power figure is available for what one US dollar is worth there, instead of an invented number. When a stored figure is shown, the page keeps the measure and year, its source, and the note that it is not a precise personal budget. The same missing-figure statement appears in the copied country figures.

## p40 — Let people show only countries with a stored exchange rate

On the country list, anyone can now show only countries that have a stored exchange rate against the US dollar. If a country has none, PriceMCP says plainly that no stored exchange rate is available, instead of inventing one. When a rate is shown, it keeps its source and date.

## p41 — Say when a followed country has no stored cost-of-living figure

On the followed countries list, if a followed country has no stored cost-of-living figure, PriceMCP now says plainly that no stored cost-of-living figure is available instead of inventing one. When a figure is shown, it keeps the measure and year, its source, and the note that it is a national comparison, not a precise personal budget. The same missing-figure statement appears in the copied followed figures.

## p42 — Keep a country-list filter in a shared link

When someone shows only countries that have a stored published mortgage rate, a stored exchange rate against the US dollar, or a stored cost-of-living figure, they can now copy or share a link that opens the same filtered country list. Opening that link shows the same countries, and each shown figure still keeps its source, date, and what it measures. PriceMCP still does not invent a missing figure for a shared filtered list.

## p43 — Show the cost-of-living measure and year on the country list

On the country list, anyone can now see the measure and year used, and the source, next to each stored cost-of-living figure. That figure is a national comparison, not a precise personal budget. If a country has no stored cost-of-living figure, PriceMCP still says plainly that none is available instead of inventing one.

## p44 — Show which country-list filter a shared link opened

When someone opens a shared country-list link that keeps a filter for countries with a stored published mortgage rate, a stored exchange rate against the US dollar, or a stored cost-of-living figure, PriceMCP now shows which filter is selected. Each shown figure still keeps its source, date, and what it measures. PriceMCP still does not invent a missing figure for a shared filtered list.

## p45 — Let people clear a country-list filter opened from a shared link

When someone opens a shared country-list link that keeps a filter for countries with a stored published mortgage rate, a stored exchange rate against the US dollar, or a stored cost-of-living figure, they can now clear that filter and see every country again. Each shown figure still keeps its source, date, and what it measures. PriceMCP still does not invent a missing figure after the filter is cleared.

## p46 — Say when a shared country-list filter matches no countries

If someone opens a shared country-list link that keeps a filter matching no countries, PriceMCP now says plainly that none match. The visitor can clear that filter and see every country again. PriceMCP still does not invent a missing figure for an empty shared filtered list.

## p47 — Show how many countries match a shared country-list filter

When someone opens a shared country-list link that keeps a filter for countries with a stored published mortgage rate, a stored exchange rate against the US dollar, or a stored cost-of-living figure, PriceMCP now shows how many countries match. Each shown figure still keeps its source, date, and what it measures. If none match, PriceMCP still says so instead of inventing a missing figure.

## p48 — Show the inflation measure on the country list

On the country list, anyone can now see what each stored inflation figure measures, together with its source and date. If a country has no stored inflation figure, PriceMCP still says plainly that none is available instead of inventing one.

## redesign-1 — Bold consumer redesign

PriceMCP now opens as a brighter consumer app, leading with what $100 is worth in purchasing power around the world and putting convert, mortgage, inflation, and cost-of-living tools one tap away. Every figure still keeps its source, date, and label, and missing rates are still stated instead of invented.
