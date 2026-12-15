import './styles.css';
import { artistIndex, artPath, external, isStudy, matches, parseWorldId, worldEntry, worlds, type CatalogEntry, type ExternalEntry, type WorldEntry, type WorldId } from './catalog';
import { STUDIO_ID_PATTERN, studioStore, type StudioWorldRecord } from './studio/storage';
import type { StudioUi } from './studio/ui';
import type { Viewer, ViewerStatus } from './viewer';
import { namedView, parseViewName } from './views';
import { hasScene, loadWorldFactory, MissingSceneError } from './world';

// The gallery must stay free of three.js: ./viewer and ./review are imported
// on demand when a world opens. Only types are imported from them above.
// The create page (./studio/ui), the open-collection search and the
// image-built worlds (./studio/image-world) load on demand too; only the
// small local store (./studio/storage, no network) is part of this entry.

const params = new URLSearchParams(location.search);
/** ?review=1 — chrome-free evidence mode with window.__paintingReview. */
const reviewMode = params.get('review') === '1';
/** ?joystick=1 — always show the touch pad, also in review mode. */
const forceJoystick = params.get('joystick') === '1';
/** ?dpr=N — override the pixel ratio cap (e.g. 1 for fast captures). */
const dprOverride = Number(params.get('dpr'));

const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
/** Phones get a lower cap: dense screens cost fill rate for little visible gain. */
const PIXEL_RATIO_CAP = dprOverride > 0 ? dprOverride : coarsePointer ? 1.5 : 2;

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function newTabHint(): HTMLSpanElement {
  return el('span', 'sr-only', ' (opens in a new tab)');
}

const root = document.documentElement;
const gallery = $('gallery');
const stage = $('stage');
const stageView = $('stage-view');
const poster = $<HTMLImageElement>('stage-poster');
const statusBox = $('stage-status');
const statusText = $('stage-status-text');
const statusActions = $('stage-status-actions');
const retryButton = $<HTMLButtonElement>('retry');
const statusOriginal = $<HTMLButtonElement>('status-original');
const stageCancel = $<HTMLButtonElement>('stage-cancel');
const worldKind = $('world-kind');
const createPage = $('create');
const originalDialog = $<HTMLDialogElement>('original');
const compareDialog = $<HTMLDialogElement>('compare');

root.classList.toggle('review', reviewMode);
root.classList.toggle('show-joystick', forceJoystick);
history.scrollRestoration = 'manual';

// ================================================================ routing

type Route =
  | { kind: 'gallery' }
  /** `view` is a named entry view of that world (src/views.ts), never an arbitrary pose. */
  | { kind: 'world'; id: WorldId; view?: string }
  /** The create page; `query` is the last search submitted there. */
  | { kind: 'create'; query: string }
  /** A world made in the studio and kept in this browser. */
  | { kind: 'studio'; id: string };

interface HistoryState {
  world?: WorldId;
  studio?: string;
  create?: boolean;
  /** This entry was pushed from the gallery, so Back returns there. */
  fromGallery?: boolean;
  /** This entry was pushed from the create page. */
  fromCreate?: boolean;
  /** Gallery scroll position to restore. */
  scrollY?: number;
}

/** What the page shows besides the route itself (not part of the address). */
interface RenderExtra {
  /** A picture chosen in the gallery, to prepare on the create page. */
  file?: File;
  /** The ?studio= link named a world this browser does not have. */
  notice?: 'missing';
}

const MAX_QUERY = 200;

function historyState(): HistoryState {
  const state: unknown = history.state;
  return state && typeof state === 'object' ? (state as HistoryState) : {};
}

function stateFor(route: Route): HistoryState {
  if (route.kind === 'world') return { world: route.id };
  if (route.kind === 'studio') return { studio: route.id };
  if (route.kind === 'create') return { create: true };
  return {};
}

function parseStudioId(value: string): string | null {
  const id = value.trim().toLowerCase();
  return STUDIO_ID_PATTERN.test(id) ? id : null;
}

/**
 * Gallery at the root. ?world=<id> opens a world (or, for a work whose world
 * is not built, its original full window). ?create=1 (with &q=<query>) is the
 * create page and ?studio=<id> a world made there; a studio id this browser
 * cannot parse opens the create page. ?view=<name> beside a world picks one of
 * that world's few named entry views; any other name is ignored. A world beats
 * ?studio and ?create when they are combined, and ?view means nothing without
 * a world. The legacy #paris link and ?review=1
 * without a world both open Paris.
 */
function readRoute(): Route {
  const search = new URLSearchParams(location.search);
  const world = search.get('world');
  if (world !== null) {
    const id = parseWorldId(world);
    if (!id) return { kind: 'gallery' };
    const view = parseViewName(id, search.get('view'));
    return view ? { kind: 'world', id, view } : { kind: 'world', id };
  }
  const studio = search.get('studio');
  if (studio !== null) {
    const id = parseStudioId(studio);
    return id ? { kind: 'studio', id } : { kind: 'create', query: '' };
  }
  if (search.get('create') === '1') {
    return { kind: 'create', query: (search.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY) };
  }
  if (location.hash === '#paris') return { kind: 'world', id: 'paris' };
  if (search.get('review') === '1') return { kind: 'world', id: 'paris' };
  return { kind: 'gallery' };
}

/** Same path, other parameters (joystick, dpr…) kept. */
function urlFor(route: Route): string {
  const url = new URL(location.href);
  url.hash = '';
  for (const key of ['world', 'view', 'studio', 'create', 'q']) url.searchParams.delete(key);
  if (route.kind === 'world') {
    url.searchParams.set('world', route.id);
    if (route.view) url.searchParams.set('view', route.view);
  } else if (route.kind === 'studio') {
    url.searchParams.set('studio', route.id);
  } else {
    if (route.kind === 'create') {
      url.searchParams.set('create', '1');
      if (route.query !== '') url.searchParams.set('q', route.query);
    }
    url.searchParams.delete('review');
  }
  return url.pathname + url.search;
}

let activeRoute: Route = { kind: 'gallery' };

/** Pushes a route; Back returns to the page it was opened from. */
function go(route: Route, extra: RenderExtra = {}): void {
  const from = activeRoute.kind;
  if (from === 'gallery') history.replaceState({ ...historyState(), scrollY: window.scrollY }, '');
  const state: HistoryState = { ...stateFor(route), ...(from === 'gallery' ? { fromGallery: true } : {}), ...(from === 'create' ? { fromCreate: true } : {}) };
  history.pushState(state, '', urlFor(route));
  render(route, extra);
}

function openWorld(id: WorldId): void {
  go({ kind: 'world', id });
}

function backToGallery(): void {
  if (historyState().fromGallery) {
    history.back(); // popstate renders the gallery and restores its scroll
  } else {
    history.pushState({} satisfies HistoryState, '', urlFor({ kind: 'gallery' }));
    render({ kind: 'gallery' });
  }
}

/** What is on the stage: an authored world, or a studio world (with its record once read). */
type StageSubject = { kind: 'world'; id: WorldId } | { kind: 'studio'; id: string };

let current: StageSubject | null = null;
/** The page or world left most recently, so returning can restore focus there. */
let lastLeft: StageSubject | { kind: 'create' } | null = null;
/** Increments on every route change and retry; stale async work checks it. */
let routeToken = 0;
/**
 * The named entry view the current world was asked to open at, until that world
 * is ready (or the visitor leaves). It belongs to one world, so another world
 * never inherits it, and a later Retry after a walk does not reuse it.
 */
let entryView: { world: WorldId; name: string } | null = null;

function render(route: Route, extra: RenderExtra = {}): void {
  activeRoute = route;
  if (route.kind === 'world') showWorld(route.id, route.view);
  else if (route.kind === 'studio') showStudio(route.id);
  else if (route.kind === 'create') showCreate(route, extra);
  else showGallery();
}

window.addEventListener('popstate', () => render(readRoute()));

// ================================================================ gallery

const works = $<HTMLUListElement>('works');
const elsewhereList = $<HTMLUListElement>('elsewhere-list');
const search = $<HTMLInputElement>('search');
const artistSelect = $<HTMLSelectElement>('artist');
const searchCount = $('search-count');
const searchEmpty = $('search-empty');
/**
 * What the gallery lists: only works whose scene module is in this build,
 * plus the credited external reference. Catalogue rows still waiting for their
 * scene are not shown, counted, searched or offered in the artist list; a
 * direct ?world=<id> link to one still opens its original with a clear status.
 */
const listedWorlds: readonly WorldEntry[] = worlds.filter((w) => hasScene(w.id));
const listed: readonly CatalogEntry[] = [...listedWorlds, ...external];

/** Collection filter: every work, the hand-built worlds, or the NGA depth studies. */
type Collection = 'all' | 'built' | 'studies';
const COLLECTION_LABEL: Record<Collection, string> = { all: '', built: 'Hand-built', studies: 'Depth studies' };
const studyCount = listedWorlds.filter((w) => isStudy(w.id)).length;
const collectionCounts: Record<Collection, number> = {
  all: listedWorlds.length,
  built: listedWorlds.length - studyCount,
  studies: studyCount,
};
const collectionChips = [...document.querySelectorAll<HTMLButtonElement>('#collection [data-collection]')];
const studyNote = $('study-note');
let collection: Collection = 'all';

function isCollection(value: string | null | undefined): value is Collection {
  return value === 'all' || value === 'built' || value === 'studies';
}

/** ?collection=studies or ?collection=built prefilters; anything else means all. */
function readCollection(): Collection {
  const value = new URLSearchParams(location.search).get('collection');
  return isCollection(value) && value !== 'all' ? value : 'all';
}

function inCollection(entry: CatalogEntry): boolean {
  if (collection === 'all') return true;
  if (entry.kind === 'external') return false;
  return (collection === 'studies') === isStudy(entry.id);
}

/** Gallery nodes by catalogue entry (world ids and external ids may coincide). */
const cards = new Map<CatalogEntry, HTMLLIElement>();
const worldCards = new Map<WorldId, HTMLLIElement>();
/** Cards drawn above the fold on a typical first screen load eagerly. */
const EAGER_CARDS = 3;

/**
 * Compact thumbnail first; swapped for the original only when the card is
 * drawn so large that the thumbnail would look soft (below 1.25 image pixels
 * per CSS pixel), and as a fallback when the thumbnail is missing. With up to
 * dozens of works this keeps the index to thumbnails on phones and most
 * screens.
 */
function loadCardImage(img: HTMLImageElement, entry: WorldEntry, frame: HTMLElement): void {
  const original = artPath(entry.id, 'original.jpg');
  let upgraded = false;
  img.addEventListener('load', () => {
    if (upgraded) return;
    const needed = img.clientWidth * Math.min(window.devicePixelRatio || 1, 1.25);
    if (img.naturalWidth > 0 && img.naturalWidth < needed) {
      upgraded = true;
      const sharp = new Image();
      sharp.src = original;
      sharp.decode().then(() => { img.src = original; }, () => undefined);
    }
  });
  img.addEventListener('error', () => {
    if (!upgraded) {
      upgraded = true;
      img.src = original;
    } else {
      frame.classList.add('is-missing');
    }
  });
  img.src = artPath(entry.id, 'thumb.webp');
}

function renderCard(entry: WorldEntry, index: number): HTMLLIElement {
  const item = el('li', `work work-${entry.id}`);
  item.dataset.id = entry.id;
  // Shared by the row layout (width in proportion) and the image box.
  item.style.setProperty('--ar', String(entry.size[0] / entry.size[1]));
  const link = el('a', 'work-link');
  link.href = urlFor({ kind: 'world', id: entry.id });
  link.setAttribute('aria-labelledby', `work-title-${entry.id} work-by-${entry.id}`);
  const described = [`work-desc-${entry.id}`];

  const frame = el('span', 'work-frame');
  const img = el('img');
  img.alt = '';
  img.width = entry.size[0];
  img.height = entry.size[1];
  img.decoding = 'async';
  img.loading = index < EAGER_CARDS ? 'eager' : 'lazy';
  if (index < 2) img.fetchPriority = 'high';
  frame.append(img);
  const missing = el('span', 'work-frame-missing', entry.title);
  missing.setAttribute('aria-hidden', 'true');
  frame.append(missing);
  loadCardImage(img, entry, frame);

  const caption = el('span', 'work-caption');
  const title = el('span', 'work-title', entry.title);
  title.id = `work-title-${entry.id}`;
  const by = el('span', 'work-by', `${entry.artist}, ${entry.date}`);
  by.id = `work-by-${entry.id}`;
  if (isStudy(entry.id)) by.append(' · ', el('span', 'work-study', 'Depth study'));
  const desc = el('span', 'work-desc', entry.description);
  desc.id = `work-desc-${entry.id}`;
  caption.append(title, by, desc);
  link.setAttribute('aria-describedby', described.join(' '));
  link.append(frame, caption);

  link.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openWorld(entry.id);
  });
  item.append(link);
  return item;
}

function renderExternal(entry: ExternalEntry): HTMLLIElement {
  const item = el('li', 'index-entry');
  item.dataset.id = entry.id;
  const link = el('a', 'index-link');
  link.href = entry.href;
  link.target = '_blank';
  link.rel = 'noopener';
  const title = el('cite', 'index-title', entry.title);
  link.append(title, el('span', 'index-arrow', '↗'), newTabHint());
  link.querySelector('.index-arrow')?.setAttribute('aria-hidden', 'true');
  item.append(
    link,
    el('span', 'index-by', `${entry.artist}, ${entry.date}`),
    el('span', 'index-museum', entry.museum),
    el('span', 'index-credit', `A walkable world made and hosted by ${entry.worldBy}, on their own site.`),
  );
  return item;
}

listedWorlds.forEach((entry, i) => {
  const card = renderCard(entry, i);
  cards.set(entry, card);
  worldCards.set(entry.id, card);
  works.append(card);
});
for (const entry of external) {
  const item = renderExternal(entry);
  cards.set(entry, item);
  elsewhereList.append(item);
}
$('elsewhere').hidden = external.length === 0;

// Derived, never hand-counted: the collection line and the artist list.
{
  const total = listedWorlds.length;
  $('collection-count').textContent = `${total} ${total === 1 ? 'world' : 'worlds'} to walk into`;

  const artists = artistIndex(listed);
  for (const { artist, count } of artists) {
    const option = el('option', undefined, count > 1 ? `${artist} (${count})` : artist);
    option.value = artist;
    artistSelect.append(option);
  }
  $('artist-field').hidden = artists.length < 2;
}

function applyFilters(): void {
  const query = search.value.trim();
  const artist = artistSelect.value;
  let shown = 0;
  let shownElsewhere = 0;
  for (const entry of listed) {
    const ok = (artist === '' || entry.artist === artist) && inCollection(entry) && matches(entry, query);
    const node = cards.get(entry);
    if (node) node.hidden = !ok;
    if (ok) {
      shown += 1;
      if (entry.kind === 'external') shownElsewhere += 1;
    }
  }
  const filtered = query !== '' || artist !== '' || collection !== 'all';
  works.hidden = shown - shownElsewhere === 0;
  $('elsewhere').hidden = shownElsewhere === 0;
  searchEmpty.hidden = shown > 0;
  const parts = [query !== '' ? `“${query}”` : '', artist !== '' ? `by ${artist}` : '', COLLECTION_LABEL[collection]].filter(Boolean);
  $('search-empty-text').textContent = `Nothing in the collection matches ${parts.join(' ')}.`;
  const scope = collection === 'all' ? listed.length : collectionCounts[collection];
  searchCount.textContent = !filtered ? '' : shown === 0 ? 'No matches' : `${shown} of ${scope}`;
  // Not in the collection: offer to look further, never to conjure a match.
  const wanted = query.replace(/\s+/g, ' ').slice(0, MAX_QUERY);
  searchCreate.hidden = wanted === '';
  searchCreate.textContent = `Look for “${wanted}” in open collections`;
  searchCreate.href = urlFor({ kind: 'create', query: wanted });
}

/**
 * Sets the collection filter, its buttons and the study note, and keeps the
 * address in step with replaceState: other parameters and the history state
 * (including the gallery scroll position) are left as they are.
 */
function setCollection(next: Collection, updateUrl: boolean): void {
  collection = next;
  for (const chip of collectionChips) {
    const on = chip.dataset.collection === next;
    chip.setAttribute('aria-pressed', String(on));
  }
  studyNote.hidden = next !== 'studies';
  if (updateUrl) {
    const url = new URL(location.href);
    if (next === 'all') url.searchParams.delete('collection');
    else url.searchParams.set('collection', next);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }
  applyFilters();
}

function clearFilters(): void {
  search.value = '';
  artistSelect.value = '';
  setCollection('all', true);
}

for (const chip of collectionChips) {
  chip.addEventListener('click', () => {
    const value = chip.dataset.collection;
    if (isCollection(value)) setCollection(value, true);
  });
}
$('study-note-count').textContent = String(studyCount);
$<HTMLAnchorElement>('study-walks').href = import.meta.env.BASE_URL + 'review/studies/';
for (const kind of ['all', 'built', 'studies'] as const) {
  const count = document.querySelector(`#collection [data-collection="${kind}"] .finder-chip-count`);
  if (count) count.textContent = String(collectionCounts[kind]);
}

$('finder').addEventListener('submit', (e) => e.preventDefault());
search.addEventListener('input', applyFilters);
artistSelect.addEventListener('change', applyFilters);
search.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && search.value !== '') {
    search.value = '';
    applyFilters();
  }
});
$('search-clear').addEventListener('click', () => {
  clearFilters();
  search.focus();
});

function showGallery(): void {
  leaveStage();
  leaveCreate();
  gallery.hidden = false;
  document.title = 'Painting Worlds';
  // Back or Forward may arrive with a different ?collection; the URL decides.
  setCollection(readCollection(), false);
  // Restore the reading position, then return focus to what was just left.
  const y = historyState().scrollY ?? 0;
  const link = lastLeft?.kind === 'world'
    ? worldCards.get(lastLeft.id)?.querySelector<HTMLAnchorElement>('a')
    : lastLeft
      ? createLink
      : null;
  link?.focus({ preventScroll: true });
  window.scrollTo(0, y);
}

// ---------------------------------------------------------------- create entrance

const createLink = $<HTMLAnchorElement>('create-link');
const searchCreate = $<HTMLAnchorElement>('search-create');
const searchUpload = $<HTMLInputElement>('search-upload');

createLink.href = urlFor({ kind: 'create', query: '' });
createLink.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go({ kind: 'create', query: '' });
});
searchCreate.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go({ kind: 'create', query: search.value.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY) });
});
$('search-upload-button').addEventListener('click', () => searchUpload.click());
searchUpload.addEventListener('change', () => {
  const file = searchUpload.files?.[0];
  searchUpload.value = '';
  // One action: the picture is checked and prepared on the create page straight away.
  if (file) go({ kind: 'create', query: '' }, { file });
});

// ================================================================ create page

let studioUi: StudioUi | null = null;
let studioUiPromise: Promise<StudioUi> | null = null;
let createShown = false;

function loadStudioUi(): Promise<StudioUi> {
  studioUiPromise ??= import('./studio/ui').then(({ createStudioUi }) => {
    studioUi = createStudioUi({
      root: createPage,
      worlds: listedWorlds,
      hrefWorld: (id) => urlFor({ kind: 'world', id }),
      hrefStudio: (id) => urlFor({ kind: 'studio', id }),
      openWorld: (id) => go({ kind: 'world', id }),
      openStudio: (id) => go({ kind: 'studio', id }),
      setQuery: (query) => {
        activeRoute = { kind: 'create', query };
        history.replaceState({ ...historyState(), create: true }, '', urlFor(activeRoute));
      },
    });
    return studioUi;
  });
  const pending = studioUiPromise;
  pending.catch(() => {
    if (studioUiPromise === pending) studioUiPromise = null;
  });
  return pending;
}

function leaveCreate(): void {
  if (!createShown) return;
  createShown = false;
  studioUi?.deactivate();
  createPage.hidden = true;
}

function showCreate(route: { kind: 'create'; query: string }, extra: RenderExtra): void {
  const back = lastLeft;
  leaveStage();
  const token = routeToken;
  gallery.hidden = true;
  createPage.hidden = false;
  createShown = true;
  lastLeft = { kind: 'create' };
  document.title = 'Create a world | Painting Worlds';
  window.scrollTo(0, 0);
  // Until the creator script has activated, the query field is disabled in markup and shows the routed
  // query (or nothing), so nothing a visitor types can be lost to activation.
  const queryField = $('create-query') as HTMLInputElement;
  if (!studioUi) {
    queryField.disabled = true;
    queryField.value = route.query.slice(0, 200);
    createPage.setAttribute('aria-busy', 'true');
    $('create-progress').dataset.state = extra.notice === 'missing' ? 'notice' : 'busy';
    $('create-progress-text').textContent = extra.notice === 'missing'
      ? 'That world is not in this browser. Worlds made here are kept only in the browser that made them, until removed.'
      : 'Opening the search…';
  } else {
    createPage.removeAttribute('aria-busy');
  }
  void loadStudioUi().then(
    (ui) => {
      if (token !== routeToken || !createShown) return;
      createPage.removeAttribute('aria-busy');
      ui.activate({
        query: route.query,
        file: extra.file ?? null,
        notice: extra.notice ?? null,
        focusStudio: back?.kind === 'studio' ? back.id : null,
      });
    },
    (error: unknown) => {
      console.error(error);
      if (token !== routeToken || !createShown) return;
      createPage.setAttribute('aria-busy', 'false');
      $('create-progress').dataset.state = 'error';
      $('create-progress-text').textContent = 'The studio could not be opened. Check the connection and reload the page.';
    },
  );
  $('create-title').focus({ preventScroll: true });
}

// Until the create page's script has loaded, a picture dropped on it must not replace the page.
for (const type of ['dragover', 'drop'] as const) {
  createPage.addEventListener(type, (e) => {
    if (!studioUi && e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
}

$('create-back').setAttribute('href', urlFor({ kind: 'gallery' }));
$('create-back').addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  backToGallery();
});

// ================================================================ world

let viewer: Viewer | null = null;
let viewerPromise: Promise<Viewer> | null = null;

/** Creates the renderer once, on the first world; reused for every later world. */
function ensureViewer(): Promise<Viewer> {
  viewerPromise ??= (async () => {
    const [{ Viewer: ViewerClass }, review] = await Promise.all([
      import('./viewer'),
      reviewMode ? import('./review') : Promise.resolve(null),
    ]);
    const created = new ViewerClass({
      view: stageView,
      joystick: reviewMode && !forceJoystick ? null : $('joystick'),
      jumpButton: reviewMode && !forceJoystick ? null : $('jump'),
      pixelRatioCap: PIXEL_RATIO_CAP,
      onStatus: showStatus,
      onTouchSeen: () => root.classList.add('has-touch'),
    });
    review?.installReviewApi(created);
    viewer = created;
    return created;
  })();
  const pending = viewerPromise;
  pending.catch(() => {
    if (viewerPromise === pending) viewerPromise = null;
  });
  return pending;
}

const isStudio = (): boolean => current?.kind === 'studio';

function showStatus(status: ViewerStatus, error?: unknown): void {
  if (current === null) {
    stage.dataset.status = 'idle';
    return;
  }
  stage.dataset.status = status;
  for (const button of stage.querySelectorAll<HTMLButtonElement>('[data-reset], #open-compare, #turn-around')) {
    button.disabled = status !== 'ready';
  }
  const studio = isStudio();
  const opening = status === 'loading' || status === 'idle';
  statusBox.hidden = status === 'ready';
  // A studio world can take a while to build: it can be cancelled while it does.
  statusActions.hidden = !(status === 'error' || (studio && opening));
  stageCancel.hidden = !(studio && opening);
  statusOriginal.hidden = status !== 'error';
  retryButton.hidden = status !== 'error';
  if (opening) {
    statusText.textContent = !studio ? 'Opening the world…' : stageRecord ? 'Building a world from the picture…' : 'Opening your world…';
  }
  if (status === 'error') {
    const missing = error instanceof MissingSceneError;
    statusText.textContent = studio
      ? 'The world could not be built from this picture.'
      : missing
        ? 'This world is not open yet. Its original is here to look at.'
        : 'The world could not be opened.';
    retryButton.hidden = missing;
  }
}

function showUnsupported(): void {
  stage.dataset.status = 'error';
  statusBox.hidden = false;
  statusActions.hidden = false;
  retryButton.hidden = true;
  stageCancel.hidden = true;
  statusOriginal.hidden = false;
  statusText.textContent = 'This browser cannot display the world (WebGL is unavailable). The original is here to look at.';
}

async function startWorld(id: WorldId): Promise<void> {
  const token = ++routeToken;
  showStatus('loading');
  let active: Viewer;
  try {
    active = await ensureViewer();
  } catch (error) {
    console.error(error);
    if (token === routeToken) showUnsupported();
    return;
  }
  if (token !== routeToken || current?.kind !== 'world' || current.id !== id) return;
  active.controls.setEnabled(true);
  // Only this world's own named view, looked up in src/views.ts; the viewer
  // checks it against the built world and otherwise opens at the start pose.
  const view = entryView?.world === id ? namedView(id, entryView.name) : null;
  await active.load(() => loadWorldFactory(id), view);
  if (token === routeToken && active.currentStatus === 'ready') entryView = null;
}

let sourceHidden = sessionStorage.getItem('pw-source-hidden') === '1';

function setSourceHidden(hidden: boolean, moveFocus = false): void {
  sourceHidden = hidden;
  sessionStorage.setItem('pw-source-hidden', hidden ? '1' : '0');
  $('source').hidden = hidden;
  $('source-show').hidden = !hidden;
  if (moveFocus) $(hidden ? 'source-show' : 'source-hide').focus();
}

function fillCredits(entry: WorldEntry): void {
  const box = $('original-credits');
  const line = el('p', 'credit-work');
  line.append(el('cite', undefined, entry.title), `, ${entry.artist}, ${entry.date}. ${entry.medium}.`);
  const about = el('p', 'credit-about', entry.description);

  const held = el('p', 'credit-museum');
  const museumLink = el('a', undefined, entry.museum);
  museumLink.href = entry.href;
  museumLink.target = '_blank';
  museumLink.rel = 'noopener';
  museumLink.append(newTabHint());
  held.append(museumLink, `, ${entry.credit}. Public domain.`);

  const parts: HTMLElement[] = [line, about, held];
  const more: Array<{ label: string; href: string; detail?: string; external: boolean }> = (entry.links ?? []).map((l) => ({ ...l, external: true }));
  if (entry.sheet) more.push({ label: 'The full museum sheet', href: `${import.meta.env.BASE_URL}${entry.sheet}`, detail: 'uncropped', external: false });
  if (more.length > 0) {
    const list = el('ul', 'credit-links');
    for (const item of more) {
      const li = el('li');
      const a = el('a', undefined, item.label);
      a.href = item.href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.append(newTabHint());
      li.append(a);
      if (item.detail) li.append(el('span', 'credit-detail', ` ${item.detail}`));
      list.append(li);
    }
    parts.push(list);
  }
  parts.push(el('p', 'credit-note', entry.note));
  box.replaceChildren(...parts);
}

// ---------------------------------------------------------------- stage lifecycle

/** The studio record on the stage and the object URL of its picture (poster, source, original, compare). */
let stageRecord: StudioWorldRecord | null = null;
let stageImageUrl: string | null = null;
/** Cancels the image world being built (passed to createImageWorld). */
let buildAbort: AbortController | null = null;

function releaseStageImage(): void {
  buildAbort?.abort();
  buildAbort = null;
  stageRecord = null;
  if (!stageImageUrl) return;
  for (const id of ['stage-poster', 'source-thumb', 'original-image', 'compare-original']) $<HTMLImageElement>(id).removeAttribute('src');
  URL.revokeObjectURL(stageImageUrl);
  stageImageUrl = null;
}

/** Back to a page: the renderer stays, the world and any studio picture are released. */
function leaveStage(): void {
  routeToken += 1;
  current = null;
  entryView = null;
  closeDialogs();
  if (viewer) {
    viewer.controls.setEnabled(false);
    viewer.unload();
  }
  releaseStageImage();
  root.classList.remove('in-world');
  stage.hidden = true;
  poster.removeAttribute('src');
}

function enterStage(subject: StageSubject): void {
  leaveCreate();
  current = subject;
  if (subject.kind !== 'world') entryView = null;
  lastLeft = subject;
  closeDialogs();
  root.classList.add('in-world');
  gallery.hidden = true;
  stage.hidden = false;
  stage.dataset.kind = subject.kind;
  worldKind.hidden = subject.kind !== 'studio';
}

function showWorld(id: WorldId, view?: string): void {
  const entry = worldEntry(id);
  const changed = current?.kind !== 'world' || current.id !== id;
  if (changed) releaseStageImage();
  enterStage({ kind: 'world', id });
  entryView = view ? { world: id, name: view } : null;
  document.title = `${entry.title}, ${entry.artist} | Painting Worlds`;

  if (changed || !poster.getAttribute('src')) {
    const original = artPath(id, 'original.jpg');
    const longAlt = `${entry.artist}, ${entry.title}, ${entry.date}`;
    stage.style.setProperty('--ar', String(entry.size[0] / entry.size[1]));
    poster.src = original;
    $('world-title').textContent = entry.title;
    $('world-by').textContent = `${entry.artist}, ${entry.date}`;
    stageView.setAttribute('aria-label', `World: ${entry.title}`);

    const thumb = $<HTMLImageElement>('source-thumb');
    thumb.onerror = () => {
      thumb.onerror = null;
      thumb.src = original;
    };
    thumb.width = entry.size[0];
    thumb.height = entry.size[1];
    thumb.src = artPath(id, 'thumb.webp');
    thumb.alt = `Original: ${longAlt}`;
    $('source').style.setProperty('--ar', String(entry.size[0] / entry.size[1]));

    const big = $<HTMLImageElement>('original-image');
    big.src = original;
    big.alt = longAlt;
    big.width = entry.size[0];
    big.height = entry.size[1];
    $('original-title').textContent = entry.title;

    const compareOriginal = $<HTMLImageElement>('compare-original');
    compareOriginal.src = original;
    compareOriginal.alt = `Original: ${longAlt}`;
    fillCredits(entry);
  }
  setSourceHidden(sourceHidden);

  if (!reviewMode) stageView.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  void startWorld(id);
}

// ---------------------------------------------------------------- studio worlds

function fillStudioCredits(record: StudioWorldRecord): void {
  const parts: HTMLElement[] = [];
  const line = el('p', 'credit-work');
  if (record.source) {
    const s = record.source;
    line.append(el('cite', undefined, s.title), s.artist ? `, ${s.artist}.` : '.');
    parts.push(line);
    const held = el('p', 'credit-museum');
    if (s.sourceUrl) {
      const a = el('a', undefined, s.source);
      a.href = s.sourceUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.append(newTabHint());
      held.append(a);
    } else {
      held.append(s.source);
    }
    if (s.credit) held.append(`. ${s.credit.replace(/\.$/, '')}.`);
    parts.push(held);
  } else {
    line.append(el('cite', undefined, record.title), ', your picture.');
    parts.push(line, el('p', 'credit-about', 'Kept only in this browser. It has not been uploaded or published.'));
  }
  parts.push(el('p', 'credit-note', 'A studio world, built automatically from the picture’s own shapes and tones; it is not one of the collection’s worlds made by hand. What lies beyond the picture is imagined.'));
  $('original-credits').replaceChildren(...parts);
}

function fillStudio(record: StudioWorldRecord): void {
  releaseStageImage();
  const url = URL.createObjectURL(record.image);
  stageImageUrl = url;
  stageRecord = record;
  const { width: w, height: h } = record;
  const by = record.source ? [record.source.artist, record.source.source].filter(Boolean).join(' · ') : 'Your picture, kept in this browser';
  const longAlt = record.source ? [record.source.artist, record.source.title].filter(Boolean).join(', ') : `Your picture: ${record.title}`;
  document.title = `${record.title} (studio world) | Painting Worlds`;
  stage.style.setProperty('--ar', String(w / h));
  poster.src = url;
  $('world-title').textContent = record.title;
  $('world-by').textContent = by;
  stageView.setAttribute('aria-label', `Studio world: ${record.title}`);

  const thumb = $<HTMLImageElement>('source-thumb');
  thumb.onerror = null;
  thumb.width = w;
  thumb.height = h;
  thumb.src = url;
  thumb.alt = `Original: ${longAlt}`;
  $('source').style.setProperty('--ar', String(w / h));

  const big = $<HTMLImageElement>('original-image');
  big.src = url;
  big.alt = longAlt;
  big.width = w;
  big.height = h;
  $('original-title').textContent = record.title;

  const compareOriginal = $<HTMLImageElement>('compare-original');
  compareOriginal.src = url;
  compareOriginal.alt = `Original: ${longAlt}`;
  fillStudioCredits(record);
}

function showStudio(id: string): void {
  releaseStageImage();
  enterStage({ kind: 'studio', id });
  const token = ++routeToken;
  if (viewer) viewer.unload(); // nothing of the previous world stays on the canvas while the record is read
  poster.removeAttribute('src');
  $('world-title').textContent = '';
  $('world-by').textContent = '';
  stageView.setAttribute('aria-label', 'Studio world');
  document.title = 'Studio world | Painting Worlds';
  setSourceHidden(sourceHidden);
  showStatus('loading');
  if (!reviewMode) stageView.focus({ preventScroll: true });
  window.scrollTo(0, 0);

  void (async () => {
    let record: StudioWorldRecord | null = null;
    try {
      record = await (await studioStore()).get(id);
    } catch (error) {
      console.error(error);
    }
    if (token !== routeToken || current?.kind !== 'studio' || current.id !== id) return;
    if (!record) {
      // Made in another browser, removed, or this site's data was cleared.
      const route: Route = { kind: 'create', query: '' };
      history.replaceState({ ...historyState(), studio: undefined, create: true }, '', urlFor(route));
      activeRoute = route;
      showCreate(route, { notice: 'missing' });
      return;
    }
    fillStudio(record);
    void startStudio(record);
  })();
}

function decodePicture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  return image.decode().then(() => image);
}

async function startStudio(record: StudioWorldRecord): Promise<void> {
  const token = ++routeToken;
  buildAbort?.abort();
  const abort = new AbortController();
  buildAbort = abort;
  const url = stageImageUrl;
  showStatus('loading');
  let active: Viewer;
  try {
    active = await ensureViewer();
  } catch (error) {
    console.error(error);
    if (token === routeToken) showUnsupported();
    return;
  }
  if (token !== routeToken || current?.kind !== 'studio' || current.id !== record.id || !url) return;
  active.controls.setEnabled(true);
  await active.load(async () => {
    // The image-world module (and anything it needs) loads only here, for studio worlds.
    const [{ createImageWorld }, image] = await Promise.all([import('./studio/image-world'), decodePicture(url)]);
    abort.signal.throwIfAborted();
    return (scene) => createImageWorld(scene, image, { title: record.title, signal: abort.signal });
  });
}

$('back').addEventListener('click', backToGallery);
retryButton.addEventListener('click', () => {
  if (current?.kind === 'world') void startWorld(current.id);
  else if (current?.kind === 'studio' && stageRecord) void startStudio(stageRecord);
  else if (current?.kind === 'studio') showStudio(current.id);
});
stageCancel.addEventListener('click', () => {
  // Back to the create page it came from, or to a fresh one.
  if (historyState().fromCreate) history.back();
  else go({ kind: 'create', query: '' });
});
for (const button of stage.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
  button.addEventListener('click', () => {
    viewer?.reset();
    stageView.focus({ preventScroll: true });
  });
}
$('turn-around').addEventListener('click', () => {
  viewer?.turnAround();
  // Keep the keyboard on the scene after a click on the tool.
  if (!reviewMode) stageView.focus({ preventScroll: true });
});

$('source-hide').addEventListener('click', () => setSourceHidden(true, true));
$('source-show').addEventListener('click', () => setSourceHidden(false, true));

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || reviewMode) return;
  if (document.querySelector('dialog[open]')) return;
  if (current !== null) {
    e.preventDefault();
    backToGallery();
  } else if (createShown) {
    e.preventDefault();
    // First Esc cancels a picture being prepared; otherwise back to the gallery.
    if (!studioUi?.handleEscape()) backToGallery();
  }
});
window.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') root.classList.add('has-touch');
  root.classList.remove('kbd-nav');
}, { passive: true });
// The whole-window focus ring on the world appears only for keyboard navigation.
window.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') root.classList.add('kbd-nav');
});

// ================================================================ dialogs

function openDialog(dialog: HTMLDialogElement): void {
  viewer?.controls.releaseAll();
  if (!dialog.open) dialog.showModal();
}

function closeDialogs(): void {
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
}

for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog')) {
  for (const button of dialog.querySelectorAll('[data-close]')) {
    button.addEventListener('click', () => dialog.close());
  }
  // A click on the backdrop closes.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}

// Original, at native proportions; fit to the window or actual size.
const originalZoom = $<HTMLButtonElement>('original-zoom');
const originalScroll = $('original-scroll');
const originalImage = $<HTMLImageElement>('original-image');

function setActualSize(actual: boolean, focus?: { x: number; y: number }): void {
  originalZoom.setAttribute('aria-pressed', String(actual));
  originalZoom.textContent = actual ? 'Fit to window' : 'Actual size';
  originalScroll.classList.toggle('is-actual', actual);
  if (actual) {
    const point = focus ?? { x: 0.5, y: 0.5 };
    originalScroll.scrollLeft = point.x * originalImage.offsetWidth - originalScroll.clientWidth / 2;
    originalScroll.scrollTop = point.y * originalImage.offsetHeight - originalScroll.clientHeight / 2;
  }
}

for (const button of document.querySelectorAll('[data-open-original]')) {
  button.addEventListener('click', () => openDialog(originalDialog));
}
originalZoom.addEventListener('click', () => setActualSize(originalZoom.getAttribute('aria-pressed') !== 'true'));
originalDialog.addEventListener('close', () => setActualSize(false));

// Click zooms in at the clicked point (or back out); a mouse drag pans.
let pan: { id: number; x: number; y: number; moved: boolean } | null = null;
originalImage.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  pan = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
});
originalImage.addEventListener('pointermove', (e) => {
  if (!pan || pan.id !== e.pointerId || !originalScroll.classList.contains('is-actual')) return;
  const dx = e.clientX - pan.x;
  const dy = e.clientY - pan.y;
  if (!pan.moved && Math.hypot(dx, dy) < 4) return;
  if (!pan.moved) originalImage.setPointerCapture(e.pointerId);
  pan.moved = true;
  originalScroll.scrollLeft -= dx;
  originalScroll.scrollTop -= dy;
  pan.x = e.clientX;
  pan.y = e.clientY;
});
originalImage.addEventListener('pointerup', () => {
  if (pan?.moved) originalImage.addEventListener('click', (e) => e.stopImmediatePropagation(), { capture: true, once: true });
  pan = null;
});
originalImage.addEventListener('click', (e) => {
  const actual = originalScroll.classList.contains('is-actual');
  const rect = originalImage.getBoundingClientRect();
  setActualSize(!actual, { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height });
});

// Compare: wipe between the original and the world's starting view, both at
// the painting's native proportions.
const compareWorld = $('compare-world');
const compareFrame = $('compare-frame');
const compareSplit = $<HTMLInputElement>('compare-split');

function setSplit(percent: number): void {
  const value = Math.max(0, Math.min(100, percent));
  compareSplit.value = String(Math.round(value));
  compareFrame.style.setProperty('--split', `${value}%`);
}

$('open-compare').addEventListener('click', () => {
  const frame = viewer?.captureStartFrame();
  if (!frame || !current) return;
  frame.setAttribute('role', 'img');
  frame.setAttribute('aria-label', 'The world at its starting view');
  const size = current.kind === 'world' ? worldEntry(current.id).size : stageRecord ? [stageRecord.width, stageRecord.height] : null;
  if (!size) return;
  const [w, h] = size;
  compareFrame.style.setProperty('--ar', String(w / h));
  compareWorld.replaceChildren(frame);
  setSplit(50);
  openDialog(compareDialog);
});
compareSplit.addEventListener('input', () => setSplit(Number(compareSplit.value)));
compareFrame.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  compareFrame.setPointerCapture(e.pointerId);
  const move = (ev: PointerEvent) => {
    const rect = compareFrame.getBoundingClientRect();
    setSplit(((ev.clientX - rect.left) / rect.width) * 100);
  };
  move(e);
  const stop = () => {
    compareFrame.removeEventListener('pointermove', move);
    compareFrame.removeEventListener('pointerup', stop);
    compareFrame.removeEventListener('pointercancel', stop);
  };
  compareFrame.addEventListener('pointermove', move);
  compareFrame.addEventListener('pointerup', stop);
  compareFrame.addEventListener('pointercancel', stop);
});
compareDialog.addEventListener('close', () => compareWorld.replaceChildren());

// ================================================================ start

{
  const route = readRoute();
  const canonical = urlFor(route);
  // Normalise legacy and unknown links (#paris, ?world=unknown, ?world=Paris,
  // ?studio=<malformed>, ?create=1&q=<untidy>) in place.
  const loose =
    (route.kind === 'world' && params.has('world') && params.get('world') !== route.id) ||
    (route.kind === 'studio' && params.get('studio') !== route.id) ||
    (route.kind === 'create' && (params.has('studio') || params.has('review') || (params.get('q') ?? '') !== route.query));
  const missingStudio = route.kind === 'create' && params.has('studio');
  // A ?view the address cannot keep (no world, another world's name, an unknown
  // name or an untidy one), or a view link that also carries ?studio or ?create.
  const strayView =
    (params.has('view') && (route.kind !== 'world' || params.get('view') !== route.view)) ||
    (route.kind === 'world' && route.view !== undefined && (params.has('studio') || params.has('create')));
  if (location.hash === '#paris' || loose || strayView || (route.kind === 'gallery' && (params.has('world') || params.has('studio') || params.has('create')))) {
    history.replaceState(stateFor(route), '', canonical);
  } else {
    history.replaceState({ ...historyState(), ...stateFor(route) }, '');
  }
  setCollection(readCollection(), false);
  render(route, missingStudio ? { notice: 'missing' } : {});
}

window.addEventListener('pagehide', (e) => {
  if (!e.persisted) viewer?.dispose();
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    viewer?.dispose();
    delete window.__paintingReview;
  });
}
