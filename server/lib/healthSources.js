const CONFIDENCE = { WHO: 100, CDC: 98, NIH: 97, FDA: 96, PubMed: 95, 'Internal Medicine Library': 90, 'MedlinePlus': 97, NHS: 96, CDSCO: 98, NCBI: 95, 'Mayo Clinic': 94 };
const cache = new Map();
const TRUSTED_DOMAINS = ['who.int', 'cdc.gov', 'medlineplus.gov', 'nhs.uk', 'fda.gov', 'cdsco.gov.in', 'nih.gov', 'mayoclinic.org', 'ncbi.nlm.nih.gov'];
let eutilsQueue = Promise.resolve();
let lastEutilsRequestAt = 0;

export function isTrustedHealthUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && TRUSTED_DOMAINS.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch { return false; }
}

const providers = [
  { name: 'WHO', base: 'https://www.who.int/search', key: 'query', audiences: ['symptoms', 'health-education'] },
  { name: 'CDC', base: 'https://www.cdc.gov/search/', key: 'query', audiences: ['symptoms', 'health-education'] },
  { name: 'MedlinePlus', base: 'https://medlineplus.gov/search.html', key: 'query', audiences: ['medicine', 'prescription', 'symptoms', 'health-education'] },
  { name: 'NHS', base: 'https://www.nhs.uk/search/results', key: 'q', audiences: ['medicine', 'prescription', 'symptoms'] },
  { name: 'FDA', base: 'https://www.fda.gov/search', key: 's', audiences: ['medicine', 'prescription', 'interaction'] },
  { name: 'CDSCO', base: 'https://cdsco.gov.in/', key: null, audiences: ['medicine', 'prescription', 'interaction'] },
  { name: 'NIH', base: 'https://www.nih.gov/health-information', key: null, audiences: ['symptoms', 'health-education'] },
  { name: 'Mayo Clinic', base: 'https://www.mayoclinic.org/search/search-results', key: 'q', audiences: ['symptoms', 'health-education'] },
  { name: 'NCBI', base: 'https://www.ncbi.nlm.nih.gov/search/all/', key: 'term', audiences: ['medicine', 'prescription', 'interaction', 'symptoms', 'health-education'] },
];

function textOnly(xml) {
  return String(xml || '').replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/\s+/g, ' ').trim();
}

function sourceUrl(provider, query) {
  if (!provider.key) return provider.base;
  const url = new URL(provider.base);
  url.searchParams.set(provider.key, query.slice(0, 100));
  return url.toString();
}

function queuedEutilsFetch(url, options, fetchImpl) {
  const request = eutilsQueue.then(async () => {
    const delay = Math.max(0, 400 - (Date.now() - lastEutilsRequestAt));
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    lastEutilsRequestAt = Date.now();
    return fetchImpl(url, options);
  });
  eutilsQueue = request.catch(() => {});
  return request;
}

async function searchPubMed(query, fetchImpl, email) {
  const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
  const searchUrl = new URL('esearch.fcgi', base);
  const searchParams = new URLSearchParams({ db: 'pubmed', term: query.slice(0, 120), retmax: '3', retmode: 'json', tool: 'MediGuideAI' });
  if (email) searchParams.set('email', email);
  searchUrl.search = searchParams;
  const search = await queuedEutilsFetch(searchUrl, { signal: AbortSignal.timeout(2200), headers: { 'User-Agent': 'MediGuideAI/1.0 (health information references)' } }, fetchImpl);
  if (!search.ok) throw new Error(`PubMed search returned HTTP ${search.status}`);
  const ids = (await search.json())?.esearchresult?.idlist || [];
  if (!ids.length) return [];
  const fetchUrl = new URL('efetch.fcgi', base);
  const fetchParams = new URLSearchParams({ db: 'pubmed', id: ids.join(','), retmode: 'xml', tool: 'MediGuideAI' });
  if (email) fetchParams.set('email', email);
  fetchUrl.search = fetchParams;
  const response = await queuedEutilsFetch(fetchUrl, { signal: AbortSignal.timeout(2200), headers: { 'User-Agent': 'MediGuideAI/1.0 (health information references)' } }, fetchImpl);
  if (!response.ok) throw new Error(`PubMed article lookup returned HTTP ${response.status}`);
  const xml = await response.text();
  return [...xml.matchAll(/<PubmedArticle>([\s\S]*?)<\/PubmedArticle>/g)].map(([, article]) => {
    const pmid = article.match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1];
    const title = textOnly(article.match(/<ArticleTitle>([\s\S]*?)<\/ArticleTitle>/)?.[1]);
    const pubDate = textOnly(article.match(/<PubDate>([\s\S]*?)<\/PubDate>/)?.[1]);
    const abstract = [...article.matchAll(/<AbstractText(?:[^>]*)>([\s\S]*?)<\/AbstractText>/g)]
      .map(([, part]) => textOnly(part)).filter(Boolean).join(' ').slice(0, 1800);
    if (!pmid || !title) return null;
    return {
      name: 'PubMed', title, url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      publicationDate: pubDate || null, confidence: CONFIDENCE.PubMed, abstract,
    };
  }).filter(Boolean);
}

/** Uses NCBI E-utilities when reachable and otherwise returns only official-library search links. */
export async function getTrustedHealthSources(query, { fetchImpl = fetch, queryType = 'health-education', email = '' } = {}) {
  const cleanQuery = String(query || '').replace(/[\r\n\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  const key = `${queryType}:${cleanQuery.toLowerCase()}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  let articles = [];
  let retrieval = 'official-library-search';
  try { articles = await searchPubMed(cleanQuery, fetchImpl, email); retrieval = articles.length ? 'pubmed-search' : retrieval; }
  catch (error) { console.warn('[health-sources] PubMed lookup unavailable:', error.message); }

  const official = providers.filter((provider) => provider.audiences.includes(queryType)).slice(0, 5).map((provider) => ({
    name: provider.name, title: `${provider.name} search for “${cleanQuery || 'health information'}”`,
    url: sourceUrl(provider, cleanQuery), publicationDate: null, confidence: CONFIDENCE[provider.name],
    kind: 'official-library-search',
  }));
  const value = { sources: [...articles.map(({ abstract, ...source }) => ({ ...source, kind: 'pubmed-article' })), ...official],
    evidence: articles.map(({ name, title, publicationDate, abstract }) => ({ name, title, publicationDate, abstract })),
    retrieval, confidence: articles.length ? 95 : 90 };
  cache.set(key, { value, expiresAt: Date.now() + 5 * 60_000 });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return value;
}

export { CONFIDENCE };
