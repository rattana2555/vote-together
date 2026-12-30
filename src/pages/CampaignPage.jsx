import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import Button, { LineIcon } from '../components/Button.jsx'
import GalleryView from '../components/GalleryView.jsx'
import FormView from '../components/FormView.jsx'
import AdminResultsNotice from '../components/AdminResultsNotice.jsx'
import CloseVotingButton from '../components/CloseVotingButton.jsx'
import PhaseBar from '../components/PhaseBar.jsx'
import { GallerySkeleton } from '../components/Skeleton.jsx'
import { api } from '../lib/api.js'
import { cachedCampaign, fetchCampaign, fetchEntries, rememberCampaign } from '../lib/dataCache.js'
import { isLoginConfigured } from '../config.js'
import { linkProps, navigate } from '../lib/router.js'
import { page, rise, stagger } from '../lib/motion.js'
import { usePhases } from '../lib/usePhases.js'
import { useSession } from '../state/session.jsx'
import { SOURCE_LABEL, fmtDeadline } from './HomePage.jsx'

const VOTE_LABEL = { soon: 'ยังไม่เปิดโหวต', open: 'กำลังเปิดรับโหวต', closed: 'ปิดรับโหวตแล้ว' }

function AllowSubmitToggle({ campaign, open, onChange }) {
  const [busy, setBusy] = useState(false)
  const toggle = async () => {
    setBusy(true)
    try {
      onChange(await api.setAllowSubmit(campaign.id, !open))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button size="sm" variant={open ? 'ghost' : 'primary'} onClick={toggle} disabled={busy}>
      {busy ? <span className="spinner" aria-hidden="true" /> : null}
      {open ? 'ปิดรับผลงานจากพนักงาน' : 'เปิดให้พนักงานส่งผลงานเอง'}
    </Button>
  )
}

export default function CampaignPage({ id }) {
  const { user, ready, login } = useSession()
  const [campaign, setCampaignState] = useState(() => cachedCampaign(id))
  const [error, setError] = useState('')
  const phases = usePhases(campaign)
  const setCampaign = (c) => {
    rememberCampaign(c)
    setCampaignState(c)
  }

  useEffect(() => {
    if (!ready) return
    setCampaignState(cachedCampaign(id))
    setError('')
    let alive = true
    // Ask for the campaign and its entries together instead of one after the other.
    const fresh = fetchCampaign(id)
    if (user) {
      const known = cachedCampaign(id)
      if (!known || known.source !== 'form') fetchEntries(id).catch(() => {})
    }
    fresh.then(
      (c) => alive && setCampaignState(c),
      (err) => alive && setError(err.message),
    )
    return () => {
      alive = false
    }
  }, [id, ready, user])

  let body
  if (error) {
    body = (
      <div className="empty">
        <p>{error}</p>
        <Button variant="ghost" onClick={() => navigate('/')}>
          กลับไปหน้ากิจกรรม
        </Button>
      </div>
    )
  } else if (!campaign || !ready) {
    body = <GallerySkeleton />
  } else if (!user) {
    body = (
      <div className="empty gate">
        <p>
          <b>กิจกรรมนี้เปิดให้เฉพาะพนักงาน</b>
          <br />
          เข้าสู่ระบบด้วย LINE ที่ลงทะเบียนกับบริษัทเพื่อร่วมกิจกรรม
        </p>
        {isLoginConfigured() && (
          <Button variant="line" onClick={() => login(`/c/${id}`).catch(() => navigate('/login'))}>
            <LineIcon /> เข้าสู่ระบบด้วย LINE
          </Button>
        )}
      </div>
    )
  } else {
    body = (
      <>
        {user.role === 'admin' && (
          <div className="admin-bar">
            <span className={`tag ${phases.vote === 'open' ? 'tag-live' : ''}`}>{VOTE_LABEL[phases.vote]}</span>
            <CloseVotingButton campaign={campaign} onChange={setCampaign} />
            {campaign.source === 'app' && phases.vote !== 'closed' && (
              <AllowSubmitToggle campaign={campaign} open={phases.submit === 'open'} onChange={setCampaign} />
            )}
          </div>
        )}
        {user.role === 'admin' && <AdminResultsNotice campaign={campaign} onChange={setCampaign} />}
        <PhaseBar campaign={campaign} phases={phases} />
        {campaign.source === 'form' ? (
          <FormView key={`${campaign.resultsMode}-${campaign.closed}`} campaign={campaign} />
        ) : (
          <GalleryView key={`${campaign.resultsMode}-${campaign.closed}-${campaign.allowSubmit}`} campaign={campaign} phases={phases} user={user} />
        )}
      </>
    )
  }

  return (
    <motion.main {...page} className="page section">
      <a {...linkProps('/')} className="back-link">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        กิจกรรมทั้งหมด
      </a>
      {campaign && (
        <motion.header className="campaign-head" variants={stagger(0.07)} initial="hidden" animate="show">
          <motion.span variants={rise} className="eyebrow">
            <span className="eyebrow-dot" />
            {SOURCE_LABEL[campaign.source]} · {fmtDeadline(campaign)}
          </motion.span>
          <motion.h1 variants={rise}>{campaign.title}</motion.h1>
          {campaign.subtitle && <motion.p variants={rise}>{campaign.subtitle}</motion.p>}
          {!campaign.published && <motion.span variants={rise} className="tag">ซ่อนอยู่ · แอดมินเห็นเป็นตัวอย่าง</motion.span>}
        </motion.header>
      )}
      {body}
    </motion.main>
  )
}
