/**
 * The collection: the worlds made here, the works supplied as data in
 * src/catalog-additions.json, and one credited external benchmark. This module
 * has no WebGL or three.js dependency so the gallery stays light; scenes are
 * loaded on demand by src/world.ts.
 */
import additionsJson from './catalog-additions.json';
import collectionJson from './collection.json';

/** Worlds authored in this repo, in gallery order: two landscapes and a portrait first. */
export const CORE_WORLD_IDS = ['paris', 'bedroom', 'vermeer', 'hiroshige', 'giverny'] as const;
export type CoreWorldId = (typeof CORE_WORLD_IDS)[number];

declare const addedWorldBrand: unique symbol;
/** An id from src/catalog-additions.json, only obtainable through validation (`isWorldId`). */
export type AddedWorldId = string & { readonly [addedWorldBrand]: true };
/** Any work in the gallery: a core world or a validated addition. */
export type WorldId = CoreWorldId | AddedWorldId;

export interface SourceLink {
  label: string;
  href: string;
  /** Short qualifier shown after the link. */
  detail?: string;
}

interface Searchable {
  title: string;
  /** Other titles, translations and diacritic-free spellings. Searchable only. */
  aliases: string[];
  artist: string;
  date: string;
  museum: string;
  /** Museum abbreviation, object ID and accession number. Searchable. */
  museumIds: string[];
  /** Places, series and abbreviations. Searchable only. */
  keywords: string[];
}

export interface WorldEntry extends Searchable {
  kind: 'world';
  id: WorldId;
  /** One sentence about the painting, shown under the gallery image. */
  description: string;
  /** Medium, as the museum gives it. */
  medium: string;
  /** Credit line and accession number, as the museum gives them. */
  credit: string;
  /** Museum object page. */
  href: string;
  /** Pixel size of art/<id>/original.jpg, the fitted source (reserves layout before load). */
  size: [number, number];
  /** Optional uncropped museum sheet, reachable from the source credits. */
  sheet?: string;
  /** Further sources (studies etc.). */
  links?: SourceLink[];
  /** How the world relates to the painting. */
  note: string;
}

export interface ExternalEntry extends Searchable {
  kind: 'external';
  id: string;
  /** Who made and hosts the world. */
  worldBy: string;
  href: string;
}

export type CatalogEntry = WorldEntry | ExternalEntry;

const BEYOND = 'Inside the frame the world follows the painting. What lies beyond the frame is imagined.';

const coreWorlds: Array<WorldEntry & { id: CoreWorldId }> = [
  {
    kind: 'world',
    id: 'paris',
    title: 'Paris Street; Rainy Day',
    aliases: ['Rue de Paris, temps de pluie', 'Paris Street, Rainy Day', 'Paris, a Rainy Day', 'Rainy Day'],
    artist: 'Gustave Caillebotte',
    date: '1877',
    museum: 'The Art Institute of Chicago',
    museumIds: ['AIC', 'AIC 20684', '20684', '1964.336'],
    keywords: ['Art Institute', 'Chicago', 'Saint-Lazare', 'umbrella', 'France'],
    description: 'A wet crossroads by the Gare Saint-Lazare, a couple sharing one umbrella.',
    medium: 'Oil on canvas, 212.2 × 276.2 cm',
    credit: 'Charles H. and Mary F. S. Worcester Collection, 1964.336',
    href: 'https://www.artic.edu/artworks/20684',
    size: [1686, 1309],
    links: [
      { label: 'Study for Paris Street; Rainy Day', href: 'https://www.artic.edu/artworks/210484', detail: 'graphite, 1877, 2011.420' },
    ],
    note: 'Inside the frame the world follows the painting and Caillebotte’s perspective study. The streets beyond the frame are imagined.',
  },
  {
    kind: 'world',
    id: 'bedroom',
    title: 'The Bedroom',
    aliases: ['La Chambre à coucher', 'De slaapkamer', 'Bedroom in Arles', 'Bedroom at Arles', 'Vincent’s Bedroom'],
    artist: 'Vincent van Gogh',
    date: '1889',
    museum: 'The Art Institute of Chicago',
    museumIds: ['AIC', 'AIC 28560', '28560', '1926.417'],
    keywords: ['Art Institute', 'Chicago', 'Arles', 'Yellow House', 'Saint-Rémy', 'Van Gogh'],
    description: 'Van Gogh’s room in the Yellow House at Arles, in the second of his three versions.',
    medium: 'Oil on canvas',
    credit: 'Helen Birch Bartlett Memorial Collection, 1926.417',
    href: 'https://www.artic.edu/artworks/28560/the-bedroom',
    size: [1686, 1320],
    note: BEYOND,
  },
  {
    kind: 'world',
    id: 'vermeer',
    title: 'Young Woman with a Water Pitcher',
    aliases: ['Woman with a Water Jug', 'Young Woman with a Water Jug', 'Water Pitcher'],
    artist: 'Johannes Vermeer',
    date: 'ca. 1662',
    museum: 'The Metropolitan Museum of Art',
    museumIds: ['Met', 'Met 437881', '437881', '89.15.21'],
    keywords: ['Metropolitan', 'New York', 'Delft', 'Dutch'],
    description: 'Daylight through a half-open casement falls on a pitcher and basin, a jewellery box and a map on the wall.',
    medium: 'Oil on canvas',
    credit: 'Marquand Collection, Gift of Henry G. Marquand, 1889, 89.15.21',
    href: 'https://www.metmuseum.org/art/collection/search/437881',
    size: [1467, 1650],
    note: BEYOND,
  },
  {
    kind: 'world',
    id: 'hiroshige',
    title: 'Sudden Shower over Shin-Ōhashi Bridge and Atake',
    aliases: ['Sudden Shower over Shin-Ohashi Bridge and Atake', 'Ohashi Atake no yudachi', 'Ōhashi Atake no yūdachi', 'Sudden Shower', 'Shin Ohashi', 'Ohashi', 'Atake'],
    artist: 'Utagawa Hiroshige',
    date: '1857',
    museum: 'The Metropolitan Museum of Art',
    museumIds: ['Met', 'Met 37386', '37386', 'JP3174'],
    keywords: ['One Hundred Famous Views of Edo', 'Edo', 'Tokyo', 'Sumida', 'ukiyo-e', 'woodblock', 'Japan', 'Ando Hiroshige', 'rain'],
    description: 'Slanting rain over the Sumida as figures hurry across the bridge; from One Hundred Famous Views of Edo.',
    medium: 'Woodblock print; ink and color on paper',
    credit: 'Gift of Mr. and Mrs. A. I. Sherr, 1956, JP3174',
    href: 'https://www.metmuseum.org/art/collection/search/37386',
    size: [1075, 1650],
    sheet: 'art/hiroshige/sheet.jpg',
    note: BEYOND,
  },
  {
    kind: 'world',
    id: 'giverny',
    title: 'The Japanese Footbridge',
    aliases: ['Le Pont japonais', 'Japanese Footbridge', 'Bridge over a Pond of Water Lilies', 'Water Lilies'],
    artist: 'Claude Monet',
    date: '1899',
    museum: 'National Gallery of Art, Washington',
    museumIds: ['NGA', 'NGA 74796', '74796', '1992.9.1'],
    keywords: ['National Gallery', 'Washington', 'Giverny', 'water lily', 'pond', 'France'],
    description: 'The arched footbridge over the water-lily pond in Monet’s garden at Giverny.',
    medium: 'Oil on canvas',
    credit: 'Gift of Victoria Nebeker Coberly, in memory of her son John W. Mudd, and Walter H. and Leonore Annenberg, 1992.9.1',
    href: 'https://www.nga.gov/artworks/74796-japanese-footbridge',
    size: [1600, 1290],
    note: BEYOND,
  },
];

export const external: ExternalEntry[] = [
  {
    kind: 'external',
    id: 'starry-night',
    title: 'The Starry Night',
    aliases: ['De sterrennacht', 'La Nuit étoilée', 'Starry Night'],
    artist: 'Vincent van Gogh',
    date: '1889',
    museum: 'The Museum of Modern Art, New York',
    museumIds: ['MoMA', 'MoMA 79802', '79802'],
    keywords: ['New York', 'benchmark', 'Rockeymen', 'Van Gogh'],
    worldBy: 'Rockeymen',
    href: 'https://painting3d.rockeymen.xyz/starry-night/?lang=en',
  },
];

// ---------------------------------------------------------------- additions

/** Lower-case slug, also the folder name under public/art/. */
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * Validates one row of src/catalog-additions.json. The file is supplied as
 * data ({id, title, aliases, artist, date, museum, museumIds, keywords,
 * description, medium, credit, href, size, note}[]), so nothing about it is
 * trusted at type level: a malformed row is reported and left out rather than
 * breaking the gallery.
 */
function parseAddition(row: unknown, index: number, taken: Set<string>, source: string): WorldEntry | null {
  const problems: string[] = [];
  const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
  const id = r.id;
  if (!isString(id) || !ID_PATTERN.test(id)) problems.push('id must be a lower-case slug');
  else if (taken.has(id)) problems.push(`id "${id}" is already in the catalogue`);
  for (const key of ['title', 'artist', 'date', 'museum', 'description', 'medium', 'credit'] as const) {
    if (!isString(r[key])) problems.push(`${key} must be a non-empty string`);
  }
  for (const key of ['aliases', 'museumIds', 'keywords'] as const) {
    if (r[key] !== undefined && !isStringList(r[key])) problems.push(`${key} must be a list of strings`);
  }
  if (!isString(r.href) || !/^https:\/\//.test(r.href)) problems.push('href must be an https museum link');
  const size = r.size;
  const sizeOk = Array.isArray(size) && size.length === 2 && size.every((n) => Number.isInteger(n) && (n as number) > 0);
  if (!sizeOk) problems.push('size must be [width, height] in pixels');
  if (r.note !== undefined && !isString(r.note)) problems.push('note must be a string');
  if (problems.length > 0) {
    console.error(`${source} row ${index} (${String(r.id)}) left out: ${problems.join('; ')}.`);
    return null;
  }
  const list = (value: unknown): string[] => (isStringList(value) ? value : []);
  return {
    kind: 'world',
    id: id as AddedWorldId,
    title: r.title as string,
    aliases: list(r.aliases),
    artist: r.artist as string,
    date: r.date as string,
    museum: r.museum as string,
    museumIds: list(r.museumIds),
    keywords: list(r.keywords),
    description: r.description as string,
    medium: r.medium as string,
    credit: r.credit as string,
    href: r.href as string,
    size: [...(size as [number, number])],
    note: isString(r.note) ? r.note : BEYOND,
  };
}

type Row = Record<string, unknown>;

/** Validates each row with parseAddition; `taken` is shared across files so every id stays distinct. */
function parseAdditions(data: unknown, source: string, taken: Set<string>, rowOf: (row: unknown, index: number) => Row | null = (row) => row as Row): WorldEntry[] {
  if (!Array.isArray(data)) {
    console.error(`${source} must be an array; no entries loaded.`);
    return [];
  }
  const out: WorldEntry[] = [];
  data.forEach((raw, i) => {
    const row = rowOf(raw, i);
    const entry = row ? parseAddition(row, i, taken, source) : null;
    if (entry) {
      taken.add(entry.id);
      out.push(entry);
    }
  });
  return out;
}

// ---------------------------------------------------------------- NGA studies

/** Groups of the NGA studies in src/collection.json; each is also a search keyword. */
const STUDY_GROUPS: readonly string[] = ['garden', 'seine', 'streets', 'woods', 'hills', 'coast', 'canals', 'evening', 'country', 'water'];
const NGA_MUSEUM = 'National Gallery of Art, Washington';
const STUDY_NOTE = 'A 3D study built automatically from this single museum image: its depth was estimated ahead of time, and the sides the picture does not show are inferred.';

/** Checks the NGA-only fields of one src/collection.json record and maps it to an additions row; null leaves it out. */
function fromCollectionRecord(raw: unknown, index: number): Row | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Row;
  const problems: string[] = [];
  const objectid = r.objectid;
  if (!Number.isInteger(objectid) || (objectid as number) <= 0) problems.push('objectid must be a positive integer');
  else if (r.id !== `nga-${objectid}`) problems.push(`id must be nga-${objectid}`);
  if (typeof r.group !== 'string' || !STUDY_GROUPS.includes(r.group)) problems.push(`group must be one of ${STUDY_GROUPS.join(', ')}`);
  if (r.openaccess !== true) problems.push('openaccess must be true');
  if (!isString(r.accession)) problems.push('accession must be a non-empty string');
  if (!/^[0-9a-f]{64}$/.test(String(r.sha256))) problems.push('sha256 must be a hex digest');
  if (!Number.isInteger(r.bytes) || (r.bytes as number) <= 0) problems.push('bytes must be a positive integer');
  if (problems.length > 0) {
    console.error(`src/collection.json row ${index} (${String(r.id)}) left out: ${problems.join('; ')}.`);
    return null;
  }
  const medium = String(r.medium);
  return {
    id: r.id,
    title: r.title,
    aliases: [],
    artist: r.artist,
    date: r.date === '' ? 'Undated' : r.date,
    museum: NGA_MUSEUM,
    museumIds: ['NGA', `NGA ${objectid}`, String(objectid), r.accession],
    keywords: ['Open studies', r.group, r.credit],
    description: `${medium.charAt(0).toUpperCase()}${medium.slice(1)}, ${NGA_MUSEUM}.`,
    medium: r.medium,
    credit: r.credit,
    href: r.href,
    size: r.size,
    note: STUDY_NOTE,
  };
}

// ---------------------------------------------------------------- the catalogue

const taken = new Set<string>(CORE_WORLD_IDS);
const additions = parseAdditions(additionsJson as unknown, 'src/catalog-additions.json', taken);
const studies = parseAdditions(collectionJson as unknown, 'src/collection.json', taken, fromCollectionRecord);
const studyIds = new Set<string>(studies.map((w) => w.id));

/** Every work in gallery order: the core worlds, the additions in file order, then the NGA studies. */
export const worlds: readonly WorldEntry[] = [...coreWorlds, ...additions, ...studies];
export const WORLD_IDS: readonly WorldId[] = worlds.map((w) => w.id);
const byId = new Map<string, WorldEntry>(worlds.map((w) => [w.id, w]));

export const catalog: readonly CatalogEntry[] = [...worlds, ...external];

export function isWorldId(value: string | null): value is WorldId {
  return value !== null && byId.has(value);
}

/** True only for an NGA study registered from src/collection.json, by exact id. */
export function isStudy(id: string): boolean {
  return studyIds.has(id);
}

/**
 * Reads a ?world= value: exact ids, plus the same id in another case or with
 * stray whitespace (old hand-typed links). Unknown values give null.
 */
export function parseWorldId(value: string | null): WorldId | null {
  if (value === null) return null;
  if (isWorldId(value)) return value;
  const tidy = value.trim().toLowerCase();
  return isWorldId(tidy) ? tidy : null;
}

export function worldEntry(id: WorldId): WorldEntry {
  const entry = byId.get(id);
  if (!entry) throw new Error(`No catalog entry for world "${id}".`);
  return entry;
}

/** Distinct artists across the catalogue, alphabetical, with how many works each has. */
export function artistIndex(entries: readonly CatalogEntry[] = catalog): Array<{ artist: string; count: number }> {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.artist, (counts.get(entry.artist) ?? 0) + 1);
  return [...counts]
    .map(([artist, count]) => ({ artist, count }))
    .sort((a, b) => fold(a.artist).localeCompare(fold(b.artist)));
}

/** Public-root-relative asset paths for a world. */
export function artPath(id: WorldId, file: 'original.jpg' | 'thumb.webp'): string {
  return `${import.meta.env.BASE_URL}art/${id}/${file}`;
}

export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function haystack(entry: CatalogEntry): string {
  const extra = entry.kind === 'external' ? [entry.worldBy] : [];
  return fold([entry.title, ...entry.aliases, entry.artist, entry.date, entry.museum, ...entry.museumIds, ...entry.keywords, ...extra].join(' '));
}

/**
 * Every word of the query must appear in the title, an alias, the artist, the
 * date, the museum, an object or accession number, or a keyword. Case and
 * diacritics are ignored ("ohashi" finds Ōhashi).
 */
export function matches(entry: CatalogEntry, query: string): boolean {
  const words = fold(query).split(/[\s,;]+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = haystack(entry);
  return words.every((word) => text.includes(word));
}

export function searchCatalog(query: string, entries: readonly CatalogEntry[] = catalog): CatalogEntry[] {
  return entries.filter((entry) => matches(entry, query));
}
