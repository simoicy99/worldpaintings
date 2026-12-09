export interface CatalogEntry {
  id: string;
  title: string;
  aliases: string[];
  artist: string;
  date: string;
  museum: string;
  /** Searchable only, e.g. common abbreviations. */
  keywords: string[];
  /** Museum short name, object ID and accession number, searchable. */
  museumIds: string[];
  /** internal: walkable here. external: a world made elsewhere, opened in a new tab. */
  kind: 'internal' | 'external';
  href: string;
  /** Who made the world, shown for external entries. */
  worldBy?: string;
}

export const catalog: CatalogEntry[] = [
  {
    id: 'paris',
    kind: 'internal',
    title: 'Paris Street; Rainy Day',
    aliases: ['Rue de Paris, temps de pluie', 'Paris Street, Rainy Day', 'Paris, a Rainy Day', 'Rainy Day'],
    artist: 'Gustave Caillebotte',
    date: '1877',
    museum: 'The Art Institute of Chicago',
    keywords: ['AIC', 'Art Institute', 'Chicago'],
    museumIds: ['AIC', 'AIC 20684', '20684', '1964.336'],
    href: '#paris',
  },
  {
    id: 'starry-night',
    kind: 'external',
    title: 'The Starry Night',
    aliases: ['De sterrennacht', 'La Nuit étoilée', 'Starry Night'],
    artist: 'Vincent van Gogh',
    date: '1889',
    museum: 'The Museum of Modern Art, New York',
    keywords: ['MoMA', 'New York'],
    museumIds: ['MoMA', 'MoMA 79802', '79802'],
    href: 'https://painting3d.rockeymen.xyz/starry-night/?lang=en',
    worldBy: 'Rockeymen',
  },
];

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/** Every word of the query must appear in the title, an alias, the artist or the museum (or its keywords). */
export function searchCatalog(query: string, entries: CatalogEntry[] = catalog): CatalogEntry[] {
  const words = fold(query).split(/[\s,;]+/).filter(Boolean);
  if (words.length === 0) return entries;
  return entries.filter((entry) => {
    const haystack = fold([entry.title, ...entry.aliases, entry.artist, entry.museum, ...entry.keywords, ...entry.museumIds].join(' '));
    return words.every((word) => haystack.includes(word));
  });
}
