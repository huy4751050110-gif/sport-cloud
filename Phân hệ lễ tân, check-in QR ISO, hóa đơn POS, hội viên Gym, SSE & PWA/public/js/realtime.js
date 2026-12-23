// Realtime SSE client with gentle debouncing & modal/input-safe refresh

let source = null;
let debounceId = null;
let pendingWhileBusy = false;
const listeners = new Set();
const statusListeners = new Set();
let connected = false;

function isUserBusy() {
  if (document.getElementById('modal-root')?.children.length > 0) return true;
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function notifyChange(payload) {
  for (const fn of listeners) {
    try { fn(payload); } catch { /* ignore */ }
  }
}

function setStatus(state) {
  connected = state;
  for (const fn of statusListeners) {
    try { fn(state); } catch { /* ignore */ }
  }
}

export function startRealtime() {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource('/api/stream');

  source.addEventListener('hello', () => setStatus(true));
  source.onopen = () => setStatus(true);
  source.onerror = () => setStatus(false);

  source.addEventListener('bookings.changed', (e) => {
    let payload = {};
    try { payload = JSON.parse(e.data || '{}'); } catch { payload = {}; }
    if (isUserBusy()) {
      pendingWhileBusy = true;
      return;
    }
    clearTimeout(debounceId);
    debounceId = setTimeout(() => notifyChange(payload), 320);
  });

  // Flush deferred update once user closes modal or blurs input
  document.addEventListener('focusout', () => {
    if (pendingWhileBusy && !isUserBusy()) {
      pendingWhileBusy = false;
      clearTimeout(debounceId);
      debounceId = setTimeout(() => notifyChange({ reason: 'deferred' }), 300);
    }
  });
}

export function flushDeferredRealtime() {
  if (pendingWhileBusy && !isUserBusy()) {
    pendingWhileBusy = false;
    notifyChange({ reason: 'modal_closed' });
  }
}

export function onRealtimeUpdate(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function onRealtimeStatus(fn) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

export function isRealtimeConnected() {
  return connected;
}
