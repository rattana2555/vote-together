// Runs the REAL backend (gas/Code.gs) against an in-memory fake of Google's services and walks the
// questionnaire flow end to end. The dev mock (mock/plugin.js) is a separate implementation, so a bug that
// only exists in Code.gs (v4.2: 'form' campaigns were read back from the sheet as photo votes) slips past it.
//   node tests/gas-form-flow.mjs
import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import { phasesOf } from '../src/lib/phase.js'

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
      setValues(v) {
        assert.equal(v.length, nr, 'setValues row count'); v.forEach((row) => assert.equal(row.length, nc, 'setValues column count'))
        v.forEach((row, i) => { const t = (sh.rows[r - 1 + i] ||= []); row.forEach((x, j) => (t[c - 1 + j] = String(x))) })
        for (let i = 0; i < sh.rows.length; i++) sh.rows[i] ||= []
        return range
      },
      getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((sh.rows[r - 1 + i] || [])[c - 1 + j] ?? ''))),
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
const books = {}
const props = {}
const cache = new Map()
const scriptCache = {
  get: (k) => (cache.has(k) ? cache.get(k) : null),
  put: (k, v) => void cache.set(k, String(v)),
  remove: (k) => void cache.delete(k),
  getAll: (ks) => Object.fromEntries(ks.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])),
  putAll: (o) => Object.entries(o).forEach(([k, v]) => cache.set(k, String(v))),
  removeAll: (ks) => ks.forEach((k) => cache.delete(k)),
}
const pad = (n) => String(n).padStart(2, '0')
const sandbox = {
  console,
  SpreadsheetApp: {
    create: () => { const b = new Book('book' + Object.keys(books).length); books[b.id] = b; return b },
    openById: (id) => { if (!books[id]) throw new Error('no such book'); return books[id] },
    flush() {},
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => void (props[k] = String(v)) }) },
  CacheService: { getScriptCache: () => scriptCache },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this } }) },
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    base64EncodeWebSafe: (s) => Buffer.from(String(s)).toString('base64url'),
    formatDate: (d, _tz, f) => (f.startsWith('yyyy') ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`),
  },
}
vm.createContext(sandbox)
vm.runInContext(fs.readFileSync(new URL('../gas/Code.gs', import.meta.url), 'utf8'), sandbox, { filename: 'Code.gs' })

// Identity is not what is under test: swap the LINE/session checks for two fixed people.
const USERS = {
  admin: { uid: 'Uadmin', empId: '68030', name: 'แอดมิน', nick: 'แอด', lineName: 'Jack' },
  voter: { uid: 'Uvoter', empId: '70001', name: 'พนักงาน', nick: 'โหวต', lineName: 'NAN' },
  other: { uid: 'Uother', empId: '21022', name: 'คนอื่น', nick: 'แนน', lineName: 'lalita' },
}
vm.runInContext(
  `readSession = (t) => (USERS_FAKE[t] ? { uid: USERS_FAKE[t].uid } : null);
   getUsers = () => Object.fromEntries(Object.values(USERS_FAKE).map((u) => [u.uid, u]));`,
  Object.assign(sandbox, { USERS_FAKE: USERS }),
)
const call = (action, token, extra = {}) => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action, token, ...extra }) } }).text)
const ok = (r, what) => { assert.equal(r.ok, true, `${what}: ${r.code} ${r.message}`); return r }
const dropCache = () => cache.clear() // every request after this reads the sheet again, like a new day on the real backend

// 1. admin creates a questionnaire
const made = ok(call('saveCampaign', 'admin', { campaign: { title: 'กินเลี้ยงปีใหม่', source: 'form', resultsMode: 'afterVote' } }), 'saveCampaign').campaign
assert.equal(made.source, 'form')
dropCache()
assert.equal(ok(call('campaigns', 'admin'), 'campaigns').campaigns.find((c) => c.id === made.id).source, 'form', 'type must survive a read from the sheet')

// 2. saves a question (the step that failed with "กิจกรรมนี้ไม่ใช่แบบสอบถาม")
const qs = ok(call('saveQuestions', 'admin', { campaignId: made.id, questions: [
  { type: 'single', title: 'ในวันพุธ ที่ 30 ธันวาคม 2569 คุณเข้าร่วมกิจกรรมกินเลี้ยงหรือไม่?', required: true, options: [{ label: 'เข้าร่วม' }, { label: 'ไม่เข้าร่วม' }] },
  { type: 'text', title: 'แพ้อาหารอะไรไหม', required: false },
] }), 'saveQuestions').questions
assert.equal(qs.length, 2)
dropCache()
assert.equal(ok(call('campaignQuestions', 'admin', { campaignId: made.id }), 'campaignQuestions').questions.length, 2)

// 3. edits survive, publish keeps the type
ok(call('saveCampaign', 'admin', { campaign: { id: made.id, title: 'กินเลี้ยงปีใหม่ 2569', source: 'form', resultsMode: 'afterVote' } }), 'edit campaign')
ok(call('setPublished', 'admin', { campaignId: made.id, published: true }), 'setPublished')
dropCache()
const listed = ok(call('openCampaigns', 'voter'), 'openCampaigns').campaigns.find((c) => c.id === made.id)
assert.equal(listed.source, 'form'); assert.equal(listed.done, false)

// 4. voter answers once
const form = ok(call('form', 'voter', { campaignId: made.id }), 'form')
assert.equal(form.questions.length, 2); assert.equal(form.myAnswers, null)
const pick = form.questions[0].options[0].id
assert.equal(call('submitResponse', 'voter', { campaignId: made.id, answers: {} }).code, 'MISSING_ANSWER')
const sent = ok(call('submitResponse', 'voter', { campaignId: made.id, answers: { [form.questions[0].id]: pick } }), 'submitResponse')
assert.equal(sent.results.total, 1, 'afterVote: results visible once answered')
assert.equal(call('submitResponse', 'voter', { campaignId: made.id, answers: { [form.questions[0].id]: pick } }).code, 'ALREADY_ANSWERED')
dropCache()
assert.equal(ok(call('openCampaigns', 'voter'), 'openCampaigns').campaigns.find((c) => c.id === made.id).done, true)
assert.deepEqual(ok(call('form', 'voter', { campaignId: made.id }), 'form').myAnswers, { [form.questions[0].id]: pick })

// 5. admin sees results; questions lock once someone answered
const res = ok(call('formResults', 'admin', { campaignId: made.id }), 'formResults')
assert.equal(JSON.stringify(res).includes('"count":1'), true)
assert.equal(call('saveQuestions', 'admin', { campaignId: made.id, questions: qs }).code, 'HAS_RESPONSES')
ok(call('results', 'voter', { campaignId: made.id }), 'results')

// 6. a photo campaign is still a photo campaign
const photo = ok(call('saveCampaign', 'admin', { campaign: { title: 'ประกวดภาพ', source: 'app', allowSubmit: true } }), 'saveCampaign app').campaign
dropCache()
const again = ok(call('campaigns', 'admin'), 'campaigns').campaigns.find((c) => c.id === photo.id)
assert.equal(again.source, 'app'); assert.equal(again.allowSubmit, true)
assert.equal(call('saveQuestions', 'admin', { campaignId: photo.id, questions: qs }).code, 'NOT_FORM')

// 7. approving a LINE account as an employee whose LINE name doesn't match asks again (v4.3)
sandbox.appendDataRow('ACCESS', ['Ustranger', 'NAN', '', '21022', 'รอแอดมินยืนยัน', '2026-12-09 11:40:00', '', ''])
const reqs = ok(call('accessRequests', 'admin'), 'accessRequests').requests
const req = reqs.find((r) => r.sub === 'Ustranger')
assert.equal(req.nameMismatch, true)
assert.deepEqual(req.suggestions.map((x) => x.empId), ['70001'], 'suggests the employee registered as NAN')
const wrong = call('resolveAccess', 'admin', { sub: 'Ustranger', approve: true, empId: '21022' })
assert.equal(wrong.code, 'CHECK_MATCH')
ok(call('resolveAccess', 'admin', { sub: 'Ustranger', approve: true, empId: '70001' }), 'approve matching employee')
assert.equal(sandbox.PropertiesService.getScriptProperties().getProperty('link:Ustranger'), 'Uvoter')

// 8. submissions and voting open and close on their own times (v4.6)
Object.assign(sandbox, { saveUpload: () => ({ getId: () => 'file' + ++files }), DriveApp: { getFileById: () => ({ setTrashed() {} }) } })
let files = 0
let ids = 0
sandbox.newId = (prefix) => prefix + 'test' + ++ids // real ids are per second + random; this test makes many within one second
const at = (min) => new Date(Date.now() + min * 60000).toISOString()
const make = (extra) => {
  const c = ok(call('saveCampaign', 'admin', { campaign: { title: 'ประกวดชุด', source: 'app', allowSubmit: true, endsAt: at(120), ...extra } }), 'save contest').campaign
  ok(call('setPublished', 'admin', { campaignId: c.id, published: true }), 'publish contest')
  dropCache()
  return c
}
const edit = (c, extra) => call('saveCampaign', 'admin', { campaign: { id: c.id, title: 'ประกวดชุด', source: 'app', ...extra } })
const enter = (who, c) => call('submitEntry', who, { campaignId: c.id, title: 'ชุดของฉัน', image: 'x' })
const seen = (c) => { dropCache(); return ok(call('campaign', 'voter', { campaignId: c.id }), 'campaign').campaign }

// 8a. sending first, voting later
const later = make({ startsAt: at(60), submitEndsAt: at(60) })
const sentEntry = ok(enter('other', later), 'submit while voting has not started').entry
assert.equal(call('vote', 'voter', { campaignId: later.id, entryId: sentEntry.id }).code, 'VOTE_NOT_OPEN')
assert.equal(seen(later).startsAt, later.startsAt, 'times survive a read from the sheet')

// 8b. sending is over, voting goes on
ok(edit(later, { endsAt: at(120), startsAt: at(-1), submitStartsAt: at(-90), submitEndsAt: at(-1) }), 'move times')
dropCache()
assert.equal(enter('voter', later).code, 'CLOSED')
assert.equal(call('deleteMyEntry', 'other', { campaignId: later.id, entryId: sentEntry.id }).code, 'SUBMIT_CLOSED')
ok(call('vote', 'voter', { campaignId: later.id, entryId: sentEntry.id }), 'vote after submissions closed')

// 8c. an older web page that does not know the new times must not wipe them
ok(edit(later, { endsAt: at(120) }), 'edit from an old page')
assert.ok(seen(later).submitEndsAt, 'old page keeps the times')

// 8d. the admin buttons open and close each side without touching the other
ok(call('setAllowSubmit', 'admin', { campaignId: later.id, allowSubmit: true }), 'reopen submissions')
assert.equal(seen(later).submitEndsAt, null)
ok(enter('voter', later), 'submit after reopening')
ok(call('setAllowSubmit', 'admin', { campaignId: later.id, allowSubmit: false }), 'close submissions')
assert.equal(enter('admin', later).code, 'SUBMIT_OFF')
assert.equal(seen(later).closed, false, 'voting still open')
const early = make({ startsAt: at(60) })
ok(call('setClosed', 'admin', { campaignId: early.id, closed: false }), 'open voting early')
assert.equal(seen(early).startsAt, null); assert.equal(seen(early).endsAt, early.endsAt, 'closing time stays')
ok(call('setClosed', 'admin', { campaignId: early.id, closed: true }), 'close voting')
assert.equal(enter('voter', early).code, 'CLOSED', 'closing voting also stops submissions')
ok(edit(early, { endsAt: seen(early).endsAt, title: 'x' }), 'a finished contest can still be edited')

// 8e. submissions not open yet; impossible times are refused; no times = as before
assert.equal(enter('voter', make({ submitStartsAt: at(30) })).code, 'SUBMIT_NOT_OPEN')
for (const bad of [{ startsAt: at(180) }, { submitEndsAt: at(180) }, { submitStartsAt: at(50), submitEndsAt: at(40) }, { startsAt: 'x' }]) {
  assert.match(edit(later, { endsAt: at(120), submitStartsAt: '', submitEndsAt: '', startsAt: '', ...bad }).code || 'saved', /BAD_/, JSON.stringify(bad))
}
// 8f. the web page (src/lib/phase.js) and the backend agree on every combination of times
const times = ['', at(-10), at(10)]
for (const startsAt of times) for (const endsAt of times) for (const submitStartsAt of times) for (const submitEndsAt of times) for (const allowSubmit of [true, false]) for (const source of ['app', 'sheet']) {
  const c = { source, allowSubmit, startsAt, endsAt, submitStartsAt, submitEndsAt }
  assert.deepEqual(phasesOf(c), { vote: sandbox.votePhase(c), submit: sandbox.submitPhase(c) }, JSON.stringify(c))
}
const plain = make({})
const plainEntry = ok(enter('other', plain), 'submit without times').entry
ok(call('vote', 'voter', { campaignId: plain.id, entryId: plainEntry.id }), 'vote without times')

console.log('ok — questionnaire flow works on gas/Code.gs', sandbox.VER ?? '')
