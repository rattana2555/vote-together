// All calls go to one endpoint (the Apps Script web app) as POST {action, token, ...}.
// text/plain keeps it a "simple" CORS request, which Apps Script can answer.
import { ENV } from '../config.js'
import { store } from './storage.js'
import { syncClock } from './phase.js'

const TOKEN_KEY = 'vt-session'
export const MOCK_FAIL_KEY = 'vt-mock-fail-votes'

export const session = {
  get token() {
    return store.get(TOKEN_KEY)
  },
  set token(value) {
    store.set(TOKEN_KEY, value)
  },
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message)
    this.status = status
    this.data = data
  }
}

// v4.15+: when 100+ people arrive at once Apps Script sometimes answers "busy" or an error page.
// Those calls are retried a few times with a random wait so everyone gets through without pressing again.
// Calls that could create something twice are never retried; votes/answers are safe (the server refuses duplicates).
const NO_RETRY = new Set(['uploadImage', 'addEntry', 'submitEntry', 'saveCampaign', 'deleteCampaign', 'deleteEntry', 'deleteMyEntry'])
const RETRY_WAITS = [700, 1500, 3000]
const TIMEOUT_MS = 30000
const wait = (ms) => new Promise((r) => setTimeout(r, ms * (0.6 + Math.random() * 0.8)))
const retryable = (err) => err.status === 0 || err.status === 429 || err.status >= 500 || err.data?.code === 'BUSY'

async function call(action, payload = {}, opts = {}) {
  const tries = NO_RETRY.has(action) ? 1 : RETRY_WAITS.length + 1
  for (let i = 0; ; i++) {
    try {
      return await callOnce(action, payload, opts)
    } catch (err) {
      if (i + 1 >= tries || !(err instanceof ApiError) || !retryable(err)) throw err
      await wait(RETRY_WAITS[i])
    }
  }
}

async function callOnce(action, payload, { auth = true } = {}) {
  if (!ENV.apiBase) throw new ApiError('ระบบยังไม่เปิดใช้งาน', 0)
  const body = { action, ...payload }
  if (auth && session.token) body.token = session.token
  if (ENV.isMock && store.get(MOCK_FAIL_KEY, sessionStorage) === '1') body.mockFail = true

  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  let res
  try {
    res = await fetch(ENV.apiBase, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: abort.signal,
    })
  } catch {
    throw new ApiError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง', 0)
  } finally {
    clearTimeout(timer)
  }
  const data = await res.json().catch(() => ({ ok: false, status: res.ok ? 502 : res.status, message: 'ระบบมีผู้ใช้งานพร้อมกันจำนวนมาก กรุณาลองอีกครั้ง' }))
  if (!res.ok || data.ok === false) {
    const status = data.status || res.status
    if (status === 401) session.token = null
    throw new ApiError(data.message || `เกิดข้อผิดพลาด (${status})`, status, data)
  }
  syncClock(data.now)
  return data
}

export const api = {
  openCampaigns: () => call('openCampaigns').then((d) => d.campaigns),
  campaign: (campaignId) => call('campaign', { campaignId }).then((d) => d.campaign),
  login: (idToken) => call('login', { idToken }, { auth: false }),
  requestAccess: (requestToken, empId) => call('requestAccess', { requestToken, empId }, { auth: false }),
  me: () => call('me'),
  entries: (campaignId) => call('entries', { campaignId }),
  images: (ids, size, campaignId) => call('images', { ids, size, campaignId }).then((d) => d.images || {}),
  vote: (campaignId, entryId) => call('vote', { campaignId, entryId }),
  submitEntry: (campaignId, entry) => call('submitEntry', { campaignId, ...entry }).then((d) => d.entry),
  deleteMyEntry: (campaignId, entryId) => call('deleteMyEntry', { campaignId, entryId }),
  form: (campaignId) => call('form', { campaignId }),
  results: (campaignId) => call('results', { campaignId }),
  submitResponse: (campaignId, answers) => call('submitResponse', { campaignId, answers }),
  stats: (campaignId) => call('stats', { campaignId }),
  formResults: (campaignId) => call('formResults', { campaignId }),
  campaigns: () => call('campaigns').then((d) => d.campaigns),
  campaignEntries: (campaignId) => call('campaignEntries', { campaignId }),
  saveCampaign: (campaign) => call('saveCampaign', { campaign }),
  setPublished: (campaignId, published) => call('setPublished', { campaignId, published }),
  setAllowSubmit: (campaignId, allowSubmit) => call('setAllowSubmit', { campaignId, allowSubmit }).then((d) => d.campaign),
  setClosed: (campaignId, closed) => call('setClosed', { campaignId, closed }).then((d) => d.campaign),
  setResultsMode: (campaignId, mode) => call('setResultsMode', { campaignId, mode }).then((d) => d.campaign),
  deleteCampaign: (campaignId) => call('deleteCampaign', { campaignId }),
  campaignQuestions: (campaignId) => call('campaignQuestions', { campaignId }),
  saveQuestions: (campaignId, questions) => call('saveQuestions', { campaignId, questions }).then((d) => d.questions),
  uploadImage: (payload) => call('uploadImage', payload),
  addEntry: (entry) => call('addEntry', entry).then((d) => d.entry),
  deleteEntry: (campaignId, entryId) => call('deleteEntry', { campaignId, entryId }),
  employees: () => call('employees').then((d) => d.employees),
  getLineHrLink: () => call('getLineHrLink'),
  saveLineHrLink: (value) => call('saveLineHrLink', { value }),
  accessRequests: () => call('accessRequests').then((d) => d.requests),
  resolveAccess: (sub, approve, empId, force = false) => call('resolveAccess', { sub, approve, empId, force }),
  admins: () => call('admins').then((d) => d.admins),
  saveAdmins: (empIds) => call('saveAdmins', { empIds }).then((d) => d.admins),
}
