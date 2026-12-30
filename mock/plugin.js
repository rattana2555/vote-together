// Dev-only mock backend. Loaded by vite.config.js when VITE_MOCK=1 (see .env.development).
// It mirrors the action contract of gas/Code.gs so the UI can be exercised end to end,
// including a stand-in for the LIFF login round trip.
import { phasesOf } from '../src/lib/phase.js'
import { randomBytes } from 'node:crypto'

const SHAPES = [
  [1200, 1500], [1200, 900], [1200, 1200], [1200, 1700],
  [1200, 800], [1200, 1400], [1200, 1000], [1200, 1600],
  [1200, 1200], [1200, 900], [1200, 1500], [1200, 1100],
]
const TITLES = [
  ['zombie ที่ปตท', 'สมชาย ใจดี (ต้น)'], ['แม่มดสาขาบายพาส', 'สุดา แสงทอง (นก)'],
  ['ผีกระสือคลังสินค้า', 'วิชัย มั่นคง (เบน)'], ['แวมไพร์ฝ่ายบัญชี', 'กมลา ศรีสุข (มล)'],
  ['มัมมี่ห้องประชุม', 'อนันต์ วงศ์ดี (โจ้)'], ['ฟักทองยิ้มกว้าง', 'พิมพา ทองมา (แพรว)'],
  ['ผีแม่นากเวอร์ชันเซลส์', 'ชนิดา พูลสุข (โบว์)'], ['โจรสลัดจัดซื้อ', 'ณัฐพล บุญเรือง (แจ็ค)'],
  ['ซาดาโกะออนไลน์', 'ปวีณา สายทอง (จา)'], ['หมอผีประจำสาขา', 'ธนา อินทร์แก้ว (เล็ก)'],
  ['ค้างคาวกะดึก', 'มณีรัตน์ ศักดิ์ดี (บุ๊ค)'], ['ผีปอบสายหวาน', 'กิตติ พรหมมา (หนึ่ง)'],
]
const PALETTES = [
  ['#101426', '#7657FF', '#55C7FF', '#FF8D9C'], ['#1B2A4A', '#55C7FF', '#E9E5FF', '#7657FF'],
  ['#2A1446', '#FF8D9C', '#FFC7A1', '#7657FF'], ['#0E2233', '#3FE0C5', '#55C7FF', '#E9E5FF'],
  ['#25183F', '#B89CFF', '#FF8D9C', '#F8F9FF'], ['#0F1E2E', '#55C7FF', '#7657FF', '#FFD38A'],
]

const sheetEntries = SHAPES.map(([width, height], i) => ({
  id: `img${i + 1}`,
  title: TITLES[i][0],
  author: TITLES[i][1],
  imageId: `img${i + 1}`,
  width,
  height,
}))
const uploads = new Map() // imageId -> dataUrl for in-app uploads
const votes = [] // { campaignId, uid, entryId }
const sessions = new Map()

// Mirrors LINE_USERS: only registered userIds can log in.
const USERS = {
  'U-dev-admin': { uid: 'U-dev-admin', empId: '90001', name: 'ทดสอบ แอดมิน', nick: 'แอด', branch: 'HQ', dept: 'ทรัพยากรบุคคล', avatarId: 'av1' },
  'U-dev-voter': { uid: 'U-dev-voter', empId: '90002', name: 'ทดสอบ พนักงาน', nick: 'โหวต', branch: 'W1', dept: 'ขาย', avatarId: 'av2' },
}
let adminIds = ['90001']
let hrLink = 'https://lin.ee/uIN2DMR'
const accessLinks = new Map() // sub -> uid (approved by admin)
const accessReqs = new Map() // sub -> { lineName, empId, status, requestedAt }
const reqTokens = new Map() // token -> sub
const hrUrl = () => (hrLink ? (hrLink.startsWith('@') ? `https://line.me/R/ti/p/${encodeURIComponent(hrLink)}` : hrLink) : '')
const display = (u) => `${u.name} (${u.nick})`
const isAdmin = (u) => adminIds.includes(u.empId)
const profile = (u) => ({
  id: u.uid,
  picture: svgData(u.avatarId),
  empId: u.empId,
  name: u.name,
  nick: u.nick,
  display: display(u),
  branch: u.branch,
  dept: u.dept,
  avatarId: u.avatarId,
  role: isAdmin(u) ? 'admin' : 'voter',
})

const campaigns = [
  {
    id: 'c-halloween',
    title: 'HALLOWEEN 2026 หลอนให้สุด แล้วหยุดที่ความปัง',
    subtitle: 'โหวตภาพชุดฮาโลวีนที่ปังที่สุด เลือกได้ 1 ภาพต่อ 1 บัญชี LINE',
    endsAt: '',
    resultsMode: 'never',
    source: 'sheet',
    sheetUrl: 'https://docs.google.com/spreadsheets/d/MOCK-SHEET-ID-0000000000/edit?gid=0',
    createdAt: '2026-10-28 10:00:00',
    createdBy: 'ระบบ',
    published: true,
    entries: sheetEntries,
    questions: [],
  },
  {
    id: 'c-lunch',
    title: 'เลือกเมนูเลี้ยงปีใหม่',
    subtitle: 'ช่วยกันเลือกเมนูและบรรยากาศงานเลี้ยงปีใหม่ 2027',
    endsAt: '',
    resultsMode: 'afterVote',
    source: 'form',
    sheetUrl: '',
    createdAt: '2026-10-29 09:00:00',
    createdBy: 'ทดสอบ แอดมิน (แอด)',
    published: true,
    entries: [],
    questions: [
      { id: 'q1menu00', type: 'single', title: 'อยากกินอะไรในงานเลี้ยง', description: 'เลือก 1 อย่าง', required: true, imageId: '', max: 0,
        options: [
          { id: 'o1a00000', label: 'หมูกระทะ', imageId: 'img3' },
          { id: 'o1b00000', label: 'ชาบู', imageId: 'img6' },
          { id: 'o1c00000', label: 'บุฟเฟต์โรงแรม', imageId: 'img9' },
        ] },
      { id: 'q2theme0', type: 'multi', title: 'ธีมการแต่งกายที่สนใจ', description: '', required: false, imageId: '', max: 2,
        options: [
          { id: 'o2a00000', label: 'ย้อนยุค 90s', imageId: '' },
          { id: 'o2b00000', label: 'ชุดไทย', imageId: '' },
          { id: 'o2c00000', label: 'สีขาวล้วน', imageId: '' },
        ] },
      { id: 'q3rate00', type: 'rating', title: 'ปีนี้พอใจกิจกรรมบริษัทแค่ไหน', description: '', required: true, imageId: '', options: [], max: 0 },
      { id: 'q4text00', type: 'text', title: 'อยากให้มีกิจกรรมอะไรเพิ่ม', description: '', required: false, imageId: '', options: [], max: 0 },
    ],
  },
]
campaigns.push({
  id: 'c-y2k',
  title: 'Best costume award Y2K 2027',
  subtitle: 'ใครจะได้ครองบัลลังก์ Best Costume ประจำปี',
  endsAt: '',
  resultsMode: 'afterClose',
  source: 'app',
  sheetUrl: '',
  createdAt: '2026-11-20 09:00:00',
  createdBy: 'ทดสอบ แอดมิน (แอด)',
  published: true,
  allowSubmit: true,
  entries: [],
  questions: [],
})
const responses = [] // { campaignId, uid, answers }
const byId = (id) => {
  const c = campaigns.find((x) => x.id === id)
  if (!c) throw new Fail(404, 'CAMPAIGN_NOT_FOUND', 'ไม่พบกิจกรรมนี้')
  return c
}
const voterCampaign = (b, u) => {
  const c = campaigns.find((x) => x.id === b.campaignId)
  if (!c || (!c.published && !(u && isAdmin(u)))) throw new Fail(404, 'CAMPAIGN_NOT_FOUND', 'ไม่พบกิจกรรมนี้ หรือปิดการแสดงแล้ว')
  return c
}
const detected = (c) => ({
  spreadsheet: 'MOCK · คำตอบแบบฟอร์ม',
  tab: 'การตอบแบบฟอร์ม 1',
  entryCount: c.entries.length,
  columns: { title: 'ชื่อภาพ สโลแกน แคปชั่น', fullName: 'ชื่อจริง - นามสกุล', nick: 'ชื่อเล่น', image: 'อัพโหลดภาพถ่ายในชุดฮาโลวีน' },
})
const isClosed = (c) => Boolean(c.endsAt) && Date.now() > new Date(c.endsAt).getTime()
const TIMES = ['startsAt', 'submitStartsAt', 'submitEndsAt']
const future = (t) => Boolean(t) && Date.now() < new Date(t).getTime()
const votesOf = (c) => votes.filter((v) => v.campaignId === c.id)
const responsesOf = (c) => responses.filter((r) => r.campaignId === c.id)
const countOf = (c, id) => votesOf(c).filter((v) => v.entryId === id).length
const pub = (c) => ({ ...Object.fromEntries(TIMES.map((k) => [k, c[k] || null])), allowSubmit: Boolean(c.allowSubmit), id: c.id, title: c.title, subtitle: c.subtitle, endsAt: c.endsAt || null, showCounts: c.resultsMode === 'always', resultsMode: c.resultsMode, source: c.source, published: c.published, closed: isClosed(c) })
const visible = (c, u, participated) => isAdmin(u) || c.resultsMode === 'always' || (c.resultsMode === 'afterVote' && participated) || (c.resultsMode === 'afterClose' && isClosed(c))
const live = (c) =>
  c.source === 'form'
    ? { kind: 'form', ...aggregate(c, false) }
    : {
        kind: 'ranking',
        total: votesOf(c).length,
        entries: c.entries.map((e) => ({ id: e.id, title: e.title, author: e.author, imageId: e.imageId, votes: countOf(c, e.id) })).sort((a, b) => b.votes - a.votes),
      }
const strip = ({ entries, questions, ...c }) => c
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19)
const done = (c, uid) => (c.source === 'form' ? responsesOf(c) : votesOf(c)).some((x) => x.uid === uid)
const rid = (p) => p + Math.random().toString(36).slice(2, 10)

function aggregate(c, withText) {
  const rs = responsesOf(c)
  return {
    total: rs.length,
    questions: c.questions.map((q) => {
      const values = rs.map((r) => r.answers[q.id]).filter((v) => v !== undefined && v !== '')
      const r = { id: q.id, type: q.type, title: q.title, answered: values.length }
      if (q.type === 'single' || q.type === 'multi') {
        const counts = {}
        values.forEach((v) => (Array.isArray(v) ? v : [v]).forEach((id) => (counts[id] = (counts[id] || 0) + 1)))
        r.options = q.options.map((o) => ({ ...o, count: counts[o.id] || 0 }))
      } else if (q.type === 'rating') {
        r.distribution = [0, 0, 0, 0, 0]
        values.forEach((v) => r.distribution[v - 1]++)
        r.average = values.length ? Math.round((values.reduce((x, y) => x + y, 0) / values.length) * 10) / 10 : 0
      } else if (withText) r.texts = values.slice().reverse()
      return r
    }),
  }
}

function cleanAnswers(c, a) {
  const out = {}
  c.questions.forEach((q, i) => {
    const v = a[q.id]
    const need = () => {
      if (q.required) throw new Fail(400, 'MISSING_ANSWER', `กรุณาตอบข้อ ${i + 1}: ${q.title}`, { questionId: q.id })
    }
    if (q.type === 'single') q.options.some((o) => o.id === v) ? (out[q.id] = v) : need()
    else if (q.type === 'multi') {
      const picked = (Array.isArray(v) ? v : []).filter((id) => q.options.some((o) => o.id === id))
      if (q.max && picked.length > q.max) throw new Fail(400, 'TOO_MANY_PICKS', `ข้อ ${i + 1} เลือกได้ไม่เกิน ${q.max} ข้อ`, { questionId: q.id })
      picked.length ? (out[q.id] = picked) : need()
    } else if (q.type === 'text') String(v || '').trim() ? (out[q.id] = String(v).trim()) : need()
    else if (q.type === 'rating') Number(v) >= 1 && Number(v) <= 5 ? (out[q.id] = Number(v)) : need()
  })
  return out
}

function art(id) {
  const i = Number(id.replace(/\D/g, '')) - 1 + (id.startsWith('av') ? 6 : 0)
  const [w, h] = id.startsWith('av') ? [400, 400] : SHAPES[i] ?? [1200, 1200]
  const [bg, a, b, c] = PALETTES[i % PALETTES.length]
  let seed = i * 9301 + 49297
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
  const blobs = Array.from({ length: 6 }, (_, k) => {
    const r = (0.15 + rnd() * 0.35) * w
    return `<circle cx="${(rnd() * w).toFixed(0)}" cy="${(rnd() * h).toFixed(0)}" r="${r.toFixed(0)}" fill="${[a, b, c][k % 3]}" opacity="${(0.35 + rnd() * 0.4).toFixed(2)}"/>`
  }).join('')
  const ridge = Array.from({ length: 9 }, (_, k) => `${(k / 8) * w},${(h * (0.62 + rnd() * 0.16)).toFixed(0)}`).join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<defs><filter id="f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${w / 14}"/></filter>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${a}"/></linearGradient>
<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}" stop-opacity=".2"/><stop offset="1" stop-color="${bg}" stop-opacity=".95"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/><g filter="url(#f)">${blobs}</g>
<circle cx="${w * 0.68}" cy="${h * 0.34}" r="${w * 0.11}" fill="${c}" opacity=".9"/>
<polygon points="0,${h} ${ridge} ${w},${h}" fill="url(#m)"/>
</svg>`
}
const svgData = (id) => `data:image/svg+xml;base64,${Buffer.from(art(id)).toString('base64')}`

function send(res, status, body, type = 'application/json') {
  res.statusCode = status
  res.setHeader('Content-Type', type)
  res.end(type === 'application/json' ? JSON.stringify(body) : body)
}

async function readJson(req) {
  let raw = ''
  for await (const chunk of req) raw += chunk
  return raw ? JSON.parse(raw) : {}
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

class Fail extends Error {
  constructor(status, code, message, extra) {
    super(message)
    this.body = { ok: false, status, code, message, ...extra }
  }
}

function authorizePage(q) {
  const back = (params) => { const u = q.get('redirect_uri'); return `${u}${u.includes('?') ? '&' : '?'}${new URLSearchParams(params)}` }
  const btn = (label, token, cls) => `<a class="${cls}" href="${back({ mock_id_token: token })}">${label}</a>`
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mock LINE Login (dev)</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f3f5;font-family:system-ui,sans-serif;color:#111}
.c{width:min(380px,calc(100vw - 32px));background:#fff;border-radius:16px;padding:24px;box-shadow:0 8px 30px #0001}
.t{display:inline-block;background:#FFE7A3;color:#6b4e00;font-size:12px;font-weight:700;padding:4px 8px;border-radius:6px}
h1{font-size:18px;margin:14px 0 6px}p{font-size:14px;color:#555;line-height:1.5}
a{display:block;text-align:center;padding:13px;border-radius:10px;text-decoration:none;font-weight:700;margin-top:10px}
.ok{background:#06C755;color:#fff}.alt{background:#e7f8ee;color:#05893c}.no{background:#eee;color:#333}</style></head><body><div class="c">
<span class="t">DEV ONLY · ไม่ใช่ LINE จริง</span><h1>จำลองการเข้าสู่ระบบ LINE (LIFF)</h1>
<p>มีเฉพาะตอน <code>npm run dev</code> ของจริงจะเปิด LINE แล้วส่ง ID token ให้ backend ตรวจกับ LINE และแท็บ LINE_USERS</p>
${btn('พนักงาน (แอดมิน)', 'mock-U-dev-admin', 'ok')}
${btn('พนักงาน (ผู้โหวตทั่วไป)', 'mock-U-dev-voter', 'alt')}
${btn('ลงทะเบียนแล้วแต่จับคู่ไม่ได้ (เปลี่ยนรูป LINE)', 'mock-U-changed-pic', 'alt')}
${btn('LINE ที่ยังไม่ลงทะเบียนพนักงาน', 'mock-U-not-registered', 'no')}
<a class="no" href="${back({ error: 'access_denied' })}">ยกเลิก</a>
</div></body></html>`
}

const requireAdmin = (u) => {
  if (!isAdmin(u)) throw new Fail(403, 'FORBIDDEN', 'สำหรับผู้ดูแลกิจกรรมเท่านั้น')
}
const imageData = (id) => uploads.get(id) || svgData(id)

const actions = {
  openCampaigns: (b, u) => ({ campaigns: campaigns.filter((c) => c.published).map((c) => ({ ...pub(c), done: u ? done(c, u.uid) : null })) }),
  campaign: (b, u) => ({ campaign: pub(voterCampaign(b, u)) }),
  login: (b) => {
    const idToken = String(b.idToken || '')
    if (!idToken.startsWith('mock-')) throw new Fail(401, 'LINE_VERIFY_FAILED', 'ยืนยันตัวตนกับ LINE ไม่สำเร็จ หรือหมดอายุ กรุณาเข้าสู่ระบบใหม่')
    const sub = idToken.slice(5)
    const u = USERS[sub] || USERS[accessLinks.get(sub)]
    if (!u) {
      const prev = accessReqs.get(sub)
      accessReqs.set(sub, { lineName: 'ผู้ทดสอบ LINE ใหม่', empId: prev?.empId || '', status: prev?.empId ? 'รอยืนยัน' : 'ยังไม่แจ้งรหัส', requestedAt: now() })
      const requestToken = randomBytes(12).toString('hex')
      reqTokens.set(requestToken, sub)
      throw new Fail(403, 'NOT_REGISTERED', 'บัญชี LINE “ผู้ทดสอบ LINE ใหม่” ยังไม่ได้ลงทะเบียนพนักงาน หรือระบบจับคู่กับรายชื่อไม่ได้ (เช่นเปลี่ยนรูปหรือชื่อ LINE หลังลงทะเบียน)', {
        lineHrUrl: hrUrl(),
        requestToken,
        requested: Boolean(prev?.empId),
        lineName: 'ผู้ทดสอบ LINE ใหม่',
      })
    }
    const token = randomBytes(16).toString('hex')
    sessions.set(token, u.uid)
    return { token, user: profile(u) }
  },
  me: (b, u) => ({ user: profile(u) }),
  requestAccess: (b) => {
    const sub = reqTokens.get(b.requestToken)
    if (!sub) throw new Fail(401, 'REQUEST_EXPIRED', 'คำขอหมดอายุ กรุณากดเข้าสู่ระบบด้วย LINE อีกครั้ง')
    if (!String(b.empId || '').trim()) throw new Fail(400, 'BAD_EMP', 'กรุณาใส่รหัสพนักงาน')
    Object.assign(accessReqs.get(sub), { empId: String(b.empId).trim(), status: 'รอยืนยัน' })
    return { requested: true }
  },
  accessRequests: (b, u) => {
    requireAdmin(u)
    return {
      requests: [...accessReqs.entries()]
        .filter(([, r]) => !['อนุมัติแล้ว', 'ปฏิเสธ'].includes(r.status))
        .map(([sub, r]) => {
          const emp = Object.values(USERS).find((x) => x.empId === r.empId)
          const suggestions = Object.values(USERS)
            .filter((x) => x.nick === r.lineName && x !== emp)
            .map((x) => ({ empId: x.empId, display: display(x), lineName: x.nick, samePicture: false }))
          return { sub, lineName: r.lineName, picture: svgData('av3'), empId: r.empId, status: r.status, requestedAt: r.requestedAt, employee: emp ? { empId: emp.empId, display: display(emp), dept: emp.dept, branch: emp.branch, photoId: emp.avatarId, lineName: emp.nick } : null, nameMismatch: Boolean(emp && emp.nick !== r.lineName), samePicture: false, suggestions }
        }),
    }
  },
  resolveAccess: (b, u) => {
    requireAdmin(u)
    const r = accessReqs.get(b.sub)
    if (!r) throw new Fail(404, 'REQUEST_NOT_FOUND', 'ไม่พบคำขอนี้')
    if (b.approve) {
      const emp = Object.values(USERS).find((x) => x.empId === String(b.empId || r.empId))
      if (!emp) throw new Fail(400, 'UNKNOWN_EMPLOYEE', `ไม่พบรหัสพนักงาน ${b.empId || r.empId} ในรายชื่อที่ลงทะเบียน LINE HR`)
      if (!b.force && emp.nick !== r.lineName) throw new Fail(409, 'CHECK_MATCH', `ชื่อ LINE “${r.lineName}” และรูปไม่ตรงกับ ${display(emp)} (ชื่อใน LINE HR: ${emp.nick})`)
      accessLinks.set(b.sub, emp.uid)
      r.status = 'อนุมัติแล้ว'
    } else r.status = 'ปฏิเสธ'
    return { sub: b.sub }
  },
  entries: (b, u) => {
    const c = voterCampaign(b, u)
    const mine = votesOf(c).find((v) => v.uid === u.uid)
    return {
      votedEntryId: mine?.entryId ?? null,
      entries: c.entries.map(({ by, ...e }) => ({ ...e, mine: Boolean(by) && by === u.uid, votes: visible(c, u, Boolean(mine)) ? countOf(c, e.id) : undefined })),
    }
  },
  results: (b, u) => {
    const c = voterCampaign(b, u)
    const d = done(c, u.uid)
    const v = visible(c, u, d)
    return { mode: c.resultsMode, visible: v, done: d, updatedAt: new Date().toISOString(), data: v ? live(c) : null }
  },
  images: (b) => ({ images: Object.fromEntries((b.ids || []).slice(0, 8).map((id) => [id, imageData(id)])) }),
  vote: async (b, u) => {
    await wait(500)
    const c = voterCampaign(b, u)
    if (b.mockFail) throw new Fail(503, 'BUSY', 'ระบบบันทึกคะแนนไม่สำเร็จ กรุณาลองอีกครั้ง')
    if (isClosed(c)) throw new Fail(403, 'CLOSED', 'ปิดรับโหวตแล้ว')
    if (phasesOf(c).vote === 'soon') throw new Fail(403, 'VOTE_NOT_OPEN', 'ยังไม่เปิดโหวต')
    const entry = c.entries.find((e) => e.id === b.entryId)
    if (!entry) throw new Fail(404, 'ENTRY_NOT_FOUND', 'ไม่พบผลงานนี้')
    if (entry.by && entry.by === u.uid) throw new Fail(400, 'OWN_ENTRY', 'โหวตให้ผลงานของตัวเองไม่ได้ ลองเลือกผลงานของเพื่อน ๆ ดูนะ')
    const mine = votesOf(c).find((v) => v.uid === u.uid)
    if (mine) throw new Fail(409, 'ALREADY_VOTED', 'บัญชีนี้โหวตไปแล้ว', { votedEntryId: mine.entryId })
    votes.push({ campaignId: c.id, uid: u.uid, entryId: entry.id })
    return { entryId: entry.id, votes: visible(c, u, true) ? countOf(c, entry.id) : undefined }
  },
  submitEntry: async (b, u) => {
    const c = voterCampaign(b, u)
    if (c.source !== 'app' || !c.allowSubmit) throw new Fail(403, 'SUBMIT_OFF', 'กิจกรรมนี้ยังไม่เปิดให้ส่งผลงาน')
    if (phasesOf(c).submit === 'soon') throw new Fail(403, 'SUBMIT_NOT_OPEN', 'ยังไม่เปิดรับผลงาน')
    if (phasesOf(c).submit !== 'open') throw new Fail(403, 'CLOSED', 'ปิดรับผลงานแล้ว')
    if (!String(b.title || '').trim()) throw new Fail(400, 'BAD_TITLE', 'กรุณาตั้งชื่อผลงาน')
    if (c.entries.some((e) => e.by === u.uid)) throw new Fail(409, 'ALREADY_SUBMITTED', 'คุณส่งผลงานในกิจกรรมนี้แล้ว (ลบผลงานเดิมก่อนถ้าต้องการส่งใหม่)')
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(b.image || '')) throw new Fail(400, 'BAD_IMAGE', 'ไฟล์รูปไม่ถูกต้อง รองรับ JPG, PNG, WEBP')
    await wait(500)
    const id = rid('up')
    uploads.set(id, b.image)
    const entry = { id, title: b.title.trim(), author: display(u), imageId: id, width: b.width || null, height: b.height || null, by: u.uid }
    c.entries.push(entry)
    const { by, ...pubEntry } = entry
    return { entry: { ...pubEntry, mine: true, votes: 0 } }
  },
  deleteMyEntry: (b, u) => {
    const c = voterCampaign(b, u)
    const e = c.entries.find((x) => x.id === b.entryId)
    if (!e || e.by !== u.uid) throw new Fail(404, 'ENTRY_NOT_FOUND', 'ไม่พบผลงานของคุณ')
    if (phasesOf(c).submit !== 'open') throw new Fail(403, 'SUBMIT_CLOSED', 'ปิดรับผลงานแล้ว เปลี่ยนหรือลบผลงานไม่ได้')
    if (votesOf(c).some((v) => v.entryId === e.id)) throw new Fail(409, 'HAS_VOTES', 'ผลงานนี้มีคนโหวตแล้ว ลบไม่ได้')
    c.entries = c.entries.filter((x) => x.id !== e.id)
    return { entryId: e.id }
  },
  form: (b, u) => {
    const c = voterCampaign(b, u)
    const mine = responsesOf(c).find((r) => r.uid === u.uid)
    return { questions: c.questions, myAnswers: mine?.answers ?? null, results: visible(c, u, Boolean(mine)) ? aggregate(c, false) : null }
  },
  submitResponse: async (b, u) => {
    await wait(500)
    const c = voterCampaign(b, u)
    if (b.mockFail) throw new Fail(503, 'BUSY', 'ระบบบันทึกคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง')
    if (isClosed(c)) throw new Fail(403, 'CLOSED', 'ปิดรับคำตอบแล้ว')
    const answers = cleanAnswers(c, b.answers || {})
    if (responsesOf(c).some((r) => r.uid === u.uid)) throw new Fail(409, 'ALREADY_ANSWERED', 'บัญชีนี้ส่งคำตอบไปแล้ว')
    responses.push({ campaignId: c.id, uid: u.uid, answers })
    return { answers, results: visible(c, u, true) ? aggregate(c, false) : null }
  },
  stats: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    const vs = votesOf(c)
    return {
      campaign: pub(c),
      totalVotes: vs.length,
      voters: new Set(vs.map((v) => v.uid)).size,
      eligible: Object.keys(USERS).length,
      updatedAt: new Date().toISOString(),
      entries: c.entries.map((e) => ({ id: e.id, title: e.title, author: e.author, imageId: e.imageId, votes: countOf(c, e.id) })),
    }
  },
  formResults: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    return { campaign: pub(c), eligible: Object.keys(USERS).length, updatedAt: new Date().toISOString(), ...aggregate(c, true) }
  },
  campaigns: (b, u) => {
    requireAdmin(u)
    return { campaigns: [...campaigns].reverse().map((c) => ({ ...strip(c), closed: isClosed(c) })) }
  },
  campaignEntries: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    return { entries: c.entries.map((e) => ({ ...e, votes: countOf(c, e.id) })), detected: c.source === 'sheet' ? detected(c) : null }
  },
  campaignQuestions: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    return { questions: c.questions, responses: responsesOf(c).length }
  },
  saveQuestions: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    if (responsesOf(c).length) throw new Fail(409, 'HAS_RESPONSES', 'มีคนตอบแล้ว แก้คำถามไม่ได้ ให้สร้างกิจกรรมใหม่แทน')
    const qs = (b.questions || []).map((q, i) => {
      if (!String(q.title || '').trim()) throw new Fail(400, 'BAD_QUESTION', `คำถามข้อ ${i + 1} ยังไม่มีหัวข้อ`)
      const out = { ...q, id: q.id || rid('q'), title: q.title.trim(), options: [] }
      if (q.type === 'single' || q.type === 'multi') {
        out.options = (q.options || []).filter((o) => o.label?.trim() || o.imageId).map((o) => ({ ...o, id: o.id || rid('o') }))
        if (out.options.length < 2) throw new Fail(400, 'FEW_OPTIONS', `คำถามข้อ ${i + 1} ต้องมีตัวเลือกอย่างน้อย 2 ข้อ`)
      }
      return out
    })
    if (!qs.length) throw new Fail(400, 'NO_QUESTIONS', 'เพิ่มคำถามอย่างน้อย 1 ข้อ')
    c.questions = qs
    return { questions: qs }
  },
  uploadImage: async (b, u) => {
    requireAdmin(u)
    byId(b.campaignId)
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(b.image || '')) throw new Fail(400, 'BAD_IMAGE', 'ไฟล์รูปไม่ถูกต้อง รองรับ JPG, PNG, WEBP')
    await wait(300)
    const id = rid('up')
    uploads.set(id, b.image)
    return { imageId: id, width: b.width, height: b.height }
  },
  saveCampaign: (b, u) => {
    requireAdmin(u)
    const x = b.campaign || {}
    const prev = x.id ? byId(x.id) : null
    if (!String(x.title || '').trim()) throw new Fail(400, 'BAD_TITLE', 'กรุณาใส่ชื่อกิจกรรม')
    const source = ['sheet', 'form'].includes(x.source) ? x.source : 'app'
    if (source === 'sheet' && !/\/d\/[-\w]{20,}/.test(x.sheetUrl || '')) {
      throw new Fail(400, 'BAD_SHEET', 'ลิงก์ชีทไม่ถูกต้อง ให้คัดลอกลิงก์จากแถบที่อยู่ของ Google Sheets')
    }
    if (prev && prev.source !== source && (votesOf(prev).length || responsesOf(prev).length)) {
      throw new Fail(409, 'HAS_VOTES', 'กิจกรรมนี้มีคนโหวต/ตอบแล้ว เปลี่ยนประเภทไม่ได้ ให้สร้างกิจกรรมใหม่แทน')
    }
    const next = {
      id: prev?.id || `c${Date.now()}`,
      title: x.title.trim(),
      subtitle: String(x.subtitle || '').trim(),
      endsAt: x.endsAt || '',
      ...Object.fromEntries(TIMES.map((k) => [k, x[k] || ''])),
      resultsMode: ['never', 'always', 'afterVote', 'afterClose'].includes(x.resultsMode) ? x.resultsMode : 'never',
      source,
      sheetUrl: source === 'sheet' ? x.sheetUrl : '',
      createdAt: prev?.createdAt || now(),
      createdBy: prev?.createdBy || display(u),
      published: prev ? prev.published : false,
      allowSubmit: source === 'app' && Boolean(x.allowSubmit),
      entries: prev && prev.source === source ? prev.entries : source === 'sheet' ? sheetEntries : [],
      questions: prev?.questions || [],
    }
    if (prev) Object.assign(prev, next)
    else campaigns.push(next)
    return { campaign: strip(next), detected: source === 'sheet' ? detected(next) : null }
  },
  deleteCampaign: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    campaigns.splice(campaigns.indexOf(c), 1)
    return { campaignId: c.id }
  },
  setAllowSubmit: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    c.allowSubmit = Boolean(b.allowSubmit)
    if (c.allowSubmit && future(c.submitStartsAt)) c.submitStartsAt = ''
    if (c.allowSubmit && c.submitEndsAt && !future(c.submitEndsAt)) c.submitEndsAt = ''
    return { campaign: pub(c) }
  },
  setClosed: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    if (b.closed) c.endsAt = new Date(Date.now() - 1000).toISOString()
    else {
      if (isClosed(c)) c.endsAt = ''
      if (future(c.startsAt)) c.startsAt = ''
    }
    return { campaign: pub(c) }
  },
  setResultsMode: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    c.resultsMode = b.mode
    return { campaign: pub(c) }
  },
  setPublished: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    c.published = Boolean(b.published)
    return { campaign: pub(c) }
  },
  addEntry: async (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    if (c.source !== 'app') throw new Fail(400, 'WRONG_SOURCE', 'กิจกรรมนี้ดึงผลงานจากชีท เพิ่มรูปในแอปไม่ได้')
    if (!String(b.title || '').trim()) throw new Fail(400, 'BAD_TITLE', 'กรุณาใส่ชื่อผลงาน')
    if (!String(b.author || '').trim()) throw new Fail(400, 'BAD_AUTHOR', 'กรุณาใส่ชื่อเจ้าของผลงาน')
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(b.image || '')) throw new Fail(400, 'BAD_IMAGE', 'ไฟล์รูปไม่ถูกต้อง รองรับ JPG, PNG, WEBP')
    await wait(400)
    const id = rid('up')
    uploads.set(id, b.image)
    const entry = { id, title: b.title.trim(), author: b.author.trim(), imageId: id, width: b.width || null, height: b.height || null }
    c.entries.push(entry)
    return { entry: { ...entry, votes: 0 } }
  },
  deleteEntry: (b, u) => {
    requireAdmin(u)
    const c = byId(b.campaignId)
    if (votesOf(c).some((v) => v.entryId === b.entryId)) throw new Fail(409, 'HAS_VOTES', 'ผลงานนี้มีคนโหวตแล้ว ลบไม่ได้')
    c.entries = c.entries.filter((e) => e.id !== b.entryId)
    return { entryId: b.entryId }
  },
  getLineHrLink: (b, u) => {
    requireAdmin(u)
    return { value: hrLink, url: hrUrl() }
  },
  saveLineHrLink: (b, u) => {
    requireAdmin(u)
    const v = String(b.value || '').trim()
    if (v && !/^@[\w.\-]+$/.test(v) && !/^https:\/\/(line\.me|lin\.ee|liff\.line\.me)\/\S+$/.test(v)) {
      throw new Fail(400, 'BAD_LINK', 'ใส่ LINE ID ที่ขึ้นต้นด้วย @ หรือลิงก์ https://lin.ee/… / https://line.me/…')
    }
    hrLink = v
    return { value: v, url: hrUrl() }
  },
  employees: (b, u) => {
    requireAdmin(u)
    return { employees: Object.values(USERS).map((x) => ({ empId: x.empId, display: display(x), dept: x.dept })) }
  },
  admins: (b, u) => {
    requireAdmin(u)
    return { admins: adminIds.map((id) => ({ empId: id, display: display(Object.values(USERS).find((x) => x.empId === id) || { name: '(ไม่พบ)', nick: '' }) })) }
  },
  saveAdmins: (b, u) => {
    requireAdmin(u)
    const ids = [...new Set((b.empIds || []).map(String))]
    const unknown = ids.filter((id) => !Object.values(USERS).some((x) => x.empId === id))
    if (unknown.length) throw new Fail(400, 'UNKNOWN_EMPLOYEE', `ไม่พบรหัสพนักงาน ${unknown.join(', ')} ในรายชื่อที่ลงทะเบียน LINE HR`)
    if (!ids.includes(u.empId)) throw new Fail(400, 'SELF_REMOVE', 'ลบตัวเองออกจากผู้ดูแลไม่ได้')
    adminIds = ids
    return actions.admins(b, u)
  },
}
const PUBLIC = new Set(['login', 'requestAccess'])
const OPTIONAL_USER = new Set(['openCampaigns', 'campaign'])

export default function mockBackend() {
  return {
    name: 'vote-together-mock-backend',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost')
        if (url.pathname === '/mock-line/authorize') return send(res, 200, authorizePage(url.searchParams), 'text/html; charset=utf-8')
        if (url.pathname !== '/mock-api' || req.method !== 'POST') return next()

        await wait(200 + Math.random() * 250)
        try {
          const body = await readJson(req)
          const fn = actions[body.action]
          if (!fn) throw new Fail(404, 'NOT_FOUND', 'ไม่รู้จักคำสั่งนี้')
          const user = USERS[sessions.get(body.token)] || null
          if (!PUBLIC.has(body.action) && !OPTIONAL_USER.has(body.action) && !user) {
            throw new Fail(401, 'SESSION_EXPIRED', 'กรุณาเข้าสู่ระบบด้วย LINE อีกครั้ง')
          }
          return send(res, 200, { ok: true, version: 'mock', now: Date.now(), ...(await fn(body, user)) })
        } catch (err) {
          return send(res, 200, err.body || { ok: false, status: 500, code: 'SERVER_ERROR', message: String(err) })
        }
      })
    },
  }
}
