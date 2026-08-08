import '@testing-library/jest-dom'

// vitest 4 + jsdom 29: `localStorage` does not resolve on the global test
// window, even though jsdom builds the Storage instance normally and
// `sessionStorage` works. Anything reading localStorage at module scope
// therefore throws "Cannot read properties of undefined".
//
// Prefer jsdom's real Storage so behaviour matches the browser (quota events,
// key coercion); fall back to a minimal in-memory shim if that is unavailable.
function resolveStorage() {
  const fromJsdom = globalThis.jsdom?.window?.localStorage
  if (fromJsdom) return fromJsdom

  const store = new Map()
  return {
    get length() {
      return store.size
    },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
    setItem: (k, v) => void store.set(String(k), String(v)),
    removeItem: (k) => void store.delete(String(k)),
    clear: () => store.clear(),
  }
}

if (!globalThis.localStorage) {
  const storage = resolveStorage()
  for (const target of [globalThis, globalThis.window]) {
    if (!target) continue
    Object.defineProperty(target, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true,
    })
  }
}
