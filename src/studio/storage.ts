/**
 * Local keeping for studio worlds. Nothing here talks to a server: records
 * live in this browser's IndexedDB, and when the browser will not keep site
 * data (storage blocked, private modes, quota) in a per-tab session store, so
 * creating a world still works and survives a reload of the same tab.
 *
 * Imported on demand by the create page and the studio route only.
 */

/** One world made in the studio. The image is the prepared (size-capped) picture, never the original file. */
export interface StudioWorldRecord {
  version: 1;
  /** `s-` and ten lower-case base-36 characters; also the `?studio=` value. */
  id: string;
  createdAt: number;
  title: string;
  /** A picture chosen from this device, or an image found in an open collection. */
  origin: 'upload' | 'search';
  /** Collection record for `origin: 'search'`; null for the visitor's own pictures. */
  source: StudioSource | null;
  /** Pixel size of `image`. */
  width: number;
  height: number;
  image: Blob;
  thumb: Blob;
  /** SHA-256 of `image` (hex) when the browser offers it; finds the same picture chosen twice. */
  digest: string | null;
}

export interface StudioSource {
  id: string;
  title: string;
  artist: string;
  source: string;
  sourceUrl: string;
  credit: string;
}

/** Where a record ended up: IndexedDB, or only this tab. */
export type KeptIn = 'browser' | 'tab';

export interface StudioStore {
  /** `browser` while IndexedDB works; `tab` once it has failed. */
  readonly mode: KeptIn;
  put(record: StudioWorldRecord): Promise<KeptIn>;
  get(id: string): Promise<StudioWorldRecord | null>;
  /** Newest first. */
  list(): Promise<StudioWorldRecord[]>;
  remove(id: string): Promise<void>;
}

export const STUDIO_ID_PATTERN = /^s-[a-z0-9]{10}$/;

export function newStudioId(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return 's-' + Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

// ---------------------------------------------------------------- validation

function text(value: unknown): value is string {
  return typeof value === 'string';
}

function parseSource(value: unknown): StudioSource | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== 'object') return undefined;
  const s = value as Record<string, unknown>;
  const keys = ['id', 'title', 'artist', 'source', 'sourceUrl', 'credit'] as const;
  if (!keys.every((k) => text(s[k]))) return undefined;
  return { id: s.id as string, title: s.title as string, artist: s.artist as string, source: s.source as string, sourceUrl: s.sourceUrl as string, credit: s.credit as string };
}

/** Anything read back from storage is checked; a malformed row is skipped, never shown. */
export function parseRecord(value: unknown): StudioWorldRecord | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  const source = parseSource(r.source);
  const size = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 16384;
  if (
    r.version !== 1 ||
    !text(r.id) || !STUDIO_ID_PATTERN.test(r.id) ||
    typeof r.createdAt !== 'number' || !Number.isFinite(r.createdAt) ||
    !text(r.title) ||
    (r.origin !== 'upload' && r.origin !== 'search') ||
    source === undefined || (r.origin === 'search') !== (source !== null) ||
    !size(r.width) || !size(r.height) ||
    !(r.image instanceof Blob) || r.image.size === 0 ||
    !(r.thumb instanceof Blob) ||
    !(r.digest === null || text(r.digest))
  ) {
    return null;
  }
  return {
    version: 1,
    id: r.id,
    createdAt: r.createdAt,
    title: r.title,
    origin: r.origin,
    source,
    width: r.width as number,
    height: r.height as number,
    image: r.image,
    thumb: r.thumb,
    digest: r.digest as string | null,
  };
}

// ---------------------------------------------------------------- IndexedDB

const DB_NAME = 'painting-worlds-studio';
const DB_VERSION = 1;
const STORE = 'worlds';
/** Some browsers leave a blocked open() pending for ever; give up and use the tab store. */
const OPEN_TIMEOUT_MS = 4000;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('IndexedDB is unavailable.');
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    const timer = setTimeout(() => reject(new Error('IndexedDB did not open in time.')), OPEN_TIMEOUT_MS);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      // Another tab upgrading the schema: step aside rather than block it.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error ?? new Error('IndexedDB failed to open.'));
    };
  });
}

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, body: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    let transaction: IDBTransaction;
    let request: IDBRequest<T>;
    try {
      transaction = db.transaction(STORE, mode);
      request = body(transaction.objectStore(STORE));
    } catch (error) {
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error('IndexedDB request failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

// ---------------------------------------------------------------- tab store

/**
 * The fallback: records in memory, mirrored to sessionStorage (as data URLs)
 * when they fit, so a reload of the same tab can still reopen them.
 */
const SESSION_PREFIX = 'pw-studio:v1:';
const SESSION_INDEX = `${SESSION_PREFIX}index`;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the picture.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(url: unknown): Blob | null {
  if (typeof url !== 'string') return null;
  const match = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([a-z0-9+/=]+)$/i.exec(url);
  if (!match) return null;
  try {
    const binary = atob(match[2] as string);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: match[1] });
  } catch {
    return null;
  }
}

class TabStore {
  private readonly records = new Map<string, StudioWorldRecord>();
  private hydrated = false;

  private session(): Storage | null {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }

  private hydrate(): void {
    if (this.hydrated) return;
    this.hydrated = true;
    const session = this.session();
    if (!session) return;
    let ids: unknown;
    try {
      ids = JSON.parse(session.getItem(SESSION_INDEX) ?? '[]');
    } catch {
      ids = [];
    }
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      if (typeof id !== 'string' || !STUDIO_ID_PATTERN.test(id) || this.records.has(id)) continue;
      try {
        const raw = JSON.parse(session.getItem(SESSION_PREFIX + id) ?? 'null') as Record<string, unknown> | null;
        if (!raw) continue;
        const record = parseRecord({ ...raw, image: dataUrlToBlob(raw.image), thumb: dataUrlToBlob(raw.thumb) });
        if (record) this.records.set(record.id, record);
      } catch {
        // A damaged entry is skipped.
      }
    }
  }

  private writeIndex(): void {
    const session = this.session();
    if (!session) return;
    const kept = [...this.records.keys()].filter((id) => session.getItem(SESSION_PREFIX + id) !== null);
    try {
      session.setItem(SESSION_INDEX, JSON.stringify(kept));
    } catch {
      // Memory still has it.
    }
  }

  async put(record: StudioWorldRecord): Promise<void> {
    this.hydrate();
    this.records.set(record.id, record);
    const session = this.session();
    if (!session) return;
    try {
      const [image, thumb] = await Promise.all([blobToDataUrl(record.image), blobToDataUrl(record.thumb)]);
      session.setItem(SESSION_PREFIX + record.id, JSON.stringify({ ...record, image, thumb }));
    } catch {
      // Over the sessionStorage quota: this record lives in memory only.
      try {
        session.removeItem(SESSION_PREFIX + record.id);
      } catch {
        /* nothing to undo */
      }
    }
    this.writeIndex();
  }

  get(id: string): StudioWorldRecord | null {
    this.hydrate();
    return this.records.get(id) ?? null;
  }

  list(): StudioWorldRecord[] {
    this.hydrate();
    return [...this.records.values()];
  }

  remove(id: string): void {
    this.hydrate();
    this.records.delete(id);
    try {
      this.session()?.removeItem(SESSION_PREFIX + id);
    } catch {
      /* ignore */
    }
    this.writeIndex();
  }
}

// ---------------------------------------------------------------- the store

class LocalStudioStore implements StudioStore {
  private readonly tab = new TabStore();

  constructor(private db: IDBDatabase | null) {}

  get mode(): KeptIn {
    return this.db ? 'browser' : 'tab';
  }

  private dropDatabase(error: unknown): void {
    console.warn('Studio worlds will be kept in this tab only:', error);
    try {
      this.db?.close();
    } catch {
      /* already closed */
    }
    this.db = null;
  }

  async put(record: StudioWorldRecord): Promise<KeptIn> {
    if (this.db) {
      try {
        await run(this.db, 'readwrite', (store) => store.put(record));
        return 'browser';
      } catch (error) {
        // Quota, a blocked write or a closed connection: keep it for this tab instead.
        this.dropDatabase(error);
      }
    }
    await this.tab.put(record);
    return 'tab';
  }

  async get(id: string): Promise<StudioWorldRecord | null> {
    if (!STUDIO_ID_PATTERN.test(id)) return null;
    const inTab = this.tab.get(id);
    if (inTab) return inTab;
    if (!this.db) return null;
    try {
      return parseRecord(await run(this.db, 'readonly', (store) => store.get(id)));
    } catch (error) {
      this.dropDatabase(error);
      return null;
    }
  }

  async list(): Promise<StudioWorldRecord[]> {
    const out = new Map<string, StudioWorldRecord>();
    if (this.db) {
      try {
        const rows = await run(this.db, 'readonly', (store) => store.getAll());
        for (const row of rows) {
          const record = parseRecord(row);
          if (record) out.set(record.id, record);
        }
      } catch (error) {
        this.dropDatabase(error);
      }
    }
    for (const record of this.tab.list()) out.set(record.id, record);
    return [...out.values()].sort((a, b) => b.createdAt - a.createdAt);
  }

  async remove(id: string): Promise<void> {
    this.tab.remove(id);
    if (!this.db) return;
    try {
      await run(this.db, 'readwrite', (store) => store.delete(id));
    } catch (error) {
      this.dropDatabase(error);
    }
  }
}

let storePromise: Promise<StudioStore> | null = null;

/** The one store for this page; IndexedDB if it opens, the tab store otherwise. */
export function studioStore(): Promise<StudioStore> {
  storePromise ??= openDatabase().then(
    (db) => new LocalStudioStore(db),
    (error: unknown) => {
      console.warn('Studio worlds will be kept in this tab only:', error);
      return new LocalStudioStore(null);
    },
  );
  return storePromise;
}
