// National Gallery of Art Open Data (CC0) title/artist search over lazy static shards.
// Shards are built by tools/build_nga_index.py from a pinned opendata commit.
export type StudioResult = {
  id: string; title: string; artist: string; source: string;
  sourceUrl: string; thumbnailUrl: string; imageUrl: string; credit: string;
};

type Row = [number, string, string, string, string]; // objectid,title,artist,iiif uuid,year
type Entry = { row: Row; t: string[]; tn: string; a: string[] };
type Shard = { entries: Entry[] };

const SHARDS = ['nga-paintings', 'nga-drawings', 'nga-prints'];
const IIIF = 'https://api.nga.gov/iiif/';
const MAX_RESULTS = 24;
const cache = new Map<string, Promise<Shard>>();

const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function base(): string {
  const b = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return b.endsWith('/') ? b : b + '/';
}

function loadShard(name: string, signal?: AbortSignal): Promise<Shard> {
  let p = cache.get(name);
  if (!p) {
    // Not tied to one caller's signal so a cancelled search doesn't poison the cache.
    p = fetch(`${base()}studio-search/${name}.json`)
      .then(r => { if (!r.ok) throw new Error(`NGA index ${name}: HTTP ${r.status}`); return r.json(); })
      .then((d: { rows: Row[] }) => ({
        entries: d.rows.map(row => {
          const tn = norm(row[1]);
          return { row, t: tn.split(' '), tn, a: norm(row[2]).split(' ') };
        }),
      }));
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return signal ? raceAbort(p, signal) : p;
}

function raceAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((res, rej) => {
    const onAbort = () => rej(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(v => { signal.removeEventListener('abort', onAbort); res(v); },
           e => { signal.removeEventListener('abort', onAbort); rej(e); });
  });
}

function score(e: Entry, q: string, qt: string[]): number {
  let s = 0;
  if (e.tn === q) s = 1000;
  else if (e.tn.startsWith(q + ' ')) s = 700;
  else if (` ${e.tn} `.includes(` ${q} `)) s = 500;
  let hit = 0;
  for (const w of qt) {
    if (e.t.includes(w)) hit += 3;
    else if (e.a.includes(w)) hit += 2;
    else if (w.length >= 3 && (e.t.some(x => x.startsWith(w)) || e.a.some(x => x.startsWith(w)))) hit += 1;
    else return 0; // every query token must match
  }
  return s + hit * 10 - Math.min(e.t.length, 30) * 0.1;
}

function toResult(r: Row): StudioResult {
  const [id, title, artist, uuid, year] = r;
  const iiif = IIIF + uuid;
  return {
    id: `nga:${id}`, title, artist, source: 'National Gallery of Art',
    sourceUrl: `https://www.nga.gov/collection/art-object-page.${id}.html`,
    thumbnailUrl: `${iiif}/full/!400,400/0/default.jpg`,
    imageUrl: `${iiif}/full/!1600,1600/0/default.jpg`,
    credit: `${artist}${year ? ` (${year})` : ''}, ${title}. National Gallery of Art, Washington, Open Access (CC0).`,
  };
}

export async function searchNga(query: string, signal?: AbortSignal): Promise<StudioResult[]> {
  const q = norm(query);
  if (!q) return [];
  const qt = q.split(' ');
  const found: { s: number; e: Entry }[] = [];
  for (const name of SHARDS) {
    const shard = await loadShard(name, signal);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    for (const e of shard.entries) {
      const s = score(e, q, qt);
      if (s > 0) found.push({ s: s + (name === 'nga-paintings' ? 5 : 0), e });
    }
    // Drawings/prints shards are only fetched when no phrase-level title match exists so far.
    if (found.some(f => f.s >= 500)) break;
    if (found.length >= MAX_RESULTS) break;
  }
  found.sort((a, b) => b.s - a.s || a.e.row[0] - b.e.row[0]);
  return found.slice(0, MAX_RESULTS).map(f => toResult(f.e.row));
}
