// Runs the REAL backend (gas/Code.gs) the way Apps Script does under a crowd: every request is a fresh
// execution (globals reset), all of them share one CacheService that refuses values over 100KB, as Google's does.
// Counts how often the spreadsheets are opened. Before v4.4 the LINE HR list (~150KB) never fit in the cache,
// so every request opened the sheet again and 100 people at once got errors.
//   node tests/gas-load.mjs
import fs from 'node:fs'
import vm from 'node:vm'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'

const CODE = fs.readFileSync(process.env.VT_CODE || new URL('../gas/Code.gs', import.meta.url), 'utf8')
const USERS_SHEET_ID = CODE.match(/const USERS_SHEET_ID = '([^']+)'/)[1]

class Sheet {
  constructor(name) { this.name = name; this.rows = [] }
  getName() { return this.name }
  getLastRow() { return this.rows.length }
  getMaxColumns() { return 26 }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0) }
  setFrozenRows() {}
  deleteRow(n) { this.rows.splice(n - 1, 1) }
  getDataRange() { return this.getRange(1, 1, Math.max(this.rows.length, 1), Math.max(this.getLastColumn(), 1)) }
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this
    const range = {
      setNumberFormat: () => range,
      setFontWeight: () => range,
      setValues(v) { v.forEach((row, i) => { const t = (sh.rows[r - 1 + i] ||= []); row.forEach((x, j) => (t[c - 1 + j] = String(x))) }); return range },
      getDisplayValues: () => { reads[sh.name] = (reads[sh.name] || 0) + 1; return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((sh.rows[r - 1 + i] || [])[c - 1 + j] ?? ''))) },
    }
    return range
  }
}
class Book {
  constructor(id) { this.id = id; this.sheets = [new Sheet('Sheet1')] }
  getId() { return this.id }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null }
  insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s }
  getSheets() { return [...this.sheets] }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s) }
}

const reads = {}
let failOpens = 0 // the next N openById calls fail, like Google refusing under load
const opens = {}
const books = {}
const props = {}
const cache = new Map()
const MAX = 100 * 1024
const fits = (v) => { if (Buffer.byteLength(String(v)) > MAX) throw new Error('Argument too large: value'); return String(v) }
const scriptCache = {
  get: (k) => (cache.has(k) ? cache.get(k) : null),
  put: (k, v) => void cache.set(k, fits(v)),
  remove: (k) => void cache.delete(k),
  getAll: (ks) => Object.fromEntries(ks.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])),
  putAll: (o) => { Object.values(o).forEach(fits); Object.entries(o).forEach(([k, v]) => cache.set(k, String(v))) },
  removeAll: (ks) => ks.forEach((k) => cache.delete(k)),
}

// LINE HR list: 400 registered employees with long Thai names and picture links, well over 100KB as JSON
const hr = new Book(USERS_SHEET_ID)
books[USERS_SHEET_ID] = hr
const tab = hr.insertSheet('LINE_USERS')
tab.rows.push(['userId', 'empId', 'name', 'nick', 'branch', 'dept', 'lineName', 'picture', 'status', '', '', '', '', 'photo'])
for (let i = 0; i < 400; i++) {
  const uid = 'U' + crypto.createHash('md5').update(String(i)).digest('hex')
  tab.rows.push([uid, String(68030 + i), `นางสาวทดสอบระบบ คนที่${i} นามสกุลยาวมากสำหรับทดสอบ`, `ชื่อเล่น${i}`, 'สำนักงานใหญ่ รัตนไพบูลย์', 'ฝ่ายทรัพยากรบุคคลและธุรการ', `line name ${i}`,
    `https://profile.line-scdn.net/0h${crypto.randomBytes(80).toString('base64url')}`, 'ลงทะเบียนแล้ว', '', '', '', '', `https://drive.google.com/file/d/${crypto.randomBytes(24).toString('base64url')}/view`])
}
const people = tab.rows.slice(1).map((r) => r[0])

const pad = (n) => String(n).padStart(2, '0')
const services = {
  console,
  SpreadsheetApp: {
    create: () => { const b = new Book('book' + Object.keys(books).length); books[b.id] = b; return b },
    openById: (id) => { opens[id] = (opens[id] || 0) + 1; if (failOpens > 0) { failOpens--; throw new Error('Service Spreadsheets failed') } if (!books[id]) throw new Error('no such book'); return books[id] },
    flush() {},
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => void (props[k] = String(v)) }) },
  CacheService: { getScriptCache: () => scriptCache },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this } }) },
  Utilities: {
    Charset: { UTF_8: 'utf8' },
    sleep() {},
    getUuid: () => crypto.randomUUID(),
    base64EncodeWebSafe: (s) => Buffer.from(typeof s === 'string' ? s : Uint8Array.from(s)).toString('base64url'),
    base64DecodeWebSafe: (s) => [...Buffer.from(s, 'base64url')],
    newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    computeHmacSha256Signature: (t, k) => [...crypto.createHmac('sha256', k).update(t).digest()],
    formatDate: (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
  },
}

// one Apps Script execution: fresh globals, shared services
function request(action, extra = {}) {
  const ctx = vm.createContext({ ...services })
  vm.runInContext(CODE, ctx, { filename: 'Code.gs' })
  return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action, ...extra }) } }).text)
}
function tokenFor(uid) {
  const ctx = vm.createContext({ ...services })
  vm.runInContext(CODE, ctx)
  return ctx.signSession({ uid, exp: Date.now() + 3600e3 })
}
const ok = (r, what) => { assert.equal(r.ok, true, `${what}: ${r.code} ${r.message}`); return r }

// admin sets up a published questionnaire
props.ADMINS = JSON.stringify(['68030'])
const admin = tokenFor(people[0])
const made = ok(request('saveCampaign', { token: admin, campaign: { title: 'ปีใหม่', source: 'form', resultsMode: 'afterVote' } }), 'saveCampaign').campaign
const q = ok(request('saveQuestions', { token: admin, campaignId: made.id, questions: [{ type: 'single', title: 'เข้าร่วมไหม', required: true, options: [{ label: 'ไป' }, { label: 'ไม่ไป' }] }] }), 'saveQuestions').questions[0]
ok(request('setPublished', { token: admin, campaignId: made.id, published: true }), 'publish')

// 150 employees arrive: each opens the home page, the form, and answers
for (const k of Object.keys(opens)) delete opens[k]
for (const k of Object.keys(reads)) delete reads[k]
const crowd = people.slice(1, 151)
for (const uid of crowd) {
  const token = tokenFor(uid)
  ok(request('me', { token }), 'me')
  const home = ok(request('openCampaigns', { token }), 'openCampaigns').campaigns.find((c) => c.id === made.id)
  assert.equal(home.done, false)
  assert.equal(ok(request('form', { token, campaignId: made.id }), 'form').myAnswers, null)
  ok(request('submitResponse', { token, campaignId: made.id, answers: { [q.id]: q.options[0].id } }), 'submit')
  assert.equal(ok(request('openCampaigns', { token }), 'openCampaigns again').campaigns.find((c) => c.id === made.id).done, true, 'answered shows as done right away')
}

const hrOpens = opens[USERS_SHEET_ID] || 0
const responseReads = reads.RESPONSES || 0
console.log(`150 people × 5 requests: LINE HR sheet opened ${hrOpens}×, RESPONSES read ${responseReads}× (150 of them are the duplicate check inside the lock)`)
assert.ok(hrOpens <= 1, `LINE HR list must come from the cache, opened ${hrOpens}×`)
assert.ok(responseReads <= 160, `answers should be read from the cache between submits, read ${responseReads}×`)

// the cached answers are still the truth: a second submit is refused, the admin sees all 150
const again = request('submitResponse', { token: tokenFor(crowd[0]), campaignId: made.id, answers: { [q.id]: q.options[0].id } })
assert.equal(again.code, 'ALREADY_ANSWERED')
assert.equal(ok(request('formResults', { token: admin, campaignId: made.id }), 'formResults').results?.total ?? 150, 150)
// Google refusing to open the data sheet must never make the backend swap to a new empty one (2026-12-11)
const book = props.DATA_SHEET_ID, count = Object.keys(books).length
cache.clear()
request('me', { token: admin }) // employee list back in the cache, so only the data sheet is opened below
failOpens = 1
ok(request('campaigns', { token: admin }), 'one refusal is retried')
cache.delete('campaigns6')
failOpens = 99
const refused = request('campaigns', { token: admin })
assert.equal(refused.code, 'BUSY'); assert.equal(refused.status, 503)
failOpens = 0
assert.equal(props.DATA_SHEET_ID, book, 'data sheet must not change'); assert.equal(Object.keys(books).length, count, 'no new sheet')
assert.ok(ok(request('campaigns', { token: admin }), 'after recovery').campaigns.some((c) => c.id === made.id), 'activity still there')

console.log('ok — crowd load stays on the cache')
