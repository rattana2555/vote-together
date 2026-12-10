import { useEffect, useState } from 'react'

// The app is one index.html inside a shared GitHub Pages repo (rattanaphaiboon/app), which has no
// SPA 404 fallback. So pages live in the query string: '/c/abc' ↔ <base>/?r=/c/abc, and a reload or
// shared link always lands on index.html. Old path-style links (<base>/c/abc) are still read.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')
const listeners = new Set()

export const toUrl = (to) => (to === '/' ? `${BASE}/` : `${BASE}/?r=${to}`)

// LINE links with a path (liff.line.me/<liffId>/c/abc) arrive as <base>/?liff.state=/c/abc, and LIFF then
// moves the page to <base>/c/abc, which is a GitHub 404 here. Turn the state into our own ?r= form first,
// before LIFF starts. The hash is kept: inside LINE it carries the login token.
function adoptLiffState() {
  const q = new URLSearchParams(location.search)
  const state = q.get('liff.state')
  if (!state || !/^[/?]/.test(state)) return
  const target = new URL(state, location.origin)
  q.delete('liff.state')
  const path = target.pathname.replace(/\/(index\.html)?$/, '')
  target.searchParams.forEach((v, k) => q.set(k, v))
  if (path && path !== '/' && !q.has('r')) q.set('r', path)
  const query = q.toString().replace(/%2F/gi, '/')
  history.replaceState(history.state, '', `${BASE}/${query ? `?${query}` : ''}${location.hash}`)
}
adoptLiffState()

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
