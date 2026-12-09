import type { Viewer, ViewerReading, ViewerStatus } from './viewer';

/**
 * Read-mostly hooks for evidence capture, installed only with ?review=1.
 * Movement routes must use real keyboard/pointer/touch input; the only
 * write is setLook, which rotates in place.
 */
export interface PaintingReviewApi {
  readonly version: 1;
  readonly status: ViewerStatus;
  readonly loaded: boolean;
  /** Resolves with a reading once the world is ready; rejects if loading fails. */
  ready(): Promise<ViewerReading>;
  /** Snapshot of the current camera, canvas, landmarks, scene and frame timings. */
  read(): ViewerReading;
  /** Rotate in place (degrees, yaw 0 = -Z, positive yaw left, positive pitch up). */
  setLook(yawDegrees: number, pitchDegrees: number): ViewerReading;
}

declare global {
  interface Window {
    __paintingReview?: PaintingReviewApi;
  }
}

export function installReviewApi(viewer: Viewer): () => void {
  const api: PaintingReviewApi = {
    version: 1,
    get status() {
      return viewer.currentStatus;
    },
    get loaded() {
      return viewer.currentStatus === 'ready';
    },
    ready() {
      return new Promise((resolve, reject) => {
        const poll = () => {
          const status = viewer.currentStatus;
          if (status === 'ready') resolve(viewer.read());
          else if (status === 'error') reject(new Error(viewer.read().error ?? 'World failed to load.'));
          else setTimeout(poll, 50);
        };
        poll();
      });
    },
    read: () => viewer.read(),
    setLook(yawDegrees, pitchDegrees) {
      viewer.setLook(yawDegrees, pitchDegrees);
      return viewer.read();
    },
  };
  Object.defineProperty(window, '__paintingReview', { value: api, configurable: true, enumerable: false });
  return () => {
    delete window.__paintingReview;
  };
}
