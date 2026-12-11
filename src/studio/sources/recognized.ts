// Offline lookups for a handful of famous public-domain paintings that people type into the
// title creator. Images are local bounded JPEGs under public/studio-search/recognized/ (see
// receipts.json there for object refs and Commons licence pages). Synchronous; no network until
// the caller loads the returned imageUrl/thumbnailUrl.
export type RecognizedResult = {
  id: string; title: string; artist: string; source: string;
  sourceUrl: string; thumbnailUrl: string; imageUrl: string; credit: string;
};

type Work = {
  slug: string; title: string; artist: string; date: string; object: string; commons: string;
  aliases: string[];     // full title phrases, any language; matched as a whole-token phrase
  artists: string[];     // surname tokens, only count together with a key token
  keys: string[];        // distinctive title tokens that pair with an artist
  not?: string[];        // tokens that mean the user wants a different work
  fullNames: string[];   // multi-token artist names: lists this work at low rank
  photo?: { source: string; credit: string }; // non-painting entries: overrides source/credit wording
};

const C = 'https://commons.wikimedia.org/wiki/File:';
const WORKS: Work[] = [
  { slug: 'mona-lisa', title: 'Mona Lisa', artist: 'Leonardo da Vinci', date: 'c. 1503–1519',
    object: 'Musée du Louvre, inv. 779', commons: C + 'Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg',
    aliases: ['mona lisa', 'la gioconda', 'gioconda', 'la joconde', 'joconde', 'monna lisa', 'la monna lisa', 'portrait of lisa gherardini', 'la mona lisa'],
    artists: ['leonardo', 'vinci', 'davinci'], keys: ['mona', 'monna', 'lisa', 'gioconda', 'joconde'],
    fullNames: ['leonardo da vinci', 'leonardo davinci'] },
  { slug: 'girl-pearl', title: 'Girl with a Pearl Earring', artist: 'Johannes Vermeer', date: 'c. 1665',
    object: 'Mauritshuis, The Hague, inv. 670', commons: C + '1665_Girl_with_a_Pearl_Earring.jpg',
    aliases: ['girl with a pearl earring', 'girl with the pearl earring', 'the girl with a pearl earring', 'the girl with the pearl earring',
      'meisje met de parel', 'het meisje met de parel', 'meisje met de parels', 'meisje met de parelen oorbel', 'het meisje met de parel oorbel',
      'la jeune fille a la perle', 'la jeune fille a la boucle d oreille', 'das madchen mit dem perlenohrring', 'madchen mit dem perlenohrring',
      'la joven de la perla', 'la ragazza con l orecchino di perla', 'ragazza con l orecchino di perla', 'girl with pearl earring'],
    artists: ['vermeer'], keys: ['pearl', 'parel', 'perle', 'perlenohrring', 'perla'],
    fullNames: ['johannes vermeer', 'jan vermeer', 'johannes vermeer van delft', 'jan vermeer van delft'] },
  { slug: 'great-wave', title: 'The Great Wave off Kanagawa', artist: 'Katsushika Hokusai', date: 'c. 1830–1832',
    object: 'The Metropolitan Museum of Art, JP1847', commons: C + 'Tsunami_by_hokusai_19th_century.jpg',
    aliases: ['the great wave off kanagawa', 'great wave off kanagawa', 'the great wave', 'great wave', 'under the wave off kanagawa',
      'kanagawa oki nami ura', 'kanagawa oki namiura', 'la grande vague de kanagawa', 'la grande vague', 'de grote golf bij kanagawa', 'grote golf bij kanagawa',
      'die grosse welle vor kanagawa', 'die grosse welle', 'la gran ola de kanagawa', 'la grande onda di kanagawa', '神奈川沖浪裏', '神奈川沖浪裏'],
    artists: ['hokusai'], keys: ['wave', 'vague', 'golf', 'welle', 'kanagawa', 'tsunami'],
    fullNames: ['katsushika hokusai'] },
  { slug: 'scream', title: 'The Scream', artist: 'Edvard Munch', date: '1893',
    object: 'Nasjonalmuseet, Oslo, NG.M.00939', commons: C + 'The_Scream.jpg',
    aliases: ['the scream', 'the scream of nature', 'skrik', 'der schrei', 'le cri', 'el grito', 'l urlo', 'de schreeuw', 'the cry', 'skrik munch'],
    artists: ['munch'], keys: ['scream', 'skrik', 'schrei', 'cri', 'grito', 'urlo', 'schreeuw'],
    fullNames: ['edvard munch'] },
  { slug: 'night-watch', title: 'The Night Watch', artist: 'Rembrandt van Rijn', date: '1642',
    object: 'Rijksmuseum, SK-C-5', commons: C + 'The_Night_Watch_-_HD.jpg',
    aliases: ['the night watch', 'night watch', 'de nachtwacht', 'nachtwacht', 'die nachtwache', 'nachtwache', 'la ronde de nuit', 'la ronda de noche', 'la ronda notturna',
      'militia company of district ii under the command of captain frans banninck cocq', 'schuttersstuk van kapitein frans banninck cocq'],
    artists: ['rembrandt'], keys: ['night', 'nachtwacht', 'nacht', 'ronde', 'ronda'],
    fullNames: ['rembrandt van rijn', 'rembrandt harmenszoon van rijn'] },
  { slug: 'kiss', title: 'The Kiss (Lovers)', artist: 'Gustav Klimt', date: '1907–1908',
    object: 'Belvedere, Vienna, inv. 912', commons: C + 'The_Kiss_-_Gustav_Klimt_-_Google_Cultural_Institute.jpg',
    aliases: ['der kuss', 'der kuss klimt', 'klimt the kiss', 'the kiss klimt', 'le baiser klimt', 'de kus klimt', 'il bacio klimt', 'el beso klimt', 'liebespaar', 'der kuss liebespaar'],
    artists: ['klimt'], keys: ['kiss', 'kuss', 'baiser', 'kus', 'bacio', 'beso'],
    fullNames: ['gustav klimt'] },
  { slug: 'birth-venus', title: 'The Birth of Venus', artist: 'Sandro Botticelli', date: 'c. 1485',
    object: 'Uffizi Gallery, inv. 1890 n. 878', commons: C + 'Sandro_Botticelli_-_La_nascita_di_Venere_-_Google_Art_Project_-_edited.jpg',
    aliases: ['the birth of venus', 'birth of venus', 'la nascita di venere', 'nascita di venere', 'la naissance de venus', 'naissance de venus',
      'die geburt der venus', 'geburt der venus', 'de geboorte van venus', 'geboorte van venus', 'el nacimiento de venus', 'nacimiento de venus'],
    artists: ['botticelli'], keys: ['venus', 'venere', 'venus'], not: ['cabanel', 'bouguereau', 'urbino', 'milo'],
    fullNames: ['sandro botticelli'] },
  { slug: 'las-meninas', title: 'Las Meninas', artist: 'Diego Velázquez', date: '1656',
    object: 'Museo del Prado, P001174', commons: C + 'Las_Meninas,_by_Diego_Vel%C3%A1zquez,_from_Prado_in_Google_Earth.jpg',
    aliases: ['las meninas', 'meninas', 'les menines', 'menines', 'die hofdamen', 'de hofdames', 'the maids of honour', 'the maids of honor',
      'la familia de felipe iv', 'the family of philip iv', 'la famille de philippe iv', 'las meninas velazquez'],
    artists: ['velazquez', 'velasquez'], keys: ['meninas', 'menines', 'hofdamen', 'hofdames'],
    fullNames: ['diego velazquez', 'diego velasquez', 'diego rodriguez de silva y velazquez'] },
  { slug: 'starry-night', title: 'The Starry Night', artist: 'Vincent van Gogh', date: '1889',
    object: 'Museum of Modern Art, New York, 472.1941', commons: C + 'Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg',
    aliases: ['the starry night', 'starry night', 'la nuit etoilee', 'nuit etoilee', 'de sterrennacht', 'sterrennacht', 'sternennacht', 'die sternennacht',
      'la noche estrellada', 'notte stellata', 'la notte stellata', 'starry night van gogh', 'van gogh starry night'],
    artists: ['gogh'], keys: ['starry', 'etoilee', 'sterrennacht', 'sternennacht', 'estrellada', 'stellata'], not: ['rhone', 'rhonen', 'arles', 'cafe', 'terrace'],
    fullNames: ['vincent van gogh', 'vincent willem van gogh'] },
  { slug: 'last-supper', title: 'The Last Supper', artist: 'Leonardo da Vinci', date: 'c. 1495–1498',
    object: 'Santa Maria delle Grazie, Milan (mural)', commons: C + 'The_Last_Supper_-_Leonardo_Da_Vinci_-_High_Resolution_32x16.jpg',
    aliases: ['the last supper', 'last supper', 'l ultima cena', 'ultima cena', 'il cenacolo', 'cenacolo vinciano', 'il cenacolo vinciano', 'la cene', 'la cene de leonard de vinci',
      'het laatste avondmaal', 'laatste avondmaal', 'das letzte abendmahl', 'das abendmahl', 'la ultima cena'],
    artists: ['leonardo', 'vinci', 'davinci'], keys: ['supper', 'cena', 'cene', 'avondmaal', 'abendmahl', 'cenacolo'],
    fullNames: ['leonardo da vinci', 'leonardo davinci'] },
  // On-demand photograph (NASA, not a painting); not a gallery world.
  { slug: 'apollo-11-moonwalk', title: 'Apollo 11 Moonwalk (Buzz Aldrin on the Moon), photograph AS11-40-5903',
    artist: 'Neil Armstrong (NASA)', date: '20 July 1969', object: 'NASA/JSC, AS11-40-5903', commons: 'https://images.nasa.gov/details/as11-40-5903',
    aliases: ['apollo 11 moonwalk', 'apollo 11 moon walk', 'apollo 11', 'apollo eleven', 'moonwalk', 'moon walk', 'buzz aldrin on the moon', 'buzz aldrin moon',
      'buzz aldrin walks on the moon', 'as11 40 5903', 'as11405903', 'apollo 11 lunar photo', 'apollo 11 lunar photograph', 'apollo 11 moon photo',
      'astronaut edwin aldrin walks on lunar surface near leg of lunar module'],
    artists: ['armstrong', 'aldrin'], keys: ['apollo', 'moonwalk', 'moon', 'lunar'],
    fullNames: ['buzz aldrin', 'edwin aldrin', 'edwin e aldrin', 'neil armstrong'],
    photo: { source: 'Photograph (NASA Image and Video Library)',
      credit: 'Photograph AS11-40-5903, 20 July 1969: Buzz Aldrin on the Moon during Apollo 11, taken by Neil Armstrong. NASA/JSC. NASA-created image, generally not subject to copyright in the US (NASA media usage guidelines); no endorsement implied. Not a painting.' } },
];

const STOP = new Set(['the', 'a', 'an', 'of', 'with', 'by', 'off', 'de', 'het', 'een', 'la', 'le', 'les', 'el', 'las', 'los', 'il', 'l', 'der', 'die', 'das', 'van', 'von', 'di', 'da', 'del', 'et', 'and', 'bij', 'met', 'a', 'al', 'painting', 'schilderij']);
const MAX_RESULTS = 6;

const norm = (s: string): string[] =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/œ/g, 'oe')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);

type Prepared = Work & { at: string[][]; ft: string[][] };
let prepared: Prepared[] | null = null;
function prep(): Prepared[] {
  return prepared ??= WORKS.map(w => ({ ...w, at: w.aliases.map(norm), ft: w.fullNames.map(norm) }));
}

function findRun(hay: string[], needle: string[], prefixLast: boolean): boolean {
  const n = needle.length;
  if (!n || n > hay.length) return false;
  for (let i = 0; i + n <= hay.length; i++) {
    let ok = true;
    for (let j = 0; j < n && ok; j++) {
      const h = hay[i + j], q = needle[j];
      ok = h === q || (prefixLast && j === n - 1 && q.length >= 1 && h.startsWith(q));
    }
    if (ok) return true;
  }
  return false;
}

function score(w: Prepared, q: string[]): number {
  if (w.not?.some(t => q.includes(t))) return 0;
  let best = 0;
  // Full alias phrase typed (anywhere in the query). Aliases of one token are distinctive by construction.
  for (const a of w.at) {
    if (findRun(q, a, false)) best = Math.max(best, a.length === q.length ? 100 : 80 + Math.min(a.length, 10));
  }
  // Artist surname plus a distinctive title token ("munch scream", "kiss by klimt").
  if (w.artists.some(t => q.includes(t)) && w.keys.some(k => q.some(t => t === k))) best = Math.max(best, 75);
  // Multi-token artist name only: show their famous works, lower down.
  if (w.ft.some(f => f.length >= 2 && findRun(q, f, false))) best = Math.max(best, 30);
  // As-you-type partial title ("starry ni", "pearl earr"): needs two content tokens inside one alias.
  if (!best) {
    const content = q.filter(t => !STOP.has(t));
    if (q.length >= 2 && content.length >= 2 && q.join(' ').length >= 6) {
      for (const a of w.at) if (a.length >= 2 && findRun(a, q, true)) { best = 50; break; }
    }
  }
  return best;
}

function base(): string {
  const b = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return b.endsWith('/') ? b : b + '/';
}

export function searchRecognized(query: string): RecognizedResult[] {
  const q = norm(String(query ?? ''));
  if (!q.length) return [];
  const dir = `${base()}studio-search/recognized/`;
  return prep()
    .map(w => ({ w, s: score(w, q) }))
    .filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, MAX_RESULTS)
    .map(({ w }) => ({
      id: `recognized:${w.slug}`, title: w.title, artist: w.artist, source: w.photo?.source ?? 'Public-domain reproduction (Wikimedia Commons)',
      sourceUrl: w.commons, thumbnailUrl: `${dir}${w.slug}-thumb.jpg`, imageUrl: `${dir}${w.slug}.jpg`,
      credit: w.photo?.credit ?? `${w.artist} (${w.date}), ${w.title}. ${w.object}. Public-domain painting; reproduction via Wikimedia Commons, file page linked.`,
    }));
}
