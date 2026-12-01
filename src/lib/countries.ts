/** The country and state lists for address questions, and which country the visitor is in. Both are fetched once, only when asked for. */

export interface Country {
  name: string;
  /** Two letters, e.g. "IN". */
  code: string;
  /** States, provinces or territories. */
  regions: string[];
}

let countries: Promise<Country[]> | undefined;

// A few hundred kilobytes, so it is loaded only on a page that shows an address question.
export const loadCountries = (): Promise<Country[]> =>
  (countries ??= import('country-region-data/data.json').then(({ default: data }) =>
    data.map((c) => ({ name: c.countryName, code: c.countryShortCode, regions: c.regions.map((r) => r.name) })),
  ));

let visitor: Promise<string> | undefined;

/** The visitor's country code, or '' when it cannot be told. */
export const visitorCountry = (): Promise<string> =>
  (visitor ??= fetch('/api/geo')
    .then((r) => (r.ok ? r.json() : null))
    .then((body) => (typeof body?.country === 'string' ? body.country : ''))
    .catch(() => ''));
