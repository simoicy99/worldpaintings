/**
 * Art Institute of Chicago: keyless public API with `access-control-allow-origin: *`.
 * Only works the museum marks public domain (its images are CC0) are offered.
 *
 * Verified in a real browser (cors-mode <img>, canvas getImageData untainted):
 *   https://www.artic.edu/iiif/2/{image_id}/full/{400|843|1686},/0/default.jpg
 * The IIIF server only answers a whitelist of widths (400, 843, 1200, 1686);
 * any other width, `full/full` and `max` answer 403, so only those are used.
 *
 * Two behaviours of the image host that the UI must know about:
 *  - Cloudflare answers a managed challenge (403, no CORS header) to the
 *    "HeadlessChrome" user agent. Ordinary browsers are fine.
 *  - It answers 403 when the page's Referer is localhost / a bare IP (dev
 *    servers) but 200 for real hosts such as *.github.io. Loading these images
 *    with referrerPolicy "no-referrer" is always safe; `loadResultImage` in
 *    ../search does that.
 */
import type { StudioResult } from '../search';
import { getJson, plainText } from './text';

const API = 'https://api.artic.edu/api/v1/artworks/search';
const IIIF = 'https://www.artic.edu/iiif/2';
const FIELDS = 'id,title,artist_title,image_id,is_public_domain,date_display,credit_line,thumbnail';

interface AicRow {
  id: number;
  title?: string | null;
  artist_title?: string | null;
  image_id?: string | null;
  is_public_domain?: boolean;
  date_display?: string | null;
  credit_line?: string | null;
  thumbnail?: { width?: number; height?: number } | null;
}

/** Widest whitelisted IIIF width not exceeding the source image. */
function fullWidth(sourceWidth: number | undefined): number {
  const w = sourceWidth ?? 0;
  if (w === 0 || w >= 1686) return 1686;
  if (w >= 1200) return 1200;
  return 843;
}

export async function searchAic(query: string, signal: AbortSignal | undefined, timeoutMs: number): Promise<StudioResult[]> {
  const params = new URLSearchParams({ q: query, limit: '16', fields: FIELDS });
  params.set('query[term][is_public_domain]', 'true');
  const body = await getJson<{ data?: AicRow[] }>('Art Institute of Chicago', `${API}?${params}`, signal, timeoutMs);
  const out: StudioResult[] = [];
  for (const r of body.data ?? []) {
    if (!r || r.is_public_domain !== true || !r.image_id || !/^[0-9a-f-]{36}$/i.test(r.image_id)) continue;
    const title = plainText(r.title, 160);
    if (!title) continue;
    const artist = plainText(r.artist_title, 120).split(/\s*[\n(]/)[0] || 'Unknown artist';
    const date = plainText(r.date_display, 40);
    const creditLine = plainText(r.credit_line, 160);
    out.push({
      id: `aic:${r.id}`,
      title,
      artist,
      source: 'Art Institute of Chicago',
      sourceUrl: `https://www.artic.edu/artworks/${r.id}`,
      thumbnailUrl: `${IIIF}/${r.image_id}/full/400,/0/default.jpg`,
      imageUrl: `${IIIF}/${r.image_id}/full/${fullWidth(r.thumbnail?.width)},/0/default.jpg`,
      credit: [
        `${artist}, ${title}${date ? `, ${date}` : ''}.`,
        creditLine ? `${creditLine}.` : '',
        'Art Institute of Chicago, public domain (CC0).',
      ].filter(Boolean).join(' '),
    });
  }
  return out;
}
