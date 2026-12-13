/**
 * The create page (?create=1): name a known picture and choose an image from
 * an open collection, or bring a picture of your own; plus the worlds already
 * made in this browser.
 *
 * Loaded on demand from src/main.ts, which owns routing and the shared stage.
 * The page never builds geometry itself: once a picture is prepared and kept,
 * it asks main.ts to open `?studio=<id>`, where the shared Viewer builds the
 * world through ./image-world.
 */
import { artPath, isStudy, matches, type WorldEntry, type WorldId } from '../catalog';
import { curatedMatch, fetchPicture, IntakeError, isAbort, makeRecord, MAX_FILE_BYTES, preparePicture, safeImageUrl, safeRecordUrl } from './library';
import type { StudioResult } from './search';
import { studioStore, type StudioStore, type StudioWorldRecord } from './storage';

export interface StudioUiOptions {
  /** The create page container, #create. */
  root: HTMLElement;
  /** The collection's walkable worlds, in gallery order. */
  worlds: readonly WorldEntry[];
  hrefWorld(id: WorldId): string;
  hrefStudio(id: string): string;
  openWorld(id: WorldId): void;
  openStudio(id: string): void;
  /** Records the submitted query in the address (replaces the entry). */
  setQuery(query: string): void;
}

export interface ActivateOptions {
  query: string;
  /** A file chosen before this page opened (from the gallery's no-match line). */
  file?: File | null;
  /** The ?studio= link pointed at a world this browser does not have. */
  notice?: 'missing' | null;
  /** Back from this studio world: focus its entry in the library. */
  focusStudio?: string | null;
}

export interface StudioUi {
  activate(options: ActivateOptions): void;
  /** Leaving the page: cancels any search or preparation in flight. */
  deactivate(): void;
  /** Esc on the page: cancels a preparation in flight. True if it did. */
  handleEscape(): boolean;
}

type Job = { kind: 'file'; file: File } | { kind: 'result'; result: StudioResult };
type ProgressState = 'idle' | 'busy' | 'error' | 'notice';

/** Results kept from one search; the rest are dropped. */
const MAX_RESULTS = 24;
const MAX_CURATED = 6;
const MAX_QUERY = 200;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function newTabHint(): HTMLSpanElement {
  return el('span', 'sr-only', ' (opens in a new tab)');
}

function plainClick(e: MouseEvent): boolean {
  return !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
}

function str(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** The search module is someone else's; its results are checked before they are shown. */
function sanitise(raw: unknown): StudioResult[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: StudioResult[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const result: StudioResult = {
      id: str(r.id, 200),
      title: str(r.title) || 'Untitled',
      artist: str(r.artist),
      source: str(r.source, 120),
      sourceUrl: safeRecordUrl(r.sourceUrl),
      thumbnailUrl: safeImageUrl(r.thumbnailUrl),
      imageUrl: safeImageUrl(r.imageUrl),
      credit: str(r.credit, 400),
    };
    const key = `${result.source}\u0000${result.id}`;
    if (!result.id || !result.imageUrl || !result.source || seen.has(key)) continue;
    seen.add(key);
    out.push(result);
    if (out.length >= MAX_RESULTS) break;
  }
  return out;
}

function formatDate(time: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(time);
  } catch {
    return new Date(time).toDateString();
  }
}

export function createStudioUi(options: StudioUiOptions): StudioUi {
  const { root } = options;
  const find = <T extends HTMLElement = HTMLElement>(id: string): T => {
    const node = root.querySelector<T>(`#${id}`);
    if (!node) throw new Error(`Missing #${id}`);
    return node;
  };

  const title = find('create-title');
  const form = find<HTMLFormElement>('create-search');
  const queryInput = find<HTMLInputElement>('create-query');
  const fileInput = find<HTMLInputElement>('create-file');
  const chooseButton = find<HTMLButtonElement>('create-choose');
  const drop = find('create-drop');
  const ownNote = find('create-own-note');
  const progress = find('create-progress');
  const progressText = find('create-progress-text');
  const cancelButton = find<HTMLButtonElement>('create-cancel');
  const retryButton = find<HTMLButtonElement>('create-retry');
  const againButton = find<HTMLButtonElement>('create-choose-again');
  const results = find('create-results');
  const resultsTitle = find('create-results-title');
  const resultsStatus = find('create-results-status');
  const resultsActions = find('create-results-actions');
  const curatedBlock = find('create-curated');
  const curatedList = find<HTMLUListElement>('create-curated-list');
  const sourcedBlock = find('create-sourced');
  const sourcedList = find<HTMLUListElement>('create-sourced-list');
  const trySection = find('create-try');
  const library = find('create-library');
  const libraryNote = find('create-library-note');
  const libraryStatus = find('create-library-status');
  const libraryList = find<HTMLUListElement>('create-library-list');

  let active = false;
  // The controls stay disabled in the markup until this script can handle them.
  for (const control of [chooseButton, fileInput, find<HTMLButtonElement>('create-submit')]) control.disabled = false;

  let job: { abort: AbortController; token: number } | null = null;
  let jobToken = 0;
  let lastJob: Job | null = null;

  let searchAbort: AbortController | null = null;
  let searchToken = 0;
  /** Query whose results are on the page (null: none, or a search was interrupted). */
  let shownQuery: string | null = null;

  let libraryToken = 0;
  let libraryUrls: string[] = [];
  let pendingFocusStudio: string | null = null;

  // ------------------------------------------------------------ progress

  function setProgress(state: ProgressState, text: string, job?: Job | null): void {
    progress.dataset.state = state;
    progressText.textContent = text;
    cancelButton.hidden = state !== 'busy';
    retryButton.hidden = state !== 'error' || !job;
    againButton.hidden = state !== 'error' || job?.kind !== 'file';
    if (state !== 'idle') progress.scrollIntoView({ block: 'nearest' });
  }

  function clearProgress(): void {
    setProgress('idle', '');
  }

  function cancelJob(): boolean {
    if (!job) return false;
    job.abort.abort();
    job = null;
    jobToken += 1;
    return true;
  }

  async function fromFile(file: File, signal: AbortSignal, store: StudioStore, step: (text: string) => void): Promise<string> {
    const prepared = await preparePicture(file, signal, step);
    if (prepared.digest) {
      const same = (await store.list()).find((r) => r.origin === 'upload' && r.digest === prepared.digest);
      if (same) return same.id;
    }
    signal.throwIfAborted();
    step('Keeping it in this browser…');
    const record = makeRecord(prepared, { kind: 'upload', fileName: file.name });
    await store.put(record);
    if (signal.aborted) {
      await store.remove(record.id);
      signal.throwIfAborted();
    }
    return record.id;
  }

  async function fromResult(result: StudioResult, signal: AbortSignal, store: StudioStore, step: (text: string) => void): Promise<string> {
    const same = (await store.list()).find((r) => r.source?.id === result.id && r.source?.source === result.source);
    if (same) return same.id;
    step(`Fetching the image from ${result.source}…`);
    const blob = await fetchPicture(result.imageUrl, signal);
    let prepared: Awaited<ReturnType<typeof preparePicture>>;
    try {
      prepared = await preparePicture(blob, signal, step);
    } catch (error) {
      if (error instanceof IntakeError && (error.code === 'not-image' || error.code === 'empty')) {
        throw new IntakeError(error.code, 'The collection did not return a picture for this result. Try another result, or use a picture of your own.');
      }
      throw error;
    }
    signal.throwIfAborted();
    step('Keeping it in this browser…');
    const { id, title, artist, source, sourceUrl, credit } = result;
    const record = makeRecord(prepared, { kind: 'search', source: { id, title, artist, source, sourceUrl, credit } });
    await store.put(record);
    if (signal.aborted) {
      await store.remove(record.id);
      signal.throwIfAborted();
    }
    return record.id;
  }

  /** One preparation at a time; a new one replaces any in flight. */
  async function runJob(input: Job): Promise<void> {
    cancelJob();
    const abort = new AbortController();
    const token = ++jobToken;
    job = { abort, token };
    lastJob = input;
    const current = () => token === jobToken && active;
    const step = (text: string) => {
      if (current()) setProgress('busy', text);
    };
    setProgress('busy', input.kind === 'file' ? 'Checking the picture…' : `Fetching the image from ${input.result.source}…`);
    try {
      const store = await studioStore();
      const id = input.kind === 'file'
        ? await fromFile(input.file, abort.signal, store, step)
        : await fromResult(input.result, abort.signal, store, step);
      if (!current()) return;
      job = null;
      clearProgress();
      options.openStudio(id);
    } catch (error) {
      if (!current()) return;
      job = null;
      if (isAbort(error)) {
        setProgress('notice', 'Cancelled. Nothing was kept.');
        return;
      }
      if (!(error instanceof IntakeError)) console.error(error);
      const message = error instanceof IntakeError ? error.message : 'Something went wrong while preparing the picture. Please try again.';
      setProgress('error', message, input);
      retryButton.focus({ preventScroll: true });
    }
  }

  function startFile(file: File): void {
    void runJob({ kind: 'file', file });
  }

  cancelButton.addEventListener('click', () => {
    if (cancelJob()) setProgress('notice', 'Cancelled. Nothing was kept.');
  });
  retryButton.addEventListener('click', () => {
    if (lastJob) void runJob(lastJob);
  });
  againButton.addEventListener('click', () => fileInput.click());

  // ------------------------------------------------------------ your own picture

  chooseButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = ''; // the same file can be chosen again after an error
    if (file) startFile(file);
  });

  const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') === true;
  let dragDepth = 0;
  root.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth += 1;
    drop.classList.add('is-over');
  });
  root.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  root.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) drop.classList.remove('is-over');
  });
  root.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    drop.classList.remove('is-over');
    const files = [...(e.dataTransfer?.files ?? [])];
    const file = files.find((f) => f.type.startsWith('image/')) ?? files[0];
    if (file) startFile(file);
  });
  // A file dropped beside the drop area must not replace the page.
  const guardDrop = (e: DragEvent) => {
    if (active && hasFiles(e) && !root.contains(e.target as Node)) e.preventDefault();
  };
  document.addEventListener('dragover', guardDrop);
  document.addEventListener('drop', guardDrop);

  // ------------------------------------------------------------ searching

  function setResultsStatus(text: string, action?: HTMLElement[]): void {
    resultsStatus.textContent = text;
    resultsActions.replaceChildren(...(action ?? []));
    resultsActions.hidden = !action || action.length === 0;
  }

  function ownPictureButton(): HTMLButtonElement {
    const button = el('button', 'ink-button', 'Use a picture of your own');
    button.type = 'button';
    button.addEventListener('click', () => fileInput.click());
    return button;
  }

  function worldLink(entry: WorldEntry, className: string, text: string): HTMLAnchorElement {
    const link = el('a', className, text);
    link.href = options.hrefWorld(entry.id);
    link.addEventListener('click', (e) => {
      if (!plainClick(e)) return;
      e.preventDefault();
      options.openWorld(entry.id);
    });
    return link;
  }

  function renderCurated(query: string): void {
    const found = options.worlds.filter((w) => matches(w, query)).slice(0, MAX_CURATED);
    curatedBlock.hidden = found.length === 0;
    curatedList.replaceChildren(
      ...found.map((entry) => {
        const item = el('li', 'pick pick-curated');
        item.dataset.world = entry.id;
        const link = worldLink(entry, 'pick-link', '');
        const frame = el('span', 'pick-frame');
        const img = el('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = artPath(entry.id, 'thumb.webp');
        img.addEventListener('error', () => frame.classList.add('is-missing'), { once: true });
        frame.append(img);
        const body = el('span', 'pick-body');
        body.append(
          el('span', 'pick-title', entry.title),
          el('span', 'pick-by', `${entry.artist}, ${entry.date}`),
          el('span', 'pick-go', isStudy(entry.id) ? 'Walk the depth study' : 'Walk the authored world'),
        );
        link.append(frame, body);
        item.append(link);
        return item;
      }),
    );
  }

  function renderResult(result: StudioResult, index: number): HTMLLIElement {
    const item = el('li', 'pick pick-sourced');
    const headingId = `create-result-${searchToken}-${index}`;
    const frame = el('span', 'pick-frame');
    const thumb = result.thumbnailUrl || result.imageUrl;
    const img = el('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => frame.classList.add('is-missing'), { once: true });
    img.src = thumb;
    const missing = el('span', 'pick-frame-missing', 'No preview');
    missing.setAttribute('aria-hidden', 'true');
    frame.append(img, missing);

    const body = el('div', 'pick-body');
    const heading = el('h4', 'pick-title', result.title);
    heading.id = headingId;
    body.append(heading);
    if (result.artist) body.append(el('p', 'pick-by', result.artist));
    const source = el('p', 'pick-source');
    if (result.sourceUrl) {
      const a = el('a', undefined, result.source);
      a.href = result.sourceUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.append(newTabHint());
      source.append(a);
    } else {
      source.append(result.source);
    }
    body.append(source);
    if (result.credit) body.append(el('p', 'pick-credit', result.credit));

    const match = curatedMatch(result, options.worlds);
    const actions = el('div', 'pick-actions');
    const build = el('button', match?.exact ? 'ink-button' : 'solid-button', match?.exact ? 'Build a studio world instead' : 'Build a world');
    build.type = 'button';
    build.setAttribute('aria-label', `${build.textContent}: ${result.title}`);
    build.addEventListener('click', () => void runJob({ kind: 'result', result }));
    if (match) {
      const note = el('p', 'pick-match');
      const cite = el('cite', undefined, match.entry.title);
      if (match.exact) {
        item.classList.add('is-curated');
        note.append('This is the museum object behind ', cite, ', which already has a world made by hand for it in the collection.');
        const walkLabel = isStudy(match.entry.id) ? 'Walk the depth study' : 'Walk the authored world';
        const walk = worldLink(match.entry, 'solid-button', walkLabel);
        walk.setAttribute('aria-label', `${walkLabel}: ${match.entry.title}`);
        actions.append(walk, build);
      } else {
        note.append('The collection has a world made by hand for ', cite, ` (${match.entry.artist}, ${match.entry.date}); this may be another version.`);
        const seeLabel = isStudy(match.entry.id) ? 'See the depth study' : 'See the authored world';
        const see = worldLink(match.entry, 'ink-button', seeLabel);
        see.setAttribute('aria-label', `${seeLabel}: ${match.entry.title}`);
        actions.append(build, see);
      }
      body.append(note);
    } else {
      actions.append(build);
    }
    body.append(actions);
    item.append(frame, body);
    return item;
  }

  function renderSourced(list: StudioResult[], query: string, notes: readonly string[]): void {
    sourcedList.replaceChildren(...list.map(renderResult));
    sourcedBlock.hidden = list.length === 0;
    // A collection that did not answer is said plainly: the list may be incomplete.
    const partial = notes.length > 0 ? ` (Not searched: ${notes.join('; ')}.)` : '';
    if (list.length > 0) {
      const n = list.length;
      setResultsStatus(`${n} ${n === 1 ? 'image' : 'images'} found in open collections. Choose one to build a world from it.${partial}`);
    } else {
      setResultsStatus(
        `No image for “${query}” was found in the open collections searched.${partial} Try the artist’s name or another spelling, or use a picture of your own.`,
        [ownPictureButton()],
      );
    }
  }

  async function runSearch(query: string): Promise<void> {
    searchAbort?.abort();
    const abort = new AbortController();
    searchAbort = abort;
    const token = ++searchToken;
    shownQuery = query;
    results.hidden = false;
    trySection.hidden = true;
    resultsTitle.textContent = `Results for “${query}”`;
    renderCurated(query);
    sourcedList.replaceChildren();
    sourcedBlock.hidden = true;
    results.setAttribute('aria-busy', 'true');
    setResultsStatus('Searching open collections…');
    try {
      const search = await import('./search');
      const raw: unknown = await search.searchArtworks(query, abort.signal);
      if (token !== searchToken) return;
      renderSourced(sanitise(raw), query, search.lastSearchNotes());
    } catch (error) {
      if (token !== searchToken) return;
      if (isAbort(error) || abort.signal.aborted) {
        shownQuery = null;
        return;
      }
      shownQuery = null;
      const retry = el('button', 'ink-button', 'Search again');
      retry.type = 'button';
      retry.addEventListener('click', () => void runSearch(query));
      // The search module explains a failure in plain words (offline, which collection did not answer).
      const explained = error instanceof Error && error.name === 'StudioSearchError' && error.message.trim() !== '';
      if (!explained) console.error(error);
      setResultsStatus(
        explained ? (error as Error).message : 'The open collections could not be searched just now. Check the connection and try again, or use a picture of your own.',
        [retry, ownPictureButton()],
      );
    } finally {
      if (token === searchToken) {
        results.removeAttribute('aria-busy');
        searchAbort = null;
      }
    }
  }

  function stopSearch(): void {
    if (searchAbort) {
      searchAbort.abort();
      searchAbort = null;
      searchToken += 1;
      shownQuery = null;
      results.removeAttribute('aria-busy');
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const query = queryInput.value.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY);
    if (query.length < 2) {
      queryInput.value = query;
      queryInput.setCustomValidity('Type a title, an artist or both (at least two letters).');
      queryInput.reportValidity();
      return;
    }
    options.setQuery(query);
    void runSearch(query);
  });
  queryInput.addEventListener('input', () => queryInput.setCustomValidity(''));
  queryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && queryInput.value !== '') {
      e.preventDefault();
      queryInput.value = '';
    }
  });

  // ------------------------------------------------------------ examples

  /** Thumbnails load only once the row is first shown: the page itself fetches none. */
  let triedLoaded = false;
  let libraryCount = 0;
  const showExamples = (query: string) => {
    const show = query === '' && libraryCount === 0;
    trySection.hidden = !show;
    if (!show || triedLoaded) return;
    triedLoaded = true;
    const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
    for (const link of trySection.querySelectorAll<HTMLAnchorElement>('[data-thumb]')) {
      const img = link.querySelector('img');
      if (img) {
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = `${base}studio-search/recognized/${link.dataset.thumb}`;
        img.addEventListener('error', () => link.classList.add('is-missing'), { once: true });
      }
    }
  };
  trySection.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('a[data-query]');
    if (!link || !plainClick(e)) return;
    e.preventDefault();
    const query = link.dataset.query ?? '';
    // A new history entry, so Back returns to the empty creator and Forward to these results.
    history.pushState(history.state, '', link.href);
    queryInput.value = query;
    queryInput.setCustomValidity('');
    options.setQuery(query);
    trySection.hidden = true;
    void runSearch(query);
    results.scrollIntoView({ block: 'nearest' });
  });

  // ------------------------------------------------------------ library

  function releaseLibrary(): void {
    for (const url of libraryUrls) URL.revokeObjectURL(url);
    libraryUrls = [];
  }

  function libraryItem(record: StudioWorldRecord): HTMLLIElement {
    const item = el('li', 'keep');
    item.dataset.studio = record.id;
    const link = el('a', 'keep-link');
    link.href = options.hrefStudio(record.id);
    link.addEventListener('click', (e) => {
      if (!plainClick(e)) return;
      e.preventDefault();
      options.openStudio(record.id);
    });
    const frame = el('span', 'keep-frame');
    const img = el('img');
    img.alt = '';
    img.decoding = 'async';
    const url = URL.createObjectURL(record.thumb);
    libraryUrls.push(url);
    img.src = url;
    frame.append(img);
    const meta = record.origin === 'upload'
      ? `Your picture · ${formatDate(record.createdAt)}`
      : `${[record.source?.artist, record.source?.source].filter(Boolean).join(' · ')}`;
    link.append(frame, el('span', 'keep-title', record.title), el('span', 'keep-meta', meta));

    const remove = el('button', 'text-button keep-remove', 'Remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove “${record.title}” from this browser`);
    remove.addEventListener('click', () => void removeRecord(record, item));
    item.append(link, remove);
    return item;
  }

  async function renderLibrary(): Promise<void> {
    const token = ++libraryToken;
    const store = await studioStore();
    const records = await store.list();
    if (token !== libraryToken || !active) return;
    releaseLibrary();
    libraryList.replaceChildren(...records.map(libraryItem));
    library.hidden = records.length === 0;
    libraryCount = records.length;
    showExamples(queryInput.value.trim());
    const tabOnly = store.mode === 'tab';
    libraryNote.textContent = tabOnly
      ? 'This browser is not keeping site data, so these last only while this tab is open.'
      : 'Kept in this browser only; nothing is uploaded. Clearing this site’s data removes them.';
    ownNote.dataset.tab = String(tabOnly);
    if (pendingFocusStudio) {
      const link = libraryList.querySelector<HTMLAnchorElement>(`[data-studio="${pendingFocusStudio}"] .keep-link`);
      pendingFocusStudio = null;
      if (link) {
        link.focus({ preventScroll: true });
        link.scrollIntoView({ block: 'center' });
      }
    }
  }

  async function removeRecord(record: StudioWorldRecord, item: HTMLLIElement): Promise<void> {
    const siblings = [...libraryList.children];
    const at = siblings.indexOf(item);
    try {
      await (await studioStore()).remove(record.id);
    } catch (error) {
      console.error(error);
      libraryStatus.textContent = `“${record.title}” could not be removed.`;
      return;
    }
    if (!active) return;
    libraryStatus.textContent = `Removed “${record.title}” from this browser.`;
    item.remove();
    const rest = [...libraryList.querySelectorAll<HTMLAnchorElement>('.keep-link')];
    library.hidden = rest.length === 0;
    const next = rest[Math.min(at, rest.length - 1)];
    if (next) next.focus();
    else title.focus();
  }

  // ------------------------------------------------------------ lifecycle

  return {
    activate(opts) {
      active = true;
      root.dataset.ready = 'true';
      const query = opts.query.slice(0, MAX_QUERY);
      queryInput.disabled = false;
      queryInput.value = query;
      queryInput.setCustomValidity('');
      ownNote.querySelector('[data-limit]')?.replaceChildren(`${Math.round(MAX_FILE_BYTES / (1024 * 1024))} MB`);
      if (opts.notice === 'missing') {
        setProgress('notice', 'That world is not in this browser. Worlds made here are kept only in the browser that made them, until removed.');
      } else if (!job) {
        clearProgress();
      }
      if (query === '') {
        stopSearch();
        shownQuery = null;
        results.hidden = true;
      } else if (query !== shownQuery) {
        void runSearch(query);
      }
      pendingFocusStudio = opts.focusStudio ?? null;
      showExamples(query);
      void renderLibrary().catch((error: unknown) => console.error(error));
      if (opts.file) startFile(opts.file);
      if (!pendingFocusStudio) title.focus({ preventScroll: true });
    },
    deactivate() {
      if (!active) return;
      active = false;
      cancelJob();
      stopSearch();
      libraryToken += 1;
      releaseLibrary();
      libraryList.replaceChildren();
      dragDepth = 0;
      drop.classList.remove('is-over');
      clearProgress();
    },
    handleEscape() {
      if (!cancelJob()) return false;
      setProgress('notice', 'Cancelled. Nothing was kept.');
      return true;
    },
  };
}
