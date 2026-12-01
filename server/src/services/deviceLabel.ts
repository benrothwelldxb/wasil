/**
 * A device token, described so the office can ask a parent the right question.
 *
 * "Web" on the Parents page told staff only that SOME browser had once said
 * yes — usually not the phone the parent is complaining about. "Mac · Chrome"
 * or "iPhone · Home Screen app" says which device to look at.
 *
 * Worked out from the User-Agent when the device registers. Deliberately
 * coarse: device family, browser, and whether it is the installed app.
 */
export function deviceLabel(
  platform: string,
  userAgent: string | undefined | null,
  installed?: boolean,
): string {
  const ua = userAgent ?? ''
  const device = deviceFamily(ua)

  if (platform === 'ios') return `${device === 'iPad' ? 'iPad' : 'iPhone'} app`
  if (platform === 'android') return 'Android app'

  // iPhone/iPad browsers can only receive web push from the Home Screen app,
  // so that is the only way a web token from one can exist.
  if (device === 'iPhone' || device === 'iPad') return `${device} · Home Screen app`

  const browser = browserName(ua)
  const parts = [device ?? 'Unknown device', browser].filter(Boolean)
  if (installed) parts.push('installed app')
  return parts.join(' · ')
}

function deviceFamily(ua: string): string | null {
  if (/iPhone|iPod/i.test(ua)) return 'iPhone'
  if (/iPad/i.test(ua)) return 'iPad'
  if (/Android/i.test(ua)) return 'Android'
  if (/CrOS/i.test(ua)) return 'Chromebook'
  if (/Windows/i.test(ua)) return 'Windows'
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac'
  if (/Linux/i.test(ua)) return 'Linux'
  return null
}

function browserName(ua: string): string | null {
  // Order matters: Edge, Opera and Samsung all also claim "Chrome", and
  // Chrome claims "Safari".
  if (/Edg(e|A|iOS)?\//.test(ua)) return 'Edge'
  if (/OPR\/|Opera/.test(ua)) return 'Opera'
  if (/SamsungBrowser/.test(ua)) return 'Samsung Internet'
  if (/Firefox|FxiOS/.test(ua)) return 'Firefox'
  if (/Chrome|CriOS|Chromium/.test(ua)) return 'Chrome'
  if (/Safari/.test(ua)) return 'Safari'
  return null
}
