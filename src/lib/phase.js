// When can people send photos, and when can they vote? The two run on their own times.
// Same rules as votePhase/submitPhase in gas/Code.gs (tests/gas-form-flow.mjs compares them); the backend has the last word.
//   no start time = open right away · no end time for photos = ends with voting · voting closed always stops photos too

let offset = 0 // backend clock minus this device's clock
export const syncClock = (serverNow) => {
  if (Number.isFinite(serverNow)) offset = serverNow - Date.now()
}
export const clockNow = () => Date.now() + offset

const ms = (iso) => (iso ? new Date(iso).getTime() : NaN)

export function phasesOf(c, now = clockNow()) {
  const past = (iso) => now > ms(iso)
  const future = (iso) => now < ms(iso)
  const vote = past(c.endsAt) ? 'closed' : future(c.startsAt) ? 'soon' : 'open'
  let submit = 'off'
  if (c.source === 'app' && c.allowSubmit) {
    submit = vote === 'closed' || past(c.submitEndsAt) ? 'closed' : future(c.submitStartsAt) ? 'soon' : 'open'
  }
  return { vote, submit }
}

// Milliseconds until the next start or end time, or null when nothing is ahead.
export function untilNextChange(c, now = clockNow()) {
  const ahead = [c.startsAt, c.endsAt, c.submitStartsAt, c.submitEndsAt].map(ms).filter((t) => t > now)
  return ahead.length ? Math.min(...ahead) - now : null
}

export const fmtWhen = (iso) =>
  `${new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} น.`
