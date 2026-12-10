import './styles.css';
import { artPath, catalog, external, isWorldId, matches, worldEntry, worlds, type ExternalEntry, type WorldEntry, type WorldId } from './catalog';
import type { Viewer, ViewerStatus } from './viewer';
import { hasScene, loadWorldFactory, MissingSceneError } from './world';

// The gallery must stay free of three.js: ./viewer and ./review are imported
// on demand when a world opens. Only types are imported from them above.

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
const originalDialog = $<HTMLDialogElement>('original');
const compareDialog = $<HTMLDialogElement>('compare');

root.classList.toggle('review', reviewMode);
root.classList.toggle('show-joystick', forceJoystick);
history.scrollRestoration = 'manual';

// ================================================================ routing

type Route = { kind: 'gallery' } | { kind: 'world'; id: WorldId };

interface HistoryState {
  world?: WorldId;
  /** This entry was pushed from the gallery, so Back returns there. */
  fromGallery?: boolean;
  /** Gallery scroll position to restore. */
  scrollY?: number;
}

function historyState(): HistoryState {
  const state: unknown = history.state;
  return state && typeof state === 'object' ? (state as HistoryState) : {};
}

/**
 * Gallery at the root. ?world=<id> opens a world. The legacy #paris link and
 * ?review=1 without a world both open Paris.
 */
function readRoute(): Route {
  const search = new URLSearchParams(location.search);
  const world = search.get('world');
  if (world !== null) return isWorldId(world) ? { kind: 'world', id: world } : { kind: 'gallery' };
  if (location.hash === '#paris') return { kind: 'world', id: 'paris' };
  if (search.get('review') === '1') return { kind: 'world', id: 'paris' };
  return { kind: 'gallery' };
}

/** Same path, other parameters (joystick, dpr…) kept. */
function urlFor(route: Route): string {
  const url = new URL(location.href);
  url.hash = '';
  if (route.kind === 'world') {
    url.searchParams.set('world', route.id);
  } else {
    url.searchParams.delete('world');
    url.searchParams.delete('review');
  }
  return url.pathname + url.search;
}

function openWorld(id: WorldId): void {
  history.replaceState({ ...historyState(), scrollY: window.scrollY }, '');
  history.pushState({ world: id, fromGallery: true } satisfies HistoryState, '', urlFor({ kind: 'world', id }));
  render({ kind: 'world', id });
}

function backToGallery(): void {
  if (historyState().fromGallery) {
    history.back(); // popstate renders the gallery and restores its scroll
  } else {
    history.pushState({} satisfies HistoryState, '', urlFor({ kind: 'gallery' }));
    render({ kind: 'gallery' });
  }
}

let currentWorld: WorldId | null = null;
let lastWorld: WorldId | null = null;
/** Increments on every route change and retry; stale async work checks it. */
let routeToken = 0;

function render(route: Route): void {
  if (route.kind === 'world') showWorld(route.id);
  else showGallery();
}

window.addEventListener('popstate', () => render(readRoute()));

// ================================================================ gallery

const works = $<HTMLUListElement>('works');
const elsewhereList = $<HTMLUListElement>('elsewhere-list');
const search = $<HTMLInputElement>('search');
const searchCount = $('search-count');
const searchEmpty = $('search-empty');
const cards = new Map<string, HTMLLIElement>();

/**
 * Compact thumbnail first; swapped for the original when the card is drawn
 * larger than the thumbnail can serve sharply, and as a fallback on error.
 */
function loadCardImage(img: HTMLImageElement, entry: WorldEntry, frame: HTMLElement): void {
  const original = artPath(entry.id, 'original.jpg');
  let upgraded = false;
  img.addEventListener('load', () => {
    if (img.naturalWidth && img.naturalHeight) {
      frame.style.setProperty('--ar', String(img.naturalWidth / img.naturalHeight));
    }
    if (upgraded) return;
    const needed = img.clientWidth * Math.min(window.devicePixelRatio || 1, 2);
    if (img.naturalWidth < needed * 0.85) {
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
  const link = el('a', 'work-link');
  link.href = urlFor({ kind: 'world', id: entry.id });
  link.setAttribute('aria-labelledby', `work-title-${entry.id} work-by-${entry.id}`);
  link.setAttribute('aria-describedby', `work-desc-${entry.id}`);

  const frame = el('span', 'work-frame');
  frame.style.setProperty('--ar', String(entry.size[0] / entry.size[1]));
  const img = el('img');
  img.alt = '';
  img.width = entry.size[0];
  img.height = entry.size[1];
  img.decoding = 'async';
  img.loading = index < 2 ? 'eager' : 'lazy';
  if (index === 0) img.fetchPriority = 'high';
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
  const desc = el('span', 'work-desc', entry.description);
  desc.id = `work-desc-${entry.id}`;
  const museum = el('span', 'work-museum', entry.museum);
  caption.append(title, by, desc, museum);
  if (!hasScene(entry.id)) {
    caption.append(el('span', 'work-note', 'The world is not in this build yet; the original opens full screen.'));
  }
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

worlds.forEach((entry, i) => {
  const card = renderCard(entry, i);
  cards.set(entry.id, card);
  works.append(card);
});
for (const entry of external) {
  const item = renderExternal(entry);
  cards.set(entry.id, item);
  elsewhereList.append(item);
}

function applySearch(): void {
  const query = search.value.trim();
  let shown = 0;
  let shownElsewhere = 0;
  for (const entry of catalog) {
    const ok = matches(entry, query);
    const node = cards.get(entry.id);
    if (node) node.hidden = !ok;
    if (ok) {
      shown += 1;
      if (entry.kind === 'external') shownElsewhere += 1;
    }
  }
  works.hidden = shown - shownElsewhere === 0;
  $('elsewhere').hidden = shownElsewhere === 0;
  searchEmpty.hidden = shown > 0;
  $('search-query').textContent = query;
  searchCount.textContent = query === '' ? '' : shown === 0 ? 'No matches' : `${shown} of ${catalog.length}`;
}

$('finder').addEventListener('submit', (e) => e.preventDefault());
search.addEventListener('input', applySearch);
search.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && search.value !== '') {
    search.value = '';
    applySearch();
  }
});
$('search-clear').addEventListener('click', () => {
  search.value = '';
  applySearch();
  search.focus();
});

function showGallery(): void {
  routeToken += 1;
  currentWorld = null;
  closeDialogs();
  if (viewer) {
    viewer.controls.setEnabled(false);
    viewer.unload();
  }
  root.classList.remove('in-world');
  stage.hidden = true;
  gallery.hidden = false;
  document.title = 'Painting Worlds';
  poster.removeAttribute('src');
  // Restore the reading position, then return focus to the painting just left.
  const y = historyState().scrollY ?? 0;
  const link = lastWorld ? cards.get(lastWorld)?.querySelector<HTMLAnchorElement>('a') : null;
  link?.focus({ preventScroll: true });
  window.scrollTo(0, y);
}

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

function showStatus(status: ViewerStatus, error?: unknown): void {
  if (currentWorld === null) {
    stage.dataset.status = 'idle';
    return;
  }
  stage.dataset.status = status;
  for (const button of stage.querySelectorAll<HTMLButtonElement>('[data-reset], #open-compare')) {
    button.disabled = status !== 'ready';
  }
  statusBox.hidden = status === 'ready';
  statusActions.hidden = status !== 'error';
  if (status === 'loading' || status === 'idle') statusText.textContent = 'Opening the world…';
  if (status === 'error') {
    const missing = error instanceof MissingSceneError;
    statusText.textContent = missing
      ? 'This world is not part of this build yet. The original is here to look at.'
      : 'The world could not be opened.';
    retryButton.hidden = missing;
  }
}

function showUnsupported(): void {
  stage.dataset.status = 'error';
  statusBox.hidden = false;
  statusActions.hidden = false;
  retryButton.hidden = true;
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
  if (token !== routeToken || currentWorld !== id) return;
  active.controls.setEnabled(true);
  await active.load(() => loadWorldFactory(id));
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

  const held = el('p', 'credit-museum');
  const museumLink = el('a', undefined, entry.museum);
  museumLink.href = entry.href;
  museumLink.target = '_blank';
  museumLink.rel = 'noopener';
  museumLink.append(newTabHint());
  held.append(museumLink, `, ${entry.credit}. Public domain.`);

  const parts: HTMLElement[] = [line, held];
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

function showWorld(id: WorldId): void {
  const entry = worldEntry(id);
  const changed = currentWorld !== id;
  currentWorld = id;
  lastWorld = id;
  closeDialogs();

  root.classList.add('in-world');
  gallery.hidden = true;
  stage.hidden = false;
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

$('back').addEventListener('click', backToGallery);
retryButton.addEventListener('click', () => {
  if (currentWorld) void startWorld(currentWorld);
});
for (const button of stage.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
  button.addEventListener('click', () => {
    viewer?.reset();
    stageView.focus({ preventScroll: true });
  });
}
$('source-hide').addEventListener('click', () => setSourceHidden(true, true));
$('source-show').addEventListener('click', () => setSourceHidden(false, true));

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || currentWorld === null || reviewMode) return;
  if (document.querySelector('dialog[open]')) return;
  e.preventDefault();
  backToGallery();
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
  if (!frame || !currentWorld) return;
  frame.setAttribute('role', 'img');
  frame.setAttribute('aria-label', 'The world at its starting view');
  const [w, h] = worldEntry(currentWorld).size;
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
  // Normalise legacy and unknown links (#paris, ?world=unknown) in place.
  if (location.hash === '#paris' || (route.kind === 'gallery' && params.has('world'))) {
    history.replaceState({ ...(route.kind === 'world' ? { world: route.id } : {}) } satisfies HistoryState, '', canonical);
  } else {
    history.replaceState({ ...historyState(), ...(route.kind === 'world' ? { world: route.id } : {}) }, '');
  }
  applySearch();
  render(route);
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
