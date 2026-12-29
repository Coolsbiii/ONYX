// Fetch wrapper: 8 s timeout, one retry for network flakes, abort relay.
// An HTTP error is an answer (no retry); a thrown AbortError is honoured.

export async function api(path, { signal, timeoutMs = 8000 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const relay = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) { clearTimeout(timer); throw abortError(); }
      signal.addEventListener('abort', relay, { once: true });
    }
    try {
      const res = await fetch(path, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) {
        const err = new Error(`http ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (err && err.name === 'AbortError') {
        if (signal && signal.aborted) throw err;
        // timeout — retry once below
      } else if (err && err.status) {
        throw err; // an HTTP answer: retrying will not change it
      }
      if (attempt === 1) throw lastErr;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', relay);
    }
  }
  throw lastErr;
}

function abortError() {
  try { return new DOMException('aborted', 'AbortError'); }
  catch { const e = new Error('aborted'); e.name = 'AbortError'; return e; }
}
