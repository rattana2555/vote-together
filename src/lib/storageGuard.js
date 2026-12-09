// The site lives on rattanaphaiboon.github.io together with every other Rattana app, and they all share
// one ~5 MB localStorage. When another app has filled it, LINE's SDK ("LIFF_STORE:…") and our own session
// could not be saved and login failed with QuotaExceededError.
//
// For OUR keys only: a write that does not fit first drops our own cache, and if it still does not fit it
// goes to sessionStorage (separate quota, and it survives the LINE login redirect in the same tab) with a
// copy in memory. Reads look there first. Other apps' keys are never read, moved or removed.
// Must be imported before anything touches storage (first import in main.jsx).
const KEEP = /^(LIFF_STORE:|vt-(?!data:))/ // must not be lost: LINE login state, our session and settings
const CACHE = 'vt-data:' // ours, safe to drop
const FALLBACK = 'vt-fb:'
const memory = new Map()

function install() {
  let local
  let session
  try {
    local = window.localStorage
    session = window.sessionStorage
  } catch {
    return // storage blocked entirely: nothing to guard
  }
  const proto = Storage.prototype
  const { setItem, getItem, removeItem } = proto

  const dropFallback = (key) => {
    memory.delete(key)
    try {
      removeItem.call(session, FALLBACK + key)
    } catch {
      /* ignore */
    }
  }
  const dropOwnCache = () => {
    try {
      Object.keys(local)
        .filter((k) => k.startsWith(CACHE))
        .forEach((k) => removeItem.call(local, k))
    } catch {
      /* ignore */
    }
  }

  proto.setItem = function (key, value) {
    key = String(key)
    if (this !== local || !KEEP.test(key)) return setItem.call(this, key, value)
    try {
      setItem.call(local, key, value)
      return dropFallback(key)
    } catch {
      /* full: make room below */
    }
    dropOwnCache()
    try {
      setItem.call(local, key, value)
      return dropFallback(key)
    } catch {
      /* still full: other apps on this origin hold the space */
    }
    try {
      removeItem.call(local, key) // an older value must not win over the fallback
    } catch {
      /* ignore */
    }
    memory.set(key, String(value))
    try {
      setItem.call(session, FALLBACK + key, String(value))
    } catch {
      /* memory copy still serves this page */
    }
  }

  proto.getItem = function (key) {
    key = String(key)
    if (this === local && KEEP.test(key)) {
      if (memory.has(key)) return memory.get(key)
      try {
        const kept = getItem.call(session, FALLBACK + key)
        if (kept !== null) return kept
      } catch {
        /* ignore */
      }
    }
    return getItem.call(this, key)
  }

  proto.removeItem = function (key) {
    key = String(key)
    if (this === local && KEEP.test(key)) dropFallback(key)
    return removeItem.call(this, key)
  }
}

install()
