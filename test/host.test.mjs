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
  for await (const chunk of registrations.provider.synthesize({ text: '你好', voice: 'voice-three' })) chunks.push(chunk)
  assert.deepEqual([...Buffer.concat(chunks)], [1, 0, 2, 0, 3, 0])
  assert.equal(calls.length, 1)
  // A stale/foreign voice supplied by DSH must not override the selected voice.
  assert.equal(new URL(calls[0].url).pathname, '/v1/text-to-speech/voice-two/stream')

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
