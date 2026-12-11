/**
 * Wikimedia Commons: keyless MediaWiki API (`origin=*`, CORS) plus
 * upload.wikimedia.org / thumb.wikimedia.org images, both `access-control-allow-origin: *`.
 * Verified in a real browser: cors-mode <img> + canvas getImageData untainted.
 *
 * - Only raster files (jpeg/png/webp) are offered; SVG, TIFF, PDF, video are
 *   never returned, and the scaled rendition the API hands back is used, so the
 *   result is a raster even where the original is not.
 * - `imageUrl` is the API's scaled rendition for a 1400px request. Commons only
 *   serves standard widths (…1280, 1920, 3840), so that is 1920px wide at most,
 *   or the untouched original when it is already smaller than that.
 * - Only files with a free licence (public domain, CC0, CC BY, CC BY-SA) are
 *   offered; NC / ND / fair-use files are dropped.
 */
import type { StudioResult } from '../search';
import { getJson, plainText } from './text';

const API = 'https://commons.wikimedia.org/w/api.php';
const MIN_LONG_SIDE = 900;

interface Meta { value?: unknown }
interface ImageInfo {
  url?: string;
  thumburl?: string;
  thumbwidth?: number;
  descriptionurl?: string;
  mime?: string;
  width?: number;
  height?: number;
  extmetadata?: Record<string, Meta | undefined>;
}
interface Page { pageid?: number; title?: string; index?: number; imageinfo?: ImageInfo[] }

/** Free licences only: PD, CC0, CC BY, CC BY-SA. Anything NC / ND / fair-use is out. */
export function isReusableLicense(shortName: string, usageTerms = ''): boolean {
  const s = `${shortName} ${usageTerms}`.toLowerCase();
  if (!s.trim()) return false;
  if (/\b(nc|nd|non-?commercial|no derivatives?|fair use|non-?free|all rights reserved)\b/.test(s)) return false;
  return /public domain|\bpd\b|\bpd-|cc0|cc[- ]?zero|\bcc[- ]by(-sa)?\b|attribution/.test(s);
}

/** The English (or only) name out of Commons' multilingual `ObjectName` markup. */
function objectNameText(markup: unknown): string {
  if (typeof markup !== 'string') return '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(markup, 'text/html');
    doc.querySelectorAll('script,style,[style*="display: none"],[style*="display:none"],.noprint').forEach((n) => n.remove());
    const en = doc.querySelector('[lang="en"]');
    return plainText((en ?? doc.body).textContent ?? '', 160);
  }
  const en = /lang="en"[^>]*>([\s\S]*?)<\/div>/i.exec(markup);
  return plainText(en?.[1] ?? markup, 160);
}

/** The Artist field links a Commons/Flickr user account, or says it is a participant's own work. */
export function isPersonalCredit(markup: unknown): boolean {
  if (typeof markup !== 'string') return false;
  return /\/wiki\/User(_talk)?:|[?&]title=User:|flickr\.com\/(people|photos)\/|\bFlickr user\b|Wikipedia Loves|\buploaded by\b|\bown work\b/i.test(markup);
}

function titleFromFile(pageTitle: string): string {
  return pageTitle
    .replace(/^File:/i, '')
    .replace(/\.(jpe?g|png|webp)$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s*[-–,]\s*Google Art Project(\s*\(\d+\))?/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function allowedHost(url: string | undefined, hosts: string[]): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && hosts.includes(u.hostname);
  } catch {
    return false;
  }
}

/** A 500px rendition URL (a standard Commons step) for the gallery grid. */
function previewUrl(full: string, original: string | undefined, width: number): string {
  if (width <= 500) return full;
  const scaled = /^(.*\/thumb\/.+\/)\d+px-([^/?]+)(\?.*)?$/.exec(full);
  if (scaled) return `${scaled[1]}500px-${scaled[2]}`;
  const m = original && /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f]\/[0-9a-f]{2})\/([^/?]+)$/.exec(original);
  if (m) return `${m[1]}/thumb/${m[2]}/${m[3]}/500px-${m[3]}`;
  return full;
}

/** Strip search operators so user text can never become a CirrusSearch directive. */
function safeSearchText(q: string): string {
  return q.replace(/[^\p{L}\p{N}' -]+/gu, ' ').split(/\s+/).filter((t) => t && !/^-+$/.test(t)).join(' ').replace(/(^|\s)-+/g, '$1');
}

async function run(
  q: string,
  extra: string,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<StudioResult[]> {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrnamespace: '6', gsrlimit: '16',
    gsrsearch: `${q} filetype:bitmap${extra}`,
    prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '1400',
    iiextmetadatafilter: 'ObjectName|Artist|LicenseShortName|UsageTerms|Attribution',
  });
  const body = await getJson<{ query?: { pages?: Page[] } }>('Wikimedia Commons', `${API}?${params}`, signal, timeoutMs);
  const pages = [...(body.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const out: StudioResult[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!p.pageid || !p.title || !info) continue;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(info.mime ?? '')) continue;
    const w = info.width ?? 0;
    const h = info.height ?? 0;
    if (Math.max(w, h) < MIN_LONG_SIDE || Math.max(w, h) / Math.max(1, Math.min(w, h)) > 4) continue;
    const meta = info.extmetadata ?? {};
    // Files credited to a person's account (restorations, snapshots of a painting) are
    // skipped: the credit would be a personal identifier, and the original work exists elsewhere.
    if (isPersonalCredit(meta.Artist?.value) || isPersonalCredit(meta.Attribution?.value)) continue;
    const license = plainText(meta.LicenseShortName?.value, 60);
    if (!isReusableLicense(license, plainText(meta.UsageTerms?.value, 120))) continue;
    const imageUrl = info.thumburl ?? info.url;
    const hosts = ['upload.wikimedia.org', 'thumb.wikimedia.org'];
    if (!allowedHost(imageUrl, hosts)) continue;
    if (!allowedHost(info.descriptionurl, ['commons.wikimedia.org'])) continue;

    let title = objectNameText(meta.ObjectName?.value);
    // Multilingual names arrive as "Japanese: … English: …": use the file name instead.
    if (!title || title.length > 110 || /^[A-Z][a-z]+:\s/.test(title)) title = titleFromFile(p.title);
    if (!title) continue;
    let artist = plainText(meta.Artist?.value, 120).replace(/\s*\(.*$/, '').trim();
    if (!artist || /^(unknown|anonymous|n\/a)\b/i.test(artist) || /\bunknown author/i.test(artist)) artist = 'Unknown artist';

    // Some CC licences require a specific attribution line (e.g. the institution that digitised it).
    const attribution = plainText(meta.Attribution?.value, 140).replace(/[.\s]+$/, '');
    out.push({
      id: `commons:${p.pageid}`,
      title,
      artist,
      source: 'Wikimedia Commons',
      sourceUrl: info.descriptionurl,
      thumbnailUrl: previewUrl(imageUrl, info.url, w),
      imageUrl,
      credit: [`${artist}, ${title}.`, attribution ? `${attribution}.` : '', `Via Wikimedia Commons, ${license}.`].filter(Boolean).join(' '),
    });
  }
  return out;
}

/**
 * Prefer files Commons has marked as a digital representation of an artwork
 * (structured data P6243), which keeps photographs of ordinary things out. If
 * that yields too little, one wider query is made (at most two API calls).
 */
export async function searchCommons(query: string, signal: AbortSignal | undefined, timeoutMs: number): Promise<StudioResult[]> {
  const q = safeSearchText(query);
  if (!q) return [];
  const focused = await run(q, ' haswbstatement:P6243', signal, timeoutMs);
  if (focused.length >= 4) return focused;
  const wide = await run(q, '', signal, timeoutMs).catch((e) => {
    if (focused.length) return [] as StudioResult[];
    throw e;
  });
  const seen = new Set(focused.map((r) => r.id));
  return [...focused, ...wide.filter((r) => !seen.has(r.id))];
}
