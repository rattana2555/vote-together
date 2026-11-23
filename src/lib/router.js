import { useEffect, useState } from 'react'

// The app is one index.html inside a shared GitHub Pages repo (rattanaphaiboon/app), which has no
// SPA 404 fallback. So pages live in the query string: '/c/abc' ↔ <base>/?r=/c/abc, and a reload or
// shared link always lands on index.html. Old path-style links (<base>/c/abc) are still read.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')
const listeners = new Set()

export const toUrl = (to) => (to === '/' ? `${BASE}/` : `${BASE}/?r=${to}`)

const currentPath = () => {
  const r = new URLSearchParams(location.search).get('r')
  if (r && r.startsWith('/')) return r.replace(/\/$/, '') || '/'
  const p = location.pathname
  const stripped = p.startsWith(BASE) ? p.slice(BASE.length) : p
  return stripped.replace(/\/(index\.html)?$/, '') || '/'
}

export function navigate(to, { replace = false } = {}) {
  if (toUrl(to) === location.pathname + location.search) return
  history[replace ? 'replaceState' : 'pushState']({}, '', toUrl(to))
  listeners.forEach((fn) => fn())
}

export function usePath() {
  const [path, setPath] = useState(currentPath)
  useEffect(() => {
    const update = () => setPath(currentPath())
    listeners.add(update)
    addEventListener('popstate', update)
    return () => {
      listeners.delete(update)
      removeEventListener('popstate', update)
    }
  }, [])
  return path
}

export function linkProps(to) {
  return {
    href: toUrl(to),
    onClick: (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
      e.preventDefault()
      navigate(to)
    },
  }
}
