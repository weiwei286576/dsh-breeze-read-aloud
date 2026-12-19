import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

const home = mkdtempSync(join(tmpdir(), 'dsh-breeze-read-aloud-test-'))
process.env.DSH_HOME = home
delete process.env.DSH_INSTALL_DIR

const plugin = await import('../host/index.js?test=' + Date.now())
const { findBrowserExecutable, buildCookieHeader } = await import('../host/browser-login.js')
const originalFetch = globalThis.fetch
const originalInfo = console.info
const originalWarn = console.warn

const disposers = []
const registrations = {}
const ctx = {
  effect(setup) {
    const dispose = setup()
    disposers.push(dispose)
  },
  textToSpeech: {
    register(provider) {
      registrations.provider = provider
      return () => { registrations.provider = undefined }
    },
  },
  webServer: {
    register(route) {
      registrations.route = route
      return () => { registrations.route = undefined }
    },
  },
}

plugin.apply(ctx)

function invoke(method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))])
    req.method = method
    req.url = path
    req.headers = { host: '127.0.0.1:62449', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }
    const res = {
      writableEnded: false,
      statusCode: 200,
      headers: {},
      setHeader(name, value) { this.headers[name.toLowerCase()] = String(value) },
      end(value) {
        if (value !== undefined) this.body = Buffer.isBuffer(value) ? value : Buffer.from(String(value))
        this.writableEnded = true
        resolve({
          status: this.statusCode,
          headers: this.headers,
          bytes: this.body ?? Buffer.alloc(0),
          get json() { return JSON.parse(this.bytes.toString('utf8')) },
        })
      },
    }
    registrations.route.handler(req, res).catch(reject)
  })
}

function installFetch(handler) {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    return handler(String(url), init)
  }
  return calls
}

test.after(() => {
  globalThis.fetch = originalFetch
  console.info = originalInfo
  console.warn = originalWarn
  for (const dispose of disposers) if (typeof dispose === 'function') dispose()
  rmSync(home, { recursive: true, force: true })
})

test('registers one provider and one loopback API route', () => {
  assert.equal(registrations.provider.info.id, 'breeze-tts')
  assert.equal(registrations.provider.info.location, 'cloud')
  assert.deepEqual(registrations.provider.info.audio, { encoding: 'pcm-s16le', sampleRate: 24000 })
  assert.equal(registrations.provider.info.maxCharacters, 1000)
  assert.deepEqual(registrations.provider.info.voices, ['voc_8rsb3nhb7645'])
  assert.equal(registrations.route.kind, 'prefix')
  assert.equal(registrations.route.path, '/breeze-tts/api')
})

test('speech text keeps ordinary prose, punctuation, decimals and versions intact', () => {
  const prose = '保留普通句子、中文标点，以及 — 破折号。'
  assert.equal(plugin.prepareSpeechText(prose), prose)
  assert.equal(plugin.prepareSpeechText('Version v0.3.0 costs 3.14 today.'), 'Version v0.3.0 costs 3.14 today.')
  assert.equal(plugin.prepareSpeechText('第一行\r\n第二行'), '第一行\n第二行')
})

test('speech text turns identifiers, paths and filenames into pronounceable words', () => {
  assert.equal(
    plugin.prepareSpeechText('请检查 action_required，再检查 autoRead、HTTPServer 和 docs/breeze-read-aloud。'),
    '请检查 action，required，再检查 auto Read、HTTP Server 和 docs 斜杠 breeze read aloud。',
  )
  assert.equal(
    plugin.prepareSpeechText('C:\\Users\\slw\\test_file.txt 和 README.md'),
    'C: 反斜杠 Users 反斜杠 slw 反斜杠 test，file 点 txt 和 README 点 md',
  )
  assert.equal(plugin.prepareSpeechText('BREEZE_API_KEY'), 'BREEZE，API，KEY')
})

test('speech text speaks URLs, e-mail addresses and operators instead of punctuation soup', () => {
  assert.equal(
    plugin.prepareSpeechText('详见 https://github.com/foo/bar_baz，或发到 foo.bar@example.com。'),
    '详见 网页链接，或发到 邮箱地址。',
  )
  assert.equal(
    plugin.prepareSpeechText('if (a !== b && c >= d) -> retry_api'),
    'if (a 不等于 b 并且 c 大于等于 d) 指向 retry，api',
  )
})

test('speech text stays within the provider limit after rewriting', () => {
  const normalized = plugin.prepareSpeechText('docs/breeze_read-aloud '.repeat(120))
  assert.ok(normalized.length <= 1000)
  assert.ok(normalized.length > 900)
})

test('Chinese speech selects Breeze standard TTS 2 with an explicit language code', () => {
  assert.deepEqual(plugin.speechModelOptions('你好，请检查 action_required。'), {
    model_id: 'breeze-tts-2',
    language_code: 'zh',
  })
  assert.deepEqual(plugin.speechModelOptions('Mixed 中文 and English still uses the Chinese route.'), {
    model_id: 'breeze-tts-2',
    language_code: 'zh',
  })
  assert.deepEqual(plugin.speechModelOptions('Hello, this is an English-only reply.'), {})
  assert.deepEqual(plugin.speechModelOptions('こんにちは、世界。'), {})
  assert.deepEqual(plugin.speechModelOptions('안녕하세요.'), {})
})

test('initial state is safe and does not expose a key', async () => {
  const response = await invoke('GET', '/breeze-tts/api/state')
  assert.equal(response.status, 200)
  assert.equal(response.json.ok, true)
  assert.equal(response.json.hasKey, false)
  assert.equal('apiKey' in response.json, false)
  assert.equal(response.json.availability.phase, 'failed')
  assert.equal(response.headers['cache-control'], 'no-store')
})

test('write route rejects non-loopback hosts, cross-site origins, non-JSON and malformed JSON', async () => {
  let response = await invoke('POST', '/breeze-tts/api/save', {}, { host: 'example.com' })
  assert.equal(response.status, 403)
  assert.equal(response.json.error.code, 'forbidden-host')

  response = await invoke('POST', '/breeze-tts/api/save', {}, { origin: 'https://evil.example' })
  assert.equal(response.status, 403)
  assert.equal(response.json.error.code, 'forbidden-origin')

  response = await invoke('POST', '/breeze-tts/api/save', '{}', { 'content-type': 'text/plain' })
  assert.equal(response.status, 415)

  response = await invoke('POST', '/breeze-tts/api/save', '{nope')
  assert.equal(response.status, 400)
  assert.equal(response.json.error.code, 'invalid-json')

  response = await invoke('POST', '/breeze-tts/api/save', '[]')
  assert.equal(response.status, 400)
})

test('saves, clamps and persists settings without returning the key', async () => {
  const secret = 'test-secret-breeze-key-1234'
  const response = await invoke('POST', '/breeze-tts/api/save', {
    apiKey: secret,
    voiceId: 'voc_xeh3w54cqvnp',
    speed: 9,
    volume: 0.001,
    guidanceScale: -4,
    speakerBoost: true,
    instructions: '  温柔而清晰  ',
    autoRead: true,
    manualRead: false,
  }, { origin: 'http://127.0.0.1:62449' })
  assert.equal(response.status, 200)
  assert.equal(response.json.hasKey, true)
  assert.equal(response.json.keyHint, '1234')
  assert.equal(JSON.stringify(response.json).includes(secret), false)
  assert.equal(response.json.voiceId, 'voc_xeh3w54cqvnp')
  assert.equal(response.json.speed, 2)
  assert.equal(response.json.volume, 0.01)
  assert.equal(response.json.guidanceScale, 1)
  assert.equal(response.json.speakerBoost, true)
  assert.equal(response.json.instructions, '  温柔而清晰  ')
  assert.equal(response.json.autoRead, true)
  assert.equal(response.json.manualRead, false)
  assert.equal(response.json.availability.phase, 'ready')
  assert.deepEqual(registrations.provider.info.voices, ['voc_xeh3w54cqvnp'])

  const stored = JSON.parse(readFileSync(join(home, 'breeze-tts', 'settings.json'), 'utf8'))
  assert.equal(stored.apiKey, secret)
  assert.equal(stored.autoRead, true)
  assert.equal(registrations.provider.availability.snapshot().phase, 'ready')
})

test('voice refresh sends the xi-api-key header and follows next_page_token', async () => {
  const pages = []
  installFetch(async (url, init) => {
    const parsed = new URL(url)
    pages.push(parsed)
    assert.equal(parsed.pathname, '/v1/voices')
    assert.equal(init.headers['xi-api-key'], 'test-secret-breeze-key-1234')
    if (!parsed.searchParams.get('next_page_token')) {
      return Response.json({
        voices: [
          { voice_id: 'voice-one', name: 'Voice One', tags: ['warm'] },
          { voice_id: 'voice-two', name: 'Voice Two', tags: 'ignored' },
        ],
        has_more: true,
        next_page_token: 'page two/token',
      })
    }
    assert.equal(parsed.searchParams.get('next_page_token'), 'page two/token')
    return Response.json({ voices: [{ voice_id: 'voice-three', name: 'Voice Three' }], has_more: false })
  })

  const response = await invoke('POST', '/breeze-tts/api/voices', {})
  assert.equal(response.status, 200)
  assert.deepEqual(response.json.voices.map(voice => voice.voice_id), ['voice-one', 'voice-two', 'voice-three'])
  assert.deepEqual(response.json.voices[0].tags, ['warm'])
  assert.deepEqual(response.json.voices[1].tags, [])
  assert.equal(response.json.state.voiceId, 'voice-one')
  assert.deepEqual(registrations.provider.info.voices, ['voice-one'])
  assert.equal(pages.length, 2)

  const saved = JSON.parse(readFileSync(join(home, 'breeze-tts', 'settings.json'), 'utf8'))
  assert.deepEqual(saved.voices.map(voice => voice.voice_id), ['voice-one', 'voice-two', 'voice-three'])
})

test('preview proxies raw PCM with the saved and unsaved parameters', async () => {
  const calls = installFetch(async (url, init) => {
    assert.equal(new URL(url).pathname, '/v1/text-to-speech/voice-two/stream')
    const body = JSON.parse(init.body)
    assert.equal(body.model_id, 'breeze-tts-2')
    assert.equal(body.language_code, 'zh')
    assert.equal(body.voice_settings.speed, 1.25)
    assert.equal(body.voice_settings.volume, 0.8)
    assert.equal(body.voice_settings.guidance_scale, 5)
    assert.equal(body.voice_settings.use_speaker_boost, false)
    assert.equal(body.instructions, '轻轻地说')
    assert.equal(init.headers['xi-api-key'], 'test-secret-breeze-key-1234')
    return new Response(new Uint8Array([0, 1, 2, 3, 4, 5]), { status: 200 })
  })
  const response = await invoke('POST', '/breeze-tts/api/preview', {
    voiceId: 'voice-two', speed: 1.25, volume: 0.8, guidanceScale: 5, speakerBoost: false, instructions: '轻轻地说',
  })
  assert.equal(response.status, 200)
  assert.deepEqual([...response.bytes], [0, 1, 2, 3, 4, 5])
  assert.equal(response.headers['content-type'], 'audio/L16; rate=24000; channels=1')
  assert.equal(response.headers['content-length'], '6')
  assert.equal(calls.length, 1)
  assert.equal(new URL(calls[0].url).searchParams.get('output_format'), 'pcm')
})

test('provider streams PCM chunks and maps HTTP failures to SpeechSynthesisError codes', async () => {
  const saved = await invoke('POST', '/breeze-tts/api/save', { voiceId: 'voice-two' })
  assert.equal(saved.status, 200)
  assert.deepEqual(registrations.provider.info.voices, ['voice-two'])

  const calls = installFetch(async (url) => {
    assert.equal(new URL(url).pathname, '/v1/text-to-speech/voice-two/stream')
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 0, 2, 0]))
        controller.enqueue(new Uint8Array([3, 0]))
        controller.close()
      },
    })
    return new Response(stream, { status: 200 })
  })
  const chunks = []
    for await (const chunk of registrations.provider.synthesize({ text: '请检查 action_required 和 docs/breeze-read-aloud。', voice: 'voice-three' })) chunks.push(chunk)
  assert.deepEqual([...Buffer.concat(chunks)], [1, 0, 2, 0, 3, 0])
  assert.equal(calls.length, 1)
  // A stale/foreign voice supplied by DSH must not override the selected voice.
  assert.equal(new URL(calls[0].url).pathname, '/v1/text-to-speech/voice-two/stream')
  const providerBody = JSON.parse(calls[0].init.body)
  assert.equal(providerBody.text, '请检查 action，required 和 docs 斜杠 breeze read aloud。')
  assert.equal(providerBody.model_id, 'breeze-tts-2')
  assert.equal(providerBody.language_code, 'zh')

  installFetch(async () => Response.json({ detail: 'bad key' }, { status: 401 }))
  let caught
  try {
    for await (const chunk of registrations.provider.synthesize({ text: '你好', voice: 'voice-three' })) {
      void chunk
    }
  } catch (error) {
    caught = error
  }
  assert.ok(caught)
  assert.equal(caught.code, 'api-key-invalid')
  assert.equal(registrations.provider.availability.snapshot().phase, 'failed')
})

test('clearing the key disables synthesis without a network request', async () => {
  const response = await invoke('POST', '/breeze-tts/api/save', { clearKey: true })
  assert.equal(response.status, 200)
  assert.equal(response.json.hasKey, false)
  assert.equal(response.json.availability.phase, 'failed')
  assert.equal(JSON.stringify(response.json).includes('test-secret-breeze-key-1234'), false)

  let caught
  try {
    for await (const chunk of registrations.provider.synthesize({ text: '你好' })) void chunk
  } catch (error) {
    caught = error
  }
  assert.equal(caught?.code, 'sign-in-required')
})

test('check-in schedule uses Beijing time and the UTC claim day', () => {
  const config = { autoCheckIn: true, siteCookie: 'sid=x', checkInTime: '08:01', lastCheckInDate: '' }
  assert.equal(plugin.claimDay(Date.parse('2026-12-16T07:59:59+08:00')), '2026-12-15')
  assert.equal(plugin.claimDay(Date.parse('2026-12-16T08:00:00+08:00')), '2026-12-16')
  assert.equal(plugin.shouldRunScheduledCheckIn(config, Date.parse('2026-12-16T08:00:59+08:00')), false)
  assert.equal(plugin.shouldRunScheduledCheckIn(config, Date.parse('2026-12-16T08:01:00+08:00')), true)
  assert.equal(plugin.shouldRunScheduledCheckIn({ ...config, autoCheckIn: false }, Date.parse('2026-12-16T09:00:00+08:00')), false)
  assert.equal(plugin.shouldRunScheduledCheckIn({ ...config, siteCookie: '' }, Date.parse('2026-12-16T09:00:00+08:00')), false)
  assert.equal(plugin.shouldRunScheduledCheckIn({ ...config, lastCheckInDate: '2026-12-16' }, Date.parse('2026-12-16T09:00:00+08:00')), false)
  const now = Date.parse('2026-12-16T20:00:00+08:00')
  assert.equal(plugin.shouldRunScheduledCheckIn(config, now, now - 14 * 60_000), false)
  assert.equal(plugin.shouldRunScheduledCheckIn(config, now, now - 15 * 60_000), true)
})

test('saving a site cookie, schedule and time never echoes the cookie', async () => {
  let response = await invoke('POST', '/breeze-tts/api/save', { siteCookie: 'sid=bad\nsecond=line' })
  assert.equal(response.status, 400)
  assert.equal(response.json.error.code, 'invalid-cookie')

  response = await invoke('POST', '/breeze-tts/api/save', { checkInTime: '8:01' })
  assert.equal(response.status, 400)
  assert.equal(response.json.error.code, 'invalid-check-in-time')

  const cookie = 'session=very-private-cookie-value; theme=dark'
  response = await invoke('POST', '/breeze-tts/api/save', {
    siteCookie: 'Cookie: ' + cookie,
    autoCheckIn: false,
    checkInTime: '09:30',
  })
  assert.equal(response.status, 200)
  assert.equal(JSON.stringify(response.json).includes('very-private-cookie-value'), false)
  assert.equal(response.json.checkIn.hasCookie, true)
  assert.equal(response.json.checkIn.autoCheckIn, false)
  assert.equal(response.json.checkIn.checkInTime, '09:30')
  assert.equal(response.json.checkIn.lastCheckInDate, '')

  const stored = JSON.parse(readFileSync(join(home, 'breeze-tts', 'settings.json'), 'utf8'))
  assert.equal(stored.siteCookie, cookie)
  assert.equal(stored.autoCheckIn, false)
  assert.equal(stored.checkInTime, '09:30')
})

test('credit summary uses the site cookie and exposes only parsed balance', async () => {
  const cookie = 'session=summary-test-cookie; theme=dark'
  let saved = await invoke('POST', '/breeze-tts/api/save', { siteCookie: cookie, autoCheckIn: false })
  assert.equal(saved.status, 200)
  const calls = installFetch(async (url, init) => {
    const parsed = new URL(url)
    assert.equal(parsed.origin + parsed.pathname, 'https://breezeblue.ai/api/credits/summary')
    assert.equal(init.method, undefined)
    assert.equal(init.headers.cookie, cookie)
    assert.equal(init.headers.origin, 'https://breezeblue.ai')
    assert.equal(init.headers.referer, 'https://breezeblue.ai/zh')
    return Response.json({
      balance: 321,
      granted_total: 500,
      consumed_total: 179,
      daily_claim_claimed_today: false,
      daily_claim_available: true,
      daily_claim_amount: 25,
      daily_claim_standard_amount: 20,
      daily_claim_next_reset_at: '2026-12-17T00:00:00Z',
    })
  })
  const response = await invoke('GET', '/breeze-tts/api/checkin')
  assert.equal(response.status, 200)
  assert.equal(calls.length, 1)
  assert.equal(response.json.checkIn.credits.balance, 321)
  assert.equal(response.json.checkIn.credits.claimAvailable, true)
  assert.equal(response.json.checkIn.credits.claimAmount, 25)
  assert.equal(response.json.checkIn.credits.standardAmount, 20)
  assert.equal(JSON.stringify(response.json).includes('summary-test-cookie'), false)
})

test('manual check-in claims once, persists the UTC date and refreshes the balance', async () => {
  const cookie = 'session=claim-test-cookie; theme=dark'
  let saved = await invoke('POST', '/breeze-tts/api/save', { siteCookie: cookie, autoCheckIn: false })
  assert.equal(saved.status, 200)
  let summaryReads = 0
  const calls = installFetch(async (url, init) => {
    const parsed = new URL(url)
    assert.equal(init.headers.cookie, cookie)
    if (parsed.pathname === '/api/credits/summary') {
      summaryReads++
      return Response.json({
        balance: summaryReads === 1 ? 100 : 125,
        daily_claim_claimed_today: summaryReads > 1,
        daily_claim_available: summaryReads === 1,
        daily_claim_amount: 25,
      })
    }
    assert.equal(parsed.pathname, '/api/credits/daily-claim')
    assert.equal(init.method, 'POST')
    assert.equal(init.headers['content-type'], 'application/json')
    assert.equal(init.headers.cookie, cookie)
    assert.equal(init.body, '{}')
    return Response.json({ ok: true, claimed: 25 })
  })
  const response = await invoke('POST', '/breeze-tts/api/checkin', {})
  assert.equal(response.status, 200)
  assert.equal(response.json.ok, true)
  assert.equal(response.json.note, '签到成功。')
  assert.equal(response.json.checkIn.credits.balance, 125)
  assert.equal(response.json.checkIn.credits.claimedToday, true)
  assert.equal(response.json.checkIn.lastCheckInDate, plugin.claimDay(Date.now()))
  assert.equal(response.json.checkIn.last.ok, true)
  assert.equal(calls.filter(call => call.url.endsWith('/daily-claim')).length, 1)
  assert.equal(summaryReads, 2)
  assert.equal(JSON.stringify(response.json).includes('claim-test-cookie'), false)
  const stored = JSON.parse(readFileSync(join(home, 'breeze-tts', 'settings.json'), 'utf8'))
  assert.equal(stored.lastCheckInDate, plugin.claimDay(Date.now()))
})

test('manual check-in trusts an already-claimed summary without posting again', async () => {
  const cookie = 'session=already-claimed-cookie; theme=dark'
  await invoke('POST', '/breeze-tts/api/save', { siteCookie: cookie, autoCheckIn: false })
  const calls = installFetch(async (url) => {
    assert.equal(new URL(url).pathname, '/api/credits/summary')
    return Response.json({ balance: 88, daily_claim_claimed_today: true, daily_claim_available: false, daily_claim_amount: 10 })
  })
  const response = await invoke('POST', '/breeze-tts/api/checkin', {})
  assert.equal(response.status, 200)
  assert.equal(response.json.note, '今天已经签到过了。')
  assert.equal(response.json.checkIn.credits.balance, 88)
  assert.equal(response.json.checkIn.credits.claimedToday, true)
  assert.equal(response.json.checkIn.lastCheckInDate, plugin.claimDay(Date.now()))
  assert.equal(calls.length, 1)
})

test('failed claim reports the reason, keeps credits safe and accepts already-claimed text', async () => {
  const cookie = 'session=claim-failure-cookie; theme=dark'
  await invoke('POST', '/breeze-tts/api/save', { siteCookie: cookie, autoCheckIn: false })
  let claimCalls = 0
  installFetch(async (url) => {
    if (new URL(url).pathname === '/api/credits/summary') {
      return Response.json({ balance: 42, daily_claim_claimed_today: false, daily_claim_available: true })
    }
    claimCalls++
    return Response.json({ message: 'already claimed today' }, { status: 409 })
  })
  let response = await invoke('POST', '/breeze-tts/api/checkin', {})
  assert.equal(response.status, 200)
  assert.equal(response.json.note, '今天已经签到过了。')
  assert.equal(response.json.checkIn.last.ok, true)
  assert.equal(claimCalls, 1)

  // A fresh cookie clears the cached summary and lets us exercise a rejected claim.
  await invoke('POST', '/breeze-tts/api/save', { siteCookie: cookie + '; attempt=2', autoCheckIn: false })
  let secondClaimCalls = 0
  installFetch(async (url) => {
    if (new URL(url).pathname === '/api/credits/summary') {
      return Response.json({ balance: 42, daily_claim_claimed_today: false, daily_claim_available: true })
    }
    secondClaimCalls++
    return Response.json({ message: '今日领取次数已达上限' }, { status: 429 })
  })
  response = await invoke('POST', '/breeze-tts/api/checkin', {})
  assert.equal(response.status, 400)
  assert.equal(response.json.ok, false)
  assert.equal(response.json.error.code, 'check-in-failed')
  assert.equal(response.json.error.message, '今日领取次数已达上限')
  assert.equal(response.json.checkIn.last.ok, false)
  assert.equal(response.json.checkIn.credits.claimedToday, false)
  assert.equal(secondClaimCalls, 1)
  const stored = JSON.parse(readFileSync(join(home, 'breeze-tts', 'settings.json'), 'utf8'))
  assert.equal(stored.lastCheckInDate, '')
})

test('an expired site cookie is reported without attempting a claim', async () => {
  const cookie = 'session=expired-cookie; theme=dark'
  await invoke('POST', '/breeze-tts/api/save', { siteCookie: cookie, autoCheckIn: false })
  const calls = installFetch(async (url) => {
    assert.equal(new URL(url).pathname, '/api/credits/summary')
    return Response.json({ message: 'Unauthorized' }, { status: 401 })
  })
  let response = await invoke('GET', '/breeze-tts/api/checkin')
  assert.equal(response.status, 200)
  assert.equal(response.json.checkIn.credits, null)
  assert.match(response.json.checkIn.creditsNote, /Cookie 已失效/)

  response = await invoke('POST', '/breeze-tts/api/checkin', {})
  assert.equal(response.status, 400)
  assert.equal(response.json.error.code, 'check-in-failed')
  assert.match(response.json.error.message, /Cookie 已失效/)
  assert.equal(calls.some(call => call.url.endsWith('/daily-claim')), false)
  assert.equal(calls.length, 2) // forced summary read, then initial POST summary read

  response = await invoke('POST', '/breeze-tts/api/save', { clearCookie: true })
  assert.equal(response.status, 200)
  assert.equal(response.json.checkIn.hasCookie, false)
  assert.equal(JSON.stringify(response.json).includes('expired-cookie'), false)
})

test('browser cookie filtering keeps only live Breeze cookies and follows path precedence', () => {
  const now = Date.parse('2026-12-16T12:00:00Z')
  const header = buildCookieHeader([
    { name: 'root', value: 'r', domain: '.breezeblue.ai', path: '/', secure: true, expires: now / 1000 + 60 },
    { name: 'api', value: 'a', domain: 'breezeblue.ai', path: '/api', secure: true, expires: -1 },
    { name: 'summary', value: 's', domain: '.breezeblue.ai', path: '/api/credits', secure: true, expires: 0 },
    { name: 'evil', value: 'x', domain: '.evil.example', path: '/', secure: true },
    { name: 'expired', value: 'x', domain: '.breezeblue.ai', path: '/', secure: true, expires: now / 1000 - 1 },
    { name: 'insecure', value: 'x', domain: '.breezeblue.ai', path: '/', secure: false },
    { name: 'bad value', value: 'x', domain: '.breezeblue.ai', path: '/', secure: true },
    { name: 'badname', value: 'x;injected=1', domain: '.breezeblue.ai', path: '/', secure: true },
  ], { now })
  assert.equal(header, 'summary=s; api=a; root=r')
  assert.equal(buildCookieHeader(null), '')
  assert.equal(buildCookieHeader([{ name: 'other', value: 'x', domain: 'api.breezeblue.ai', path: '/api/credits', secure: true }]), '')
})

test('browser executable detection respects an override and Windows install locations', () => {
  assert.equal(findBrowserExecutable({ DSH_BREEZE_BROWSER: 'D:\\Browsers\\custom.exe' }, 'win32', value => value === 'D:\\Browsers\\custom.exe'), 'D:\\Browsers\\custom.exe')
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  assert.equal(findBrowserExecutable({ ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)' }, 'win32', value => value === edge), edge)
  assert.equal(findBrowserExecutable({}, 'linux', () => false), '')
})

test('browser login routes expose status, reject unknown actions, and accept a validated cookie', async () => {
  await invoke('POST', '/breeze-tts/api/save', { siteCookie: 'sid=old-cookie', autoCheckIn: false })
  let response = await invoke('GET', '/breeze-tts/api/site-login')
  assert.equal(response.status, 200)
  assert.equal(response.json.ok, true)
  assert.equal(response.json.siteLogin.active, false)
  assert.equal(response.json.state.checkIn.hasCookie, true)
  assert.equal(JSON.stringify(response.json).includes('old-cookie'), false)

  response = await invoke('POST', '/breeze-tts/api/site-login', { action: 'nope' })
  assert.equal(response.status, 400)
  assert.equal(response.json.error.code, 'invalid-site-login-action')

  const calls = installFetch(async (url, init) => {
    assert.equal(new URL(url).pathname, '/api/credits/summary')
    assert.equal(init.headers.cookie, 'sid=fresh-cookie; prefs=1')
    return Response.json({ balance: 777, daily_claim_claimed_today: true, daily_claim_available: false })
  })
  response = await invoke('POST', '/breeze-tts/api/site-login', { action: 'accept', cookie: 'garbage' })
  assert.equal(response.status, 400)

  await assert.rejects(() => plugin.acceptBrowserCookie('bad\ncookie'))
  assert.equal(calls.length, 0)
  const accepted = await plugin.acceptBrowserCookie('Cookie: sid=fresh-cookie; prefs=1')
  assert.equal(calls.length, 1)
  assert.equal(accepted.checkIn.hasCookie, true)
  assert.equal(accepted.checkIn.credits.balance, 777)
  assert.equal(accepted.checkIn.credits.claimedToday, true)
  assert.equal(accepted.checkIn.lastCheckInDate, '')
  assert.equal(JSON.stringify(accepted).includes('fresh-cookie'), false)
  const stored = JSON.parse(readFileSync(join(home, 'breeze-tts', 'settings.json'), 'utf8'))
  assert.equal(stored.siteCookie, 'sid=fresh-cookie; prefs=1')
})
