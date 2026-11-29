import * as backend from './backend.js';

const SOURCES = [
  ['WHO', 'https://www.who.int/search', 'query', 100, ['symptoms', 'health-education']],
  ['CDC', 'https://www.cdc.gov/search/', 'query', 98, ['symptoms', 'health-education']],
  ['MedlinePlus', 'https://medlineplus.gov/search.html', 'query', 97, ['medicine', 'prescription', 'symptoms', 'interaction', 'health-education']],
  ['NHS', 'https://www.nhs.uk/search/results', 'q', 96, ['medicine', 'prescription', 'symptoms', 'interaction']],
  ['FDA', 'https://www.fda.gov/search', 's', 96, ['medicine', 'prescription', 'interaction']],
  ['CDSCO', 'https://cdsco.gov.in/', null, 98, ['medicine', 'prescription', 'interaction']],
  ['NIH', 'https://www.nih.gov/health-information', null, 97, ['symptoms', 'health-education']],
  ['NCBI', 'https://www.ncbi.nlm.nih.gov/search/all/', 'term', 95, ['medicine', 'prescription', 'symptoms', 'interaction', 'health-education']],
];

function fallbackSources(query, queryType) {
  return SOURCES.filter(([, , , , types]) => types.includes(queryType)).slice(0, 5).map(([name, base, key, confidence]) => {
    const url = new URL(base);
    if (key) url.searchParams.set(key, String(query).slice(0, 100));
    return { name, title: `${name} official health information`, url: url.toString(), publicationDate: null, confidence, kind: 'official-library-search' };
  });
}

export async function getTrustedSources(query, queryType = 'health-education') {
  try {
    const params = new URLSearchParams({ q: String(query).slice(0, 120), type: queryType });
    const result = await backend.api(`/api/health/sources?${params}`, { auth: false });
    if (Array.isArray(result.sources) && result.sources.length) return result;
  } catch (error) {
    console.info('[health-sources] Online references unavailable; using official source search links.', error.message);
  }
  return { sources: fallbackSources(query, queryType), evidence: [], retrieval: 'official-library-search', confidence: 90 };
}
