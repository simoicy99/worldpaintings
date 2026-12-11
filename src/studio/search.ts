/**
 * Studio search: type the name of a painting or picture, get reusable public
 * images that the browser can actually load into a WebGL texture.
 *
 * Providers (independent domains, keyless, CORS-enabled, browser-verified):
 *   - Art Institute of Chicago   (sources/aic.ts)     public-domain works, CC0 images
 *   - Wikimedia Commons          (sources/commons.ts) free-licensed rasters, very broad
 * plus two LOCAL sources that never depend on those domains:
 *   - recognized (sources/recognized.ts) self-hosted public-domain icons, exact/alias titles in many languages
 *   - National Gallery of Art    (sources/nga-index.ts) 37k-work static title index, lazy shards, CORS IIIF images
 *
 * Deliberately NOT offered although their APIs answer: the Metropolitan Museum
 * and Cleveland Museum of Art serve images with no CORS header (a cors-mode
 * <img> fails, a canvas would be tainted), and Met's only CORS-less sizes are a
 * 599px preview or an ~8 MB original. Their paintings are mostly on Commons.
 *
 * This module is imported lazily by the UI; it has no side effects on import.
 */
import { searchAic } from './sources/aic';
import { searchCommons } from './sources/commons';
import { searchNga } from './sources/nga-index';
import { searchRecognized } from './sources/recognized';
import { foldText, ProviderError } from './sources/text';

export type StudioResult = {
  id: string;
  title: string;
  artist: string;
  source: string;
  sourceUrl: string;
  thumbnailUrl: string;
  imageUrl: string;
  credit: string;
};

/**
 * Every provider failed (none answered). The UI should show `message` and
 * offer the upload option, which is always available: `uploadSuggested` is true.
 */
export class StudioSearchError extends Error {
  readonly uploadSuggested = true;
  constructor(
    message: string,
    readonly failures: ReadonlyArray<{ provider: string; reason: string }>,
  ) {
    super(message);
    this.name = 'StudioSearchError';
  }
}

const PROVIDER_TIMEOUT_MS = 7000;
/** After one provider has answered with results, others get this long to catch up. */
const GRACE_MS = 1500;
/** A strong local exact match is shown after this, remote domains permitting a quick extra answer. */
const STRONG_GRACE_MS = 700;
/** Local sources (same origin) are always waited for this long, however slow the remote ones are. */
const LOCAL_WAIT_MS = 3000;
const MAX_QUERY_CHARS = 100;
const MAX_RESULTS = 20;
const MAX_PER_SOURCE = 10;
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 30;
const BREAKER_FAILS = 2;
const BREAKER_COOLDOWN_MS = 20_000;

interface Provider {
  name: string;
  /** Local sources are same-origin: no breaker, never counted as "network unreachable". */
  local: boolean;
  /** Museum-grade records win ties and absorb Commons copies of the same work. */
  curated: boolean;
  run: (q: string, signal: AbortSignal, timeoutMs: number) => Promise<StudioResult[]>;
  fails: number;
  downUntil: number;
}

/** Same-origin icons: synchronous, cannot fail, never wait on a network. */
const runRecognized = async (q: string): Promise<StudioResult[]> => absolutize(searchRecognized(q));

/** Lazy static shards; bounded so a stalled fetch cannot hold the search open. */
async function runNga(q: string, signal: AbortSignal, timeoutMs: number): Promise<StudioResult[]> {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await searchNga(q, ctl.signal);
  } catch (e) {
    if (signal.aborted) throw new ProviderError('National Gallery of Art', 'aborted', true);
    if ((e as { name?: string })?.name === 'AbortError') throw new ProviderError('National Gallery of Art', 'the local index took too long to load');
    throw new ProviderError('National Gallery of Art', 'the local index could not be loaded');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
  }
}

const RECOGNIZED = 'Recognized works';
const providers: Provider[] = [
  { name: RECOGNIZED, local: true, curated: true, run: runRecognized, fails: 0, downUntil: 0 },
  { name: 'National Gallery of Art', local: true, curated: true, run: runNga, fails: 0, downUntil: 0 },
  { name: 'Art Institute of Chicago', local: false, curated: true, run: searchAic, fails: 0, downUntil: 0 },
  { name: 'Wikimedia Commons', local: false, curated: false, run: searchCommons, fails: 0, downUntil: 0 },
];
const remoteProviders = providers.filter((p) => !p.local);

/**
 * library.ts only fetches absolute https URLs, and the self-hosted icons are
 * referenced relative to the app's base: resolve them against the page.
 */
function absolutize(list: StudioResult[]): StudioResult[] {
  const root = typeof document !== 'undefined' ? document.baseURI : typeof location !== 'undefined' ? location.href : 'https://localhost/';
  const abs = (u: string) => {
    try { return new URL(u, root).href; } catch { return u; }
  };
  return list.map((r) => ({ ...r, thumbnailUrl: abs(r.thumbnailUrl), imageUrl: abs(r.imageUrl) }));
}

const abortError = () => new DOMException('Search superseded or cancelled', 'AbortError');

/** Plain-language category phrases the providers index under different words. */
export function expandQuery(q: string): string {
  const f = foldText(q);
  if (/^(japan|japanese)( (woodblock|wood block|ukiyo e))?( (art|images?))? (prints?|woodblocks?|woodcuts?)$/.test(f) || f === 'ukiyo e') {
    return 'Japanese woodblock print ukiyo-e';
  }
  return q;
}

// ---------------------------------------------------------------- ranking

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'de', 'la', 'le', 'der', 'die', 'das', 'von', 'van', 'by']);

function words(folded: string): string[] {
  return folded.split(' ').filter(Boolean);
}
function dropArticle(folded: string): string {
  return folded.replace(/^(the|a|an|le|la|les|el|der|die|das) /, '');
}
function hasPhrase(hay: string, needle: string): boolean {
  return needle.length > 0 && ` ${hay} `.includes(` ${needle} `);
}

/** Relevance of one result to the query; 0 means "does not match by title or artist". */
export function scoreResult(foldedQuery: string, r: Pick<StudioResult, 'title' | 'artist'>): number {
  const q = dropArticle(foldedQuery);
  const title = dropArticle(foldText(r.title));
  const artist = foldText(r.artist);
  const qWords = words(q);
  if (!qWords.length) return 0;
  const tWords = words(title);
  const hay = new Set([...tWords, ...words(artist)]);
  // Filler words ("the", "of", "with") never count towards a partial match.
  const key = qWords.filter((w) => !STOP.has(w));
  const need = key.length ? key : qWords;
  const matched = need.reduce((n, w) => {
    if (hay.has(w)) return n + 1;
    // The last word may still be being typed: a prefix of a real word counts a little.
    if (w === qWords[qWords.length - 1] && w.length >= 3 && [...hay].some((h) => h.startsWith(w))) return n + 0.6;
    return n;
  }, 0);

  let score: number;
  if (title === q) score = 100;
  else if (hasPhrase(title, q)) score = title.startsWith(`${q} `) ? 85 : 78;
  else if (artist === q) score = 62;
  else if (hasPhrase(artist, q)) score = 56;
  else if (need.every((w) => tWords.includes(w))) score = 66;
  else if (matched === need.length) score = 48;
  else {
    // Most of the meaningful words must be present: "Field" alone is not "Wheat Field with Cypresses".
    if (matched < Math.ceil(need.length * 0.66)) return 0;
    score = 30 * (matched / need.length);
  }
  // Prefer the work itself over longer descriptive file names.
  score -= Math.min(15, Math.max(0, tWords.length - qWords.length) * 0.8);
  return score;
}

function dedupeKey(r: StudioResult): string {
  const t = dropArticle(foldText(r.title));
  const a = words(foldText(r.artist)).pop() ?? '';
  return `${t}|${a === 'unknown' || a === 'artist' ? '' : a}`;
}
const titleOf = (r: StudioResult) => dropArticle(foldText(r.title));
const surname = (r: StudioResult) => {
  const a = words(foldText(r.artist)).pop() ?? '';
  return a === 'unknown' || a === 'artist' ? '' : a;
};

/**
 * Is the recognized hit there because the user typed its title (in any language)?
 * A hit that only matched the artist's full name ("leonardo da vinci") is a weak,
 * low-ranked suggestion; the first hit otherwise, and any further hit that also
 * matches by title, is strong and outranks every remote answer.
 */
function recognizedStrength(fq: string, list: StudioResult[]): boolean[] {
  return list.map((r, i) => {
    const artistOnly = hasPhrase(foldText(r.artist), fq) && !hasPhrase(titleOf(r), dropArticle(fq));
    return !artistOnly && (i === 0 || scoreResult(fq, r) > 0);
  });
}

/** Strong exact title/alias match from the self-hosted recognized source, if any. */
function hasStrongRecognized(query: string): boolean {
  const list = searchRecognized(query);
  return recognizedStrength(foldText(query), list).some(Boolean);
}

/**
 * Merge provider lists (index = `providers` index; local lists are first-class).
 * - Recognized hits are scored by the recognizer itself, since an alias ("La Joconde")
 *   shares no words with the canonical title, so title scoring would discard them.
 * - A strong recognized hit always leads; copies and derivatives follow.
 * - Only a Commons copy collapses into a museum record of the same title and artist;
 *   same-titled works from different museums or by different artists are all kept.
 */
export function rankResults(query: string, lists: StudioResult[][], subjectQuery = false): StudioResult[] {
  const fq = foldText(query);
  type Entry = { r: StudioResult; s: number; p: Provider };
  const entries: Entry[] = [];
  const topScore = lists.flatMap((l, li) => (providers[li]?.name === RECOGNIZED ? [] : l)).map((r) => scoreResult(fq, r)).sort((a, b) => b - a)[0] ?? 0;
  lists.forEach((list, li) => {
    const p = providers[li];
    if (!p) return;
    if (p.name === RECOGNIZED) {
      const strong = recognizedStrength(fq, list);
      list.forEach((r, i) => entries.push({ r, s: strong[i] ? 1000 - i * 5 : 40 - i, p }));
      return;
    }
    list.forEach((r, i) => {
      const base = scoreResult(fq, r);
      // Curated museum record first on a tie; earlier provider rank breaks near-ties.
      if (base > 0) entries.push({ r, s: base + (p.curated ? 2 : 0) - i * 0.15, p });
      // The local index already required every query token to match (title, artist, or a
      // typed prefix), so a hit it returns is relevant even when title scoring says 0.
      else if (p.local) entries.push({ r, s: 25 - i * 0.3, p });
      // A subject query ("Japan prints") matches descriptions, not titles. When nothing
      // matched by title, keep what the provider itself ranked first, interleaved.
      else if (subjectQuery && topScore < 56 && words(fq).filter((w) => !STOP.has(w)).length >= 2 && i < 8) {
        entries.push({ r, s: 20 - i * 0.5 + (p.curated ? 0.25 : 0), p });
      }
    });
  });

  // Curated-record keys: a Commons file of the same work adds nothing.
  const curatedKeys = new Set(entries.filter((e) => e.p.curated).map((e) => dedupeKey(e.r)));
  // The recognized icon stands for its work whoever else lists it: also drop same-title
  // records with an unknown artist (a homonym by a named, different artist stays).
  const recognizedTitles = entries.filter((e) => e.p.name === RECOGNIZED && e.s >= 900).map((e) => ({ t: titleOf(e.r), a: surname(e.r) }));
  const best = new Map<string, Entry>();
  for (const e of entries) {
    if (e.p.name !== RECOGNIZED) {
      const k = dedupeKey(e.r);
      if (!e.p.curated && curatedKeys.has(k)) continue;
      if (recognizedTitles.some((c) => c.t === titleOf(e.r) && (surname(e.r) === '' || surname(e.r) === c.a)) && e.s < 900) {
        if (e.p.curated || e.p.name === 'Wikimedia Commons') continue;
      }
    }
    // Identity is the provider's own id, so homonyms from different records survive.
    const key = `${e.r.source}\u0000${e.r.id}`;
    const prev = best.get(key);
    if (!prev || e.s > prev.s) best.set(key, e);
  }
  const sorted = [...best.values()].sort((a, b) => b.s - a.s || a.r.title.localeCompare(b.r.title));
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const out: StudioResult[] = [];
  for (const { r } of sorted) {
    if (seen.has(r.imageUrl) || seen.has(r.sourceUrl)) continue;
    const n = counts.get(r.source) ?? 0;
    if (n >= MAX_PER_SOURCE) continue;
    counts.set(r.source, n + 1);
    seen.add(r.imageUrl);
    seen.add(r.sourceUrl);
    out.push(r);
    if (out.length >= MAX_RESULTS) break;
  }
  return out;
}

// ------------------------------------------------------------ orchestration

/** `lists[i]` belongs to `providers[i]` (empty if it failed or was cut short), whatever order they answered in. */
interface Outcome {
  lists: StudioResult[][];
  failures: { provider: string; reason: string }[];
  /** Remote providers that answered (even with nothing). Local sources do not count as "network works". */
  remoteAnswered: number;
  slow: string[];
}

/**
 * Run providers in parallel. Local (same-origin) sources are always given LOCAL_WAIT_MS
 * and never depend on the remote ones; once something has answered with results the
 * rest get a short grace (shorter when a strong exact recognized title is already in hand).
 */
function gather(q: string, signal: AbortSignal, strong: boolean): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const outcome: Outcome = { lists: providers.map(() => []), failures: [], remoteAnswered: 0, slow: [] };
    const answeredIdx = new Set<number>();
    const controllers: AbortController[] = [];
    const started = Date.now();
    let pending = 0;
    let localPending = 0;
    let finished = false;
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let graceAt = 0;

    const cleanup = () => {
      finished = true;
      clearTimeout(graceTimer);
      signal.removeEventListener('abort', onAbort);
      controllers.forEach((c) => c.abort());
    };
    const finish = () => {
      if (finished) return;
      providers.forEach((p, i) => {
        if (!answeredIdx.has(i) && !outcome.failures.some((f) => f.provider === p.name)) outcome.slow.push(p.name);
      });
      cleanup();
      resolve(outcome);
    };
    const onAbort = () => {
      if (finished) return;
      cleanup();
      reject(abortError());
    };
    // Grace over: stop unless a same-origin source is still working within its own allowance.
    const graceOver = () => {
      if (finished) return;
      const wait = started + LOCAL_WAIT_MS - Date.now();
      if (localPending > 0 && wait > 0) graceTimer = setTimeout(graceOver, wait);
      else finish();
    };
    const armGrace = (list: StudioResult[], p: Provider) => {
      if (!list.length || pending <= 1) return;
      const remoteHit = !p.local;
      const ms = strong ? STRONG_GRACE_MS : remoteHit ? GRACE_MS : LOCAL_WAIT_MS;
      const at = Date.now() + ms;
      if (graceTimer && at >= graceAt) return;
      clearTimeout(graceTimer);
      graceAt = at;
      graceTimer = setTimeout(graceOver, ms);
    };
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort, { once: true });

    const now = Date.now();
    // A cooldown only protects a dead API from hammering while another provider can serve;
    // when every remote provider is cooling down, a retry must actually try the network.
    const allDown = remoteProviders.every((p) => p.downUntil > now);
    for (const [pi, p] of providers.entries()) {
      if (!p.local && p.downUntil > now && !allDown) {
        outcome.failures.push({ provider: p.name, reason: 'did not answer a moment ago, skipped for now' });
        continue;
      }
      const ctl = new AbortController();
      controllers.push(ctl);
      pending++;
      if (p.local) localPending++;
      p.run(q, ctl.signal, PROVIDER_TIMEOUT_MS).then(
        (list) => {
          if (finished) return;
          p.fails = 0;
          if (!p.local) outcome.remoteAnswered++;
          answeredIdx.add(pi);
          outcome.lists[pi] = list;
          armGrace(list, p);
        },
        (e: unknown) => {
          if (finished) return;
          if (e instanceof ProviderError && e.aborted) return;
          if (!p.local && ++p.fails >= BREAKER_FAILS) p.downUntil = Date.now() + BREAKER_COOLDOWN_MS;
          outcome.failures.push({ provider: p.name, reason: e instanceof Error ? e.message : 'failed' });
        },
      ).finally(() => {
        if (p.local) localPending--;
        if (--pending === 0) finish();
      });
    }
    if (pending === 0) finish();
  });
}

const cache = new Map<string, { at: number; results: StudioResult[] }>();
let latest: AbortController | null = null;
let lastNotes: string[] = [];

/**
 * Why the most recent search was partial, e.g. "Wikimedia Commons: took too long to answer".
 * Empty when every provider answered. Show it as a quiet hint next to the results.
 */
export function lastSearchNotes(): readonly string[] {
  return lastNotes;
}

function failureMessage(failures: Outcome['failures']): string {
  const names = remoteProviders.map((p) => p.name).join(' or ');
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return offline
    ? 'You appear to be offline. Only the built-in list of famous paintings and the National Gallery index could be searched, and nothing matched. Upload your own image instead, or reconnect and try again.'
    : `Nothing matched in the built-in list, and the picture search could not reach ${names}${failures.length ? ` (${[...new Set(failures.map((f) => f.reason))].join('; ')})` : ''}. ` +
      'Check your connection and try again, or upload your own image instead.';
}

/**
 * Search public, reusable artworks by title or artist.
 *
 * - Empty / one-character queries return [] without any network call.
 * - A newer call supersedes an older one still in flight: the older promise
 *   rejects with an AbortError (so out-of-order replies can never reach the UI),
 *   as does aborting `signal`.
 * - Resolves with whatever providers answered; if *none* did it rejects with a
 *   `StudioSearchError` (readable `message`, `uploadSuggested`).
 * - Results are cached for ten minutes; a failing provider is skipped for 20s
 *   after two consecutive errors so a dead API is not hammered.
 */
export async function searchArtworks(query: string, signal?: AbortSignal): Promise<StudioResult[]> {
  const q = (typeof query === 'string' ? query : '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_CHARS);
  const folded = foldText(q);
  if (folded.length < 2) return [];
  if (signal?.aborted) throw abortError();

  const hit = cache.get(folded);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    lastNotes = [];
    return hit.results.map((r) => ({ ...r }));
  }

  latest?.abort();
  const ctl = new AbortController();
  latest = ctl;
  const onCallerAbort = () => ctl.abort();
  signal?.addEventListener('abort', onCallerAbort, { once: true });
  try {
    const strong = hasStrongRecognized(q);
    const outcome = await gather(expandQuery(q), ctl.signal, strong);
    if (ctl.signal.aborted) throw abortError();
    const results = rankResults(q, outcome.lists, expandQuery(q) !== q);
    // Only when no source of any kind produced a picture and the network never answered.
    if (results.length === 0 && outcome.remoteAnswered === 0) {
      throw new StudioSearchError(failureMessage(outcome.failures), outcome.failures);
    }
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    lastNotes = [
      ...(offline ? ['No network connection: showing built-in matches only'] : []),
      ...outcome.failures.filter((f) => !offline || !remoteProviders.some((p) => p.name === f.provider)).map((f) => `${f.provider}: ${f.reason}`),
      ...outcome.slow.map((n) => `${n}: skipped, it answered too slowly`),
    ];
    // Only cache complete answers: a provider that failed or was cut short may have had more.
    if (lastNotes.length === 0) {
      cache.set(folded, { at: Date.now(), results });
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
    }
    return results.map((r) => ({ ...r }));
  } finally {
    signal?.removeEventListener('abort', onCallerAbort);
    if (latest === ctl) latest = null;
  }
}

let debounceCtl: AbortController | null = null;

/**
 * Typing-friendly wrapper: waits `delayMs` of quiet before calling the network,
 * and a newer call (or an abort) cancels the wait. Rejects with AbortError when cancelled.
 */
export async function searchArtworksDebounced(query: string, signal?: AbortSignal, delayMs = 300): Promise<StudioResult[]> {
  debounceCtl?.abort();
  const mine = new AbortController();
  debounceCtl = mine;
  const onAbort = () => mine.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    await new Promise<void>((resolve, reject) => {
      if (mine.signal.aborted) return reject(abortError());
      const t = setTimeout(resolve, delayMs);
      mine.signal.addEventListener('abort', () => { clearTimeout(t); reject(abortError()); }, { once: true });
    });
    return await searchArtworks(query, mine.signal);
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (debounceCtl === mine) debounceCtl = null;
  }
}

/** True for the AbortError a superseded or cancelled search rejects with: ignore it in the UI. */
export function isSearchAbort(e: unknown): boolean {
  return (e as { name?: string } | null)?.name === 'AbortError';
}

/**
 * Load a result's image the way a WebGL texture needs it: cors-mode, no
 * referrer (the Art Institute's image host refuses localhost referrers).
 * Resolves only if the browser really loaded it with CORS approval, so a
 * successful load is safe to upload to a texture. Use `which: 'thumbnail'`
 * for the grid and `'image'` for the world source.
 */
export function loadResultImage(
  r: Pick<StudioResult, 'thumbnailUrl' | 'imageUrl'>,
  which: 'thumbnail' | 'image' = 'image',
  signal?: AbortSignal,
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    const done = () => signal?.removeEventListener('abort', onAbort);
    const onAbort = () => { img.src = ''; done(); reject(abortError()); };
    signal?.addEventListener('abort', onAbort, { once: true });
    img.onload = () => { done(); resolve(img); };
    img.onerror = () => { done(); reject(new Error('This image could not be loaded from its source. Try another result or upload your own.')); };
    img.src = which === 'thumbnail' ? r.thumbnailUrl : r.imageUrl;
  });
}
