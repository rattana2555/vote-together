import { fmtWhen } from '../lib/phase.js'

const describe = (phase, startsAt, endsAt, closedText) => {
  if (phase === 'soon') return `เริ่ม ${fmtWhen(startsAt)}`
  if (phase === 'closed') return closedText
  return endsAt ? `เปิดอยู่ · ถึง ${fmtWhen(endsAt)}` : 'เปิดอยู่'
}

// Photo contests: shows voters which part is open now, sending photos or voting.
export default function PhaseBar({ campaign, phases }) {
  if (campaign.source === 'form' || (phases.submit === 'off' && !campaign.startsAt)) return null
  const steps = [
    phases.submit !== 'off' && ['ส่งภาพ', phases.submit, describe(phases.submit, campaign.submitStartsAt, campaign.submitEndsAt || campaign.endsAt, 'ปิดรับแล้ว')],
    ['โหวต', phases.vote, describe(phases.vote, campaign.startsAt, campaign.endsAt, 'ปิดโหวตแล้ว')],
  ].filter(Boolean)
  return (
    <div className="phase-bar">
      {steps.map(([name, phase, text]) => (
        <div key={name} className={`phase is-${phase}`}>
          <b>{name}</b>
          <span>{text}</span>
        </div>
      ))}
    </div>
  )
}
