import { useEffect, useState } from 'react'
import { Bell, X } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import {
  getDevicePushState,
  requestAndEnableWebPush,
  OPTIN_DISMISSED_KEY as DISMISSED_KEY,
} from '../../services/webPush'
import { initPushNotifications } from '../../services/pushNotifications'
import { nudgeDue } from '../../utils/notificationNudge'

/**
 * "You're missing messages from school" — for a parent whose notifications are
 * off on THIS device. Web and native app both.
 *
 * It used to be a one-shot web banner: swiped away once, never seen again, and
 * never shown at all to a parent who had tapped "Block". Those are exactly the
 * families who miss a teacher's message, and since #176 staff can see it
 * ("Not notified"). So now:
 *
 *  • it comes back every NUDGE_EVERY_DAYS after being dismissed — a nudge, not
 *    a nag, and not a modal;
 *  • not asked yet → one "Turn on" tap (web: the browser prompt; app: the OS
 *    prompt). We still never auto-prompt: browsers penalise unsolicited asks;
 *  • blocked → the steps for this device. No API can lift a block, so a "Turn
 *    on" button there would be a lie;
 *  • never on a day the contact-details check has already interrupted them.
 *
 * Silent when notifications work, when the parent turned this device off in
 * Connect's own settings (their choice — "granted-off"), on an iPhone browser
 * tab (InstallPrompt handles "add to Home Screen" first), and where push is
 * unsupported. Notification settings clears the dismissal, so there is always
 * a way back.
 */
/** Written by the contact-details prompt the day it shows (shared package). */
const CONTACT_PROMPT_DAY_KEY = 'wasil-contact-prompt-shown-on'
/** Let the contact-details prompt claim the day first if it is going to. */
const SETTLE_MS = 3000

type NudgeState = 'web-ask' | 'web-denied' | 'native-ask' | 'native-denied'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && (navigator as unknown as { maxTouchPoints?: number }).maxTouchPoints! > 1)
}

async function detect(): Promise<NudgeState | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { receive } = await PushNotifications.checkPermissions()
      if (receive === 'granted') return null
      return receive === 'denied' ? 'native-denied' : 'native-ask'
    } catch {
      return null
    }
  }
  const state = getDevicePushState()
  if (state === 'default') return 'web-ask'
  if (state === 'denied') return 'web-denied'
  return null
}

function stepsFor(state: NudgeState): string | null {
  const ios = Capacitor.isNativePlatform() ? Capacitor.getPlatform() === 'ios' : isIosDevice()
  if (state === 'native-denied') {
    return ios
      ? 'Open your iPhone Settings → Notifications → tap this app → turn on Allow Notifications.'
      : 'Open your phone Settings → Apps → tap this app → Notifications → turn them on.'
  }
  if (state === 'web-denied') {
    return ios
      ? 'Open your iPhone Settings → Notifications → tap this app → turn on Allow Notifications.'
      : 'Notifications are blocked for this site. Tap the icon to the left of the web address → Notifications → Allow.'
  }
  return null
}

export function NotificationOptIn() {
  const [state, setState] = useState<NudgeState | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      if (!nudgeDue(read(DISMISSED_KEY))) return
      if (read(CONTACT_PROMPT_DAY_KEY) === today()) return
      const s = await detect()
      if (!cancelled) setState(s)
    }, SETTLE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])

  const remember = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, new Date().toISOString())
    } catch {
      // best effort
    }
  }

  const dismiss = () => {
    setState(null)
    remember()
  }

  const enable = async () => {
    setBusy(true)
    try {
      if (state === 'native-ask') await initPushNotifications()
      else await requestAndEnableWebPush()
    } finally {
      setBusy(false)
      // Whatever they chose, hide and wait the full interval before asking again.
      setState(null)
      remember()
    }
  }

  if (!state) return null
  const steps = stepsFor(state)

  return (
    <div
      className="fixed left-4 right-4 z-40 bg-white rounded-warm shadow-lg border border-burgundy-100 flex items-start gap-3 px-4 py-3"
      // Sits above the install nudge (which is anchored ~76px) so they don't overlap.
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 140px)' }}
      role="status"
    >
      <div className="w-9 h-9 rounded-full bg-burgundy-50 flex items-center justify-center flex-shrink-0">
        <Bell className="w-4 h-4 text-burgundy" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-gray-900">You’re missing messages from school</p>
        <p className="text-xs text-gray-500 mt-0.5">
          {steps ?? 'Turn on notifications so you see messages from your child’s teacher straight away.'}
        </p>
      </div>
      {!steps && (
        <button
          onClick={enable}
          disabled={busy}
          className="flex-shrink-0 self-center text-sm font-semibold text-white bg-burgundy rounded-warm-btn px-3 py-2 disabled:opacity-60"
        >
          {busy ? 'Turning on…' : 'Turn on'}
        </button>
      )}
      <button
        onClick={dismiss}
        aria-label="Not now"
        className="flex-shrink-0 w-8 h-8 flex items-center justify-center text-gray-400"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}
