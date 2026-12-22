// Which bottom sheets are open, topmost last. Only the top one answers Escape or the phone's back
// button, the page stays locked until the last one closes, and the diary never changes day under one.

const stack: object[] = [];

export function pushSheet(token: object) {
  stack.push(token);
}

export function removeSheet(token: object) {
  const i = stack.indexOf(token);
  if (i >= 0) stack.splice(i, 1);
}

export const isTopSheet = (token: object) => stack[stack.length - 1] === token;
export const anySheetOpen = () => stack.length > 0;

// Not in TypeScript's DOM lib yet.
interface CloseWatcherLike {
  onclose: (() => void) | null;
  destroy(): void;
}

/**
 * Calls `close` when the keeper asks to leave the top sheet: the back button or gesture on Android
 * (CloseWatcher, which also covers Escape), or Escape alone in browsers without it. Without this,
 * "back" left the whole app and took the sheet's edits with it. Returns the cleanup.
 */
export function onCloseRequest(isTop: () => boolean, close: () => void): () => void {
  const Watcher = (window as unknown as { CloseWatcher?: new () => CloseWatcherLike }).CloseWatcher;
  if (!Watcher) {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTop()) close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }
  let alive = true;
  let watcher: CloseWatcherLike;
  const arm = () => {
    watcher = new Watcher();
    watcher.onclose = () => {
      if (!alive) return;
      // A watcher works once. Arm the next one before closing, because the sheet may stay open
      // ("¿Salir sin guardar?") and that question's own watcher has to end up on top.
      arm();
      if (isTop()) close();
    };
  };
  arm();
  return () => {
    alive = false;
    watcher.destroy();
  };
}
