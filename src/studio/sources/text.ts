/**
 * Small text and network helpers shared by the studio search providers.
 * Nothing here knows about a particular museum.
 */

/** A failure of one provider, with a reason fit for a status line. */
export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    message: string,
    /** Aborted by the caller or by the shared deadline: not the provider's fault. */
    readonly aborted = false,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', times: '×',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    }
    return NAMED_ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Remove markup that is invisible to a reader (hidden machine labels, scripts, styles). */
function stripHiddenAndTags(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<([a-z0-9]+)\b[^>]*style="[^"]*display:\s*none[^"]*"[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
}

/** Plain text from a caption fragment: no tags, no entities, no hidden text, one line. */
export function plainText(markup: unknown, maxLength = 200): string {
  if (typeof markup !== 'string') return '';
  let s = decodeEntities(stripHiddenAndTags(markup));
  // Decoded entities can themselves spell tags once; strip a second time.
  s = stripHiddenAndTags(s);
  s = s
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, ' ') // e-mail addresses are personal identifiers
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > maxLength) s = s.slice(0, maxLength - 1).replace(/\s+\S*$/, '') + '…';
  return s;
}

/**
 * Lower-case, diacritic-free, punctuation-free form used for matching:
 * "Café de l’Étoile" → "cafe de l etoile".
 */
export function foldText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[œŒ]/g, 'oe')
    .replace(/[øØ]/g, 'o')
    .replace(/[đĐ]/g, 'd')
    .replace(/[łŁ]/g, 'l')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * A GET that resolves to parsed JSON, bounded by a timeout and the caller's
 * signal. Throws ProviderError (aborted=true when the caller or the deadline
 * stopped it).
 */
export async function getJson<T>(
  provider: string,
  url: string,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<T> {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeoutMs);
  const onAbort = () => ctl.abort();
  if (signal?.aborted) ctl.abort();
  else signal?.addEventListener('abort', onAbort, { once: true });
  try {
    // No custom headers and no credentials: a "simple" CORS request, no preflight.
    const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new ProviderError(provider, `${provider} answered HTTP ${res.status}`);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (timedOut) throw new ProviderError(provider, `${provider} took too long to answer`);
    if (signal?.aborted || (e as { name?: string })?.name === 'AbortError') {
      throw new ProviderError(provider, 'aborted', true);
    }
    throw new ProviderError(provider, `${provider} could not be reached`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
