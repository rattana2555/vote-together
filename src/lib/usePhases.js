import { useEffect, useState } from 'react'
import { phasesOf, untilNextChange } from './phase.js'

const MAX_TIMEOUT = 2 ** 31 - 1

// Phases of a campaign that flip on time while the page stays open, without asking the backend.
export function usePhases(campaign) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!campaign) return
    let timer = 0
    const update = () => {
      tick((n) => n + 1)
      arm()
    }
    const arm = () => {
      clearTimeout(timer)
      const ms = untilNextChange(campaign)
      if (ms !== null) timer = setTimeout(update, Math.min(ms + 300, MAX_TIMEOUT))
    }
    // Phones pause timers while the app is in the background.
    const onVisible = () => document.visibilityState === 'visible' && update()
    arm()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [campaign])
  return campaign ? phasesOf(campaign) : { vote: 'open', submit: 'off' }
}
