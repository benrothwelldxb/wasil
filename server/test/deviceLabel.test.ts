import { describe, it, expect } from 'vitest'
import { deviceLabel } from '../src/services/deviceLabel'

/**
 * "Web" told the office only that SOME browser had once said yes. The label
 * says which one, so staff can ask the parent about the right device.
 */
const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  iphoneWebView: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
  winFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
}

describe('deviceLabel', () => {
  it('names the native apps by platform', () => {
    expect(deviceLabel('ios', UA.iphoneWebView)).toBe('iPhone app')
    expect(deviceLabel('ios', UA.ipad)).toBe('iPad app')
    expect(deviceLabel('ios', undefined)).toBe('iPhone app')
    expect(deviceLabel('android', UA.androidChrome)).toBe('Android app')
  })

  // iOS only delivers web push to a Home Screen app, so that's what it is.
  it('calls an iPhone web token the Home Screen app', () => {
    expect(deviceLabel('web', UA.iphoneSafari)).toBe('iPhone · Home Screen app')
    expect(deviceLabel('web', UA.ipad, false)).toBe('iPad · Home Screen app')
  })

  it('names device and browser for other web tokens', () => {
    expect(deviceLabel('web', UA.androidChrome)).toBe('Android · Chrome')
    expect(deviceLabel('web', UA.samsung)).toBe('Android · Samsung Internet')
    expect(deviceLabel('web', UA.macChrome)).toBe('Mac · Chrome')
    expect(deviceLabel('web', UA.macSafari)).toBe('Mac · Safari')
    expect(deviceLabel('web', UA.winEdge)).toBe('Windows · Edge')
    expect(deviceLabel('web', UA.winFirefox)).toBe('Windows · Firefox')
  })

  it('says when the web app was installed', () => {
    expect(deviceLabel('web', UA.androidChrome, true)).toBe('Android · Chrome · installed app')
  })

  it('copes with no user agent', () => {
    expect(deviceLabel('web', undefined)).toBe('Unknown device')
    expect(deviceLabel('web', '')).toBe('Unknown device')
  })
})
