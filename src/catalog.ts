/**
 * The collection: five walkable worlds made here and one credited external
 * benchmark. This module has no WebGL or three.js dependency so the gallery
 * stays light; scenes are loaded on demand by src/world.ts.
 */

/** Gallery order: two landscapes and a portrait first, so the opening row reads at a glance. */
export const WORLD_IDS = ['paris', 'bedroom', 'vermeer', 'hiroshige', 'giverny'] as const;
export type WorldId = (typeof WORLD_IDS)[number];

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

export const worlds: WorldEntry[] = [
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

export const catalog: CatalogEntry[] = [...worlds, ...external];

export function isWorldId(value: string | null): value is WorldId {
  return value !== null && (WORLD_IDS as readonly string[]).includes(value);
}

export function worldEntry(id: WorldId): WorldEntry {
  const entry = worlds.find((w) => w.id === id);
  if (!entry) throw new Error(`No catalog entry for world "${id}".`);
  return entry;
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

export function searchCatalog(query: string, entries: CatalogEntry[] = catalog): CatalogEntry[] {
  return entries.filter((entry) => matches(entry, query));
}
