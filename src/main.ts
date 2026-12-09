import './styles.css';
import { catalog, searchCatalog, type CatalogEntry } from './catalog';
import { installReviewApi } from './review';
import { Viewer, type ViewerStatus } from './viewer';
import { WorldUnavailableError, loadParisFactory } from './world';

const params = new URLSearchParams(location.search);
/** ?review=1 — chrome-free evidence mode with window.__paintingReview. */
const reviewMode = params.get('review') === '1';
/** ?joystick=1 — always show the touch pad, also in review mode (touch routes with readings). */
const forceJoystick = params.get('joystick') === '1';
/** ?dpr=N — override the pixel ratio cap (e.g. 1 for fast captures). */
const dprOverride = Number(params.get('dpr'));

const ORIGINAL_SRC = `${import.meta.env.BASE_URL}art/paris/original.jpg`;
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
/** Phones get a lower cap: dense screens cost fill rate for little visible gain. */
const PIXEL_RATIO_CAP = dprOverride > 0 ? dprOverride : coarsePointer ? 1.5 : 2;

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

const root = document.documentElement;
const stage = $('stage');
const stageView = $('stage-view');
const statusBox = $('stage-status');
const statusText = $('stage-status-text');
const statusActions = $('stage-status-actions');
const compareButton = $<HTMLButtonElement>('open-compare');
let expanded = false;

root.classList.toggle('review', reviewMode);
root.classList.toggle('show-joystick', forceJoystick);
for (const id of ['original-thumb', 'original-image', 'compare-original']) {
  $<HTMLImageElement>(id).src = ORIGINAL_SRC;
}

// ---------------------------------------------------------------- viewer

let viewer: Viewer | null = null;
const startWorld = () => viewer?.load(loadParisFactory);

function showStatus(status: ViewerStatus, error?: unknown): void {
  stage.dataset.status = status;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-reset], #expand, #open-compare')) {
    button.disabled = status !== 'ready';
  }
  if (status === 'error' && expanded) setExpanded(false);
  statusBox.hidden = status === 'ready';
  statusActions.hidden = status !== 'error';
  if (status === 'loading' || status === 'idle') statusText.textContent = 'Opening the world…';
  if (status === 'error') {
    statusText.textContent =
      error instanceof WorldUnavailableError
        ? 'This world is not in this build yet.'
        : 'The world could not be opened.';
    $('retry').hidden = error instanceof WorldUnavailableError;
  }
}

try {
  viewer = new Viewer({
    view: stageView,
    joystick: reviewMode && !forceJoystick ? null : $('joystick'),
    pixelRatioCap: PIXEL_RATIO_CAP,
    onStatus: showStatus,
    onTouchSeen: () => root.classList.add('has-touch'),
  });
  if (reviewMode) installReviewApi(viewer);
  void startWorld();
} catch (error) {
  console.error(error);
  showStatus('error');
  statusText.textContent = 'This browser cannot display the world (WebGL is unavailable).';
  $('retry').hidden = true;
}

$('retry').addEventListener('click', () => void startWorld());
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
  button.addEventListener('click', () => {
    viewer?.reset();
    stageView.focus({ preventScroll: true });
  });
}
window.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') root.classList.add('has-touch');
}, { passive: true });

// ---------------------------------------------------------------- expanded mode

const expandButton = $<HTMLButtonElement>('expand');

function setExpanded(next: boolean): void {
  if (next === expanded) return;
  expanded = next;
  root.classList.toggle('is-expanded', next);
  expandButton.setAttribute('aria-expanded', String(next));
  if (next) {
    stage.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {
      // Not available (e.g. iPhone Safari): the fixed overlay still fills the viewport.
    });
    stageView.focus({ preventScroll: true });
  } else {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    expandButton.focus({ preventScroll: true });
  }
}

expandButton.addEventListener('click', () => setExpanded(true));
$('collapse').addEventListener('click', () => setExpanded(false));
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && expanded) setExpanded(false);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && expanded && !document.querySelector('dialog[open]')) setExpanded(false);
});

// ---------------------------------------------------------------- dialogs

function openDialog(dialog: HTMLDialogElement): void {
  if (expanded) setExpanded(false);
  viewer?.controls.releaseAll();
  dialog.showModal();
}

for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog')) {
  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  // Click on the backdrop closes.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}

// Original painting, enlargeable.
const originalDialog = $<HTMLDialogElement>('original');
const originalZoom = $<HTMLButtonElement>('original-zoom');
const originalScroll = $('original-scroll');
for (const button of document.querySelectorAll('[data-open-original]')) {
  button.addEventListener('click', () => openDialog(originalDialog));
}
originalZoom.addEventListener('click', () => {
  const actual = originalZoom.getAttribute('aria-pressed') !== 'true';
  originalZoom.setAttribute('aria-pressed', String(actual));
  originalZoom.textContent = actual ? 'Fit to screen' : 'Actual size';
  originalScroll.classList.toggle('is-actual', actual);
});
$('original-image').addEventListener('click', () => originalZoom.click());
originalDialog.addEventListener('close', () => {
  originalZoom.setAttribute('aria-pressed', 'false');
  originalZoom.textContent = 'Actual size';
  originalScroll.classList.remove('is-actual');
});

// Compare: wipe between the original and the world's reset view at true aspect.
const compareDialog = $<HTMLDialogElement>('compare');
const compareWorld = $('compare-world');
const compareFrame = $('compare-frame');
const compareSplit = $<HTMLInputElement>('compare-split');
compareButton.addEventListener('click', () => {
  const frame = viewer?.captureStartFrame();
  if (!frame) return;
  frame.setAttribute('role', 'img');
  frame.setAttribute('aria-label', 'World at its reset view');
  compareWorld.replaceChildren(frame);
  openDialog(compareDialog);
});
compareSplit.addEventListener('input', () => {
  compareFrame.style.setProperty('--split', `${compareSplit.value}%`);
});
compareDialog.addEventListener('close', () => compareWorld.replaceChildren());

// ---------------------------------------------------------------- collection

const collectionDialog = $<HTMLDialogElement>('collection');
const search = $<HTMLInputElement>('collection-search');
const results = $<HTMLUListElement>('collection-results');
const empty = $('collection-empty');
const count = $('collection-count');

function renderEntry(entry: CatalogEntry): HTMLLIElement {
  const item = document.createElement('li');
  item.className = `result result-${entry.kind}`;
  const link = document.createElement('a');
  link.href = entry.href;
  link.className = 'result-link';
  const title = document.createElement('span');
  title.className = 'result-title';
  title.textContent = entry.title;
  const by = document.createElement('span');
  by.className = 'result-artist';
  by.textContent = `${entry.artist}, ${entry.date}`;
  const museum = document.createElement('span');
  museum.className = 'result-museum muted';
  museum.textContent = entry.museum;
  const where = document.createElement('span');
  where.className = 'result-where';
  if (entry.kind === 'external') {
    link.target = '_blank';
    link.rel = 'noopener';
    where.textContent = `World by ${entry.worldBy ?? 'another studio'} ↗`;
    const hint = document.createElement('span');
    hint.className = 'sr-only';
    hint.textContent = ' (external site, opens in a new tab)';
    where.append(hint);
  } else {
    where.textContent = 'Walk here';
    link.addEventListener('click', (e) => {
      e.preventDefault();
      collectionDialog.close();
      stageView.focus({ preventScroll: true });
    });
    if (entry.id === 'paris') link.setAttribute('aria-current', 'page');
  }
  link.append(title, by, museum, where);
  item.append(link);
  return item;
}

function renderResults(): void {
  const query = search.value.trim();
  const found = searchCatalog(query);
  results.replaceChildren(...found.map(renderEntry));
  empty.hidden = found.length > 0;
  results.hidden = found.length === 0;
  $('collection-query').textContent = query;
  count.textContent = found.length === 0 ? 'No paintings found.' : `${found.length} of ${catalog.length} paintings.`;
}

$('open-collection').addEventListener('click', () => {
  search.value = '';
  renderResults();
  openDialog(collectionDialog);
  search.focus();
});
search.addEventListener('input', renderResults);
$('collection-clear').addEventListener('click', () => {
  search.value = '';
  renderResults();
  search.focus();
});

// ---------------------------------------------------------------- cleanup

window.addEventListener('pagehide', (e) => {
  if (!e.persisted) viewer?.dispose();
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    viewer?.dispose();
    delete window.__paintingReview;
  });
}
