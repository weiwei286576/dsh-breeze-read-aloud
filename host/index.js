/**
 * dsh-breeze-read-aloud — Host half.
 *
 * Owns the Breeze credential, voice preferences and HTTP bridge, and registers a
 * SpeechSynthesisProvider with DSH's text-to-speech registry. The Client half
 * never talks to Breeze directly and never receives the saved API key.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const name = 'dsh-breeze-read-aloud'
export const inject = ['textToSpeech', 'webServer']

const PROVIDER_ID = 'breeze-tts'
const ROUTE_PREFIX = '/breeze-tts/api'
const ORIGIN = 'https://api.breeze.blue'
const API_VERSION = 'v1'
const MAX_BODY_BYTES = 64 * 1024
const MAX_VOICE_PAGES = 20
const SAMPLE_RATE = 24_000
const MAX_CHARACTERS = 1_000
const SAMPLE_TEXT = '你好，我是 Breeze。现在听到的是当前选择的音色和朗读参数。你可以先试听，再调整语速、音量和情感表现。'
const DEFAULT_VOICES = [
  { voice_id: 'voc_8rsb3nhb7645', name: 'Breeze Voice 1' },
  { voice_id: 'voc_xeh3w54cqvnp', name: 'Breeze Voice 2' },
  { voice_id: 'voc_kgj4fsfnqmf4', name: 'Breeze Voice 3' },
]
const LOG = '[dsh-breeze-read-aloud]'

// Import the real error class when possible. The official read-aloud consumer
// uses `instanceof SpeechSynthesisError` to retain the stable failure code.
let SpeechSynthesisError = undefined
try {
  const install = process.env.DSH_INSTALL_DIR
  if (install) {
    const sibling = join(dirname(install), 'dsh-text-to-speech', 'lib', 'index.js')
    const mod = await import(pathToFileURL(sibling).href)
    if (typeof mod.SpeechSynthesisError === 'function') SpeechSynthesisError = mod.SpeechSynthesisError
  }
} catch (error) {
  console.warn(LOG, 'could not load the official SpeechSynthesisError class:', error?.message ?? String(error))
}
if (typeof SpeechSynthesisError !== 'function') {
  SpeechSynthesisError = class SpeechSynthesisError extends Error {
    constructor(code, message, options) {
      super(message, options)
      this.name = 'SpeechSynthesisError'
      this.code = code
    }
  }
}

class RequestError extends Error {
  constructor(status, message, code = 'request-error') {
    super(message)
    this.name = 'RequestError'
    this.status = status
    this.code = code
  }
}

class BreezeError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'BreezeError'
    this.status = status
  }
}

function settingsPath() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'breeze-tts', 'settings.json')
}

function clampNumber(value, min, max, fallback) {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return fallback
  const clamped = Math.min(max, Math.max(min, number))
  return Math.round(clamped * 1000) / 1000
}

function sanitizeVoice(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const id = String(raw.voice_id ?? raw.id ?? '').trim().slice(0, 256)
  if (!id) return undefined
  const name = String(raw.name ?? id).trim().slice(0, 160) || id
  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter(tag => typeof tag === 'string').slice(0, 12).map(tag => tag.slice(0, 40))
    : []
  return { voice_id: id, name, tags }
}

function normalizeVoices(raw) {
  const voices = []
  const seen = new Set()
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const voice = sanitizeVoice(item)
      if (!voice || seen.has(voice.voice_id)) continue
      seen.add(voice.voice_id)
      voices.push(voice)
    }
  }
  return voices.length > 0 ? voices : DEFAULT_VOICES.map(voice => ({ ...voice }))
}

function normalizeState(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const voices = normalizeVoices(source.voices)
  let voiceId = typeof source.voiceId === 'string' ? source.voiceId.trim().slice(0, 256) : ''
  if (!voiceId || !voices.some(voice => voice.voice_id === voiceId)) voiceId = voices[0].voice_id
  return {
    apiKey: typeof source.apiKey === 'string' ? source.apiKey.trim() : '',
    voiceId,
    voices,
    speed: clampNumber(source.speed, 0.5, 2, 1),
    volume: clampNumber(source.volume, 0.01, 2, 1),
    guidanceScale: clampNumber(source.guidanceScale, 1, 10, 1),
    speakerBoost: source.speakerBoost === true,
    instructions: typeof source.instructions === 'string' ? source.instructions.slice(0, 4000) : '',
    autoRead: source.autoRead === true,
    manualRead: source.manualRead !== false,
  }
}

function loadState() {
  try {
    return normalizeState(JSON.parse(readFileSync(settingsPath(), 'utf8')))
  } catch (error) {
    if (error?.code !== 'ENOENT') console.warn(LOG, 'could not read settings; using defaults:', error?.message ?? String(error))
    return normalizeState({})
  }
}

let state = loadState()
let authProblem = ''
let availabilityStopped = false
const availabilityListeners = new Set()

function persist(candidate) {
  const file = settingsPath()
  mkdirSync(dirname(file), { recursive: true })
  const serialized = JSON.stringify({
    apiKey: candidate.apiKey,
    voiceId: candidate.voiceId,
    voices: candidate.voices,
    speed: candidate.speed,
    volume: candidate.volume,
    guidanceScale: candidate.guidanceScale,
    speakerBoost: candidate.speakerBoost,
    instructions: candidate.instructions,
    autoRead: candidate.autoRead,
    manualRead: candidate.manualRead,
  }, null, 2) + '\n'
  const temporary = file + '.tmp'
  writeFileSync(temporary, serialized, { encoding: 'utf8', mode: 0o600 })
  try {
    renameSync(temporary, file)
  } catch (error) {
    // Some Windows filesystems refuse rename-over-existing. The direct write
    // still has the same destination and permissions.
    writeFileSync(file, serialized, { encoding: 'utf8', mode: 0o600 })
  }
}

function availability() {
  if (!state.apiKey) return { phase: 'failed', message: '请先在「Breeze 语音朗读」设置中填写 Breeze API Key。' }
  if (authProblem) return { phase: 'failed', message: authProblem }
  if (!state.voiceId) return { phase: 'failed', message: '请先在 Breeze 语音朗读设置中选择一个音色。' }
  return { phase: 'ready' }
}

const availabilitySource = {
  snapshot() {
    return availability()
  },
  subscribe(listener) {
    if (typeof listener !== 'function' || availabilityStopped) return () => {}
    availabilityListeners.add(listener)
    return () => { availabilityListeners.delete(listener) }
  },
}

function notifyAvailability() {
  if (availabilityStopped) return
  for (const listener of [...availabilityListeners]) {
    try {
      listener()
    } catch (error) {
      console.warn(LOG, 'availability listener failed:', error?.message ?? String(error))
    }
  }
}

function publicState() {
  return {
    ok: true,
    hasKey: Boolean(state.apiKey),
    keyHint: state.apiKey.length >= 4 ? state.apiKey.slice(-4) : '',
    voiceId: state.voiceId,
    voices: state.voices,
    speed: state.speed,
    volume: state.volume,
    guidanceScale: state.guidanceScale,
    speakerBoost: state.speakerBoost,
    instructions: state.instructions,
    autoRead: state.autoRead,
    manualRead: state.manualRead,
    availability: availability(),
  }
}

function isLoopbackHost(hostHeader) {
  try {
    const hostname = new URL('http://' + String(hostHeader || '')).hostname.toLowerCase()
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1'
  } catch {
    return false
  }
}

function isSameOrigin(req) {
  const site = String(req.headers?.['sec-fetch-site'] || '').toLowerCase()
  if (site && site !== 'same-origin' && site !== 'none') return false
  const origin = String(req.headers?.origin || '')
  if (origin) {
    try {
      if (new URL(origin).host !== String(req.headers?.host || '')) return false
    } catch {
      return false
    }
  }
  return true
}

async function readJson(req) {
  let size = 0
  const chunks = []
  for await (const raw of req) {
    const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new RequestError(413, '请求体过大。', 'body-too-large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, '请求体不是有效的 JSON。', 'invalid-json')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, '请求体必须是一个 JSON 对象。', 'invalid-json')
  }
  return value
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.end(JSON.stringify(payload))
}

function sendError(res, status, message, code = 'error') {
  sendJson(res, status, { ok: false, error: { code, message } })
}

function upstreamDetail(text) {
  const trimmed = String(text || '').trim()
  if (!trimmed) return ''
  try {
    const body = JSON.parse(trimmed)
    const candidates = [
      typeof body.detail === 'string' ? body.detail : '',
      typeof body.message === 'string' ? body.message : '',
      typeof body.error === 'string' ? body.error : '',
      typeof body.error?.message === 'string' ? body.error.message : '',
    ]
    const joined = candidates.filter(Boolean).join(' — ')
    if (joined) return joined.replace(/\s+/g, ' ').slice(0, 240)
  } catch {}
  return trimmed.replace(/\s+/g, ' ').slice(0, 240)
}

function friendlyStatus(status, detail) {
  let summary
  if (status === 400 || status === 413 || status === 422) summary = 'Breeze 拒绝了请求（文本或参数不符合要求）'
  else if (status === 401 || status === 403) summary = 'Breeze API Key 无效或无权访问，请检查后重试'
  else if (status === 402) summary = 'Breeze 账户余额或额度不足'
  else if (status === 404) summary = 'Breeze 未找到该音色或接口'
  else if (status === 408 || status === 504) summary = 'Breeze 请求超时'
  else if (status === 429) summary = 'Breeze 请求过于频繁，请稍后重试'
  else if (status >= 500) summary = 'Breeze 服务暂时不可用，请稍后重试'
  else summary = `Breeze 请求失败（HTTP ${status}）`
  return detail ? `${summary}：${detail}` : summary
}

async function readUpstreamError(response) {
  let text = ''
  try { text = await response.text() } catch {}
  return friendlyStatus(response.status, upstreamDetail(text))
}

async function openSpeech({ apiKey, voiceId, text, speed, volume, guidanceScale, speakerBoost, instructions }, signal) {
  const voice = String(voiceId || '').trim()
  if (!voice) throw new BreezeError(0, '尚未选择音色。')
  const url = new URL(`/${API_VERSION}/text-to-speech/${encodeURIComponent(voice)}/stream`, ORIGIN)
  url.searchParams.set('output_format', 'pcm')
  const voiceSettings = {
    speed: clampNumber(speed, 0.5, 2, 1),
    volume: clampNumber(volume, 0.01, 2, 1),
    guidance_scale: clampNumber(guidanceScale, 1, 10, 1),
    use_speaker_boost: speakerBoost === true,
  }
  const body = { text: String(text), voice_settings: voiceSettings }
  if (typeof instructions === 'string' && instructions.trim()) body.instructions = instructions.trim().slice(0, 4000)
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'content-type': 'application/json',
        'accept': 'application/octet-stream, audio/pcm, audio/L16',
      },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new BreezeError(0, '无法连接 Breeze API：' + (error?.message || '网络错误'))
  }
  return { response, url: url.pathname }
}

async function fetchVoiceList() {
  if (!state.apiKey) throw new BreezeError(0, '请先填写并保存 Breeze API Key。')
  const voices = []
  const seen = new Set()
  let token = ''
  for (let page = 1; page <= MAX_VOICE_PAGES; page++) {
    const url = new URL(`/${API_VERSION}/voices`, ORIGIN)
    url.searchParams.set('page', String(page))
    url.searchParams.set('page_size', '100')
    if (token) url.searchParams.set('next_page_token', token)
    let response
    try {
      response = await fetch(url, {
        headers: { 'xi-api-key': state.apiKey, 'accept': 'application/json' },
        signal: AbortSignal.timeout(20_000),
      })
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new BreezeError(408, '读取 Breeze 音色列表超时。')
      throw new BreezeError(0, '无法连接 Breeze API：' + (error?.message || '网络错误'))
    }
    if (!response.ok) {
      const message = await readUpstreamError(response)
      throw new BreezeError(response.status, message)
    }
    let body
    try {
      body = await response.json()
    } catch {
      throw new BreezeError(0, 'Breeze 音色列表返回了无法解析的响应。')
    }
    const rows = Array.isArray(body) ? body : Array.isArray(body?.voices) ? body.voices : null
    if (!rows) throw new BreezeError(0, 'Breeze 音色列表缺少 voices 字段。')
    for (const row of rows) {
      const voice = sanitizeVoice(row)
      if (!voice || seen.has(voice.voice_id)) continue
      seen.add(voice.voice_id)
      voices.push(voice)
    }
    const next = !Array.isArray(body) && body?.has_more === true && typeof body?.next_page_token === 'string'
      ? body.next_page_token
      : ''
    if (!next) break
    token = next
    if (page === MAX_VOICE_PAGES) console.warn(LOG, 'voice list reached the page safety cap; only the first pages are shown')
  }
  if (voices.length === 0) throw new BreezeError(0, 'Breeze 返回了空的音色列表。')
  return voices
}

function noteAuthProblem(error) {
  if (error instanceof BreezeError && (error.status === 401 || error.status === 403)) {
    authProblem = error.message
    notifyAvailability()
  }
}

async function refreshVoicesFromRoute() {
  try {
    const voices = await fetchVoiceList()
    const candidate = { ...state, voices }
    if (!candidate.voices.some(voice => voice.voice_id === candidate.voiceId)) candidate.voiceId = candidate.voices[0].voice_id
    persist(candidate)
    state = candidate
    authProblem = ''
    notifyAvailability()
    return voices
  } catch (error) {
    noteAuthProblem(error)
    throw error
  }
}

function saveFromRoute(payload) {
  const candidate = { ...state }
  let keyChanged = false
  if (payload.clearKey === true) {
    candidate.apiKey = ''
    keyChanged = state.apiKey !== ''
  } else if (typeof payload.apiKey === 'string' && payload.apiKey.trim()) {
    const nextKey = payload.apiKey.trim()
    keyChanged = nextKey !== state.apiKey
    candidate.apiKey = nextKey
  }
  if (keyChanged) {
    // Private or account-specific voice lists may differ between keys. Reset to
    // the documented defaults; the Client immediately asks /voices after save.
    candidate.voices = DEFAULT_VOICES.map(voice => ({ ...voice }))
    candidate.voiceId = candidate.voices[0].voice_id
    authProblem = ''
  }
  if (typeof payload.voiceId === 'string') {
    const voiceId = payload.voiceId.trim().slice(0, 256)
    if (voiceId) {
      candidate.voiceId = voiceId
      if (!candidate.voices.some(voice => voice.voice_id === voiceId)) {
        candidate.voices = [...candidate.voices, { voice_id: voiceId, name: '指定音色', tags: [] }]
      }
    }
  }
  for (const key of ['speed', 'volume', 'guidanceScale']) {
    if (payload[key] !== undefined) {
      candidate[key] = key === 'speed'
        ? clampNumber(payload[key], 0.5, 2, candidate[key])
        : key === 'volume'
          ? clampNumber(payload[key], 0.01, 2, candidate[key])
          : clampNumber(payload[key], 1, 10, candidate[key])
    }
  }
  if (typeof payload.speakerBoost === 'boolean') candidate.speakerBoost = payload.speakerBoost
  if (typeof payload.instructions === 'string') candidate.instructions = payload.instructions.slice(0, 4000)
  if (typeof payload.autoRead === 'boolean') candidate.autoRead = payload.autoRead
  if (typeof payload.manualRead === 'boolean') candidate.manualRead = payload.manualRead
  persist(candidate)
  state = candidate
  notifyAvailability()
  return publicState()
}

async function previewAudio(payload) {
  const apiKey = typeof payload.apiKey === 'string' && payload.apiKey.trim()
    ? payload.apiKey.trim()
    : state.apiKey
  if (!apiKey) throw new RequestError(400, '请先填写并保存 Breeze API Key，再试听。', 'missing-key')
  const voiceId = typeof payload.voiceId === 'string' && payload.voiceId.trim() ? payload.voiceId.trim() : state.voiceId
  const options = {
    apiKey,
    voiceId,
    text: SAMPLE_TEXT,
    speed: payload.speed ?? state.speed,
    volume: payload.volume ?? state.volume,
    guidanceScale: payload.guidanceScale ?? state.guidanceScale,
    speakerBoost: payload.speakerBoost ?? state.speakerBoost,
    instructions: payload.instructions ?? state.instructions,
  }
  let opened
  try {
    opened = await openSpeech(options)
  } catch (error) {
    if (error instanceof BreezeError) throw new RequestError(error.status === 400 ? 400 : 502, error.message, 'breeze-network')
    throw error
  }
  const { response, url } = opened
  if (!response.ok) {
    const message = await readUpstreamError(response)
    if ((response.status === 401 || response.status === 403) && apiKey === state.apiKey) authProblem = message
    if (apiKey === state.apiKey) notifyAvailability()
    throw new RequestError(response.status === 400 || response.status === 422 ? 400 : 502, message, 'breeze-upstream')
  }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length === 0) throw new RequestError(502, 'Breeze 返回了空音频。', 'empty-audio')
  console.info(LOG, `preview synthesized ${bytes.length} bytes through ${url}`)
  return bytes
}

function speechCodeForStatus(status) {
  if (status === 400 || status === 413 || status === 422) return 'text-rejected'
  if (status === 401 || status === 403) return 'api-key-invalid'
  if (status === 402) return 'quota-exceeded'
  if (status === 404) return 'service-unavailable'
  if (status === 408 || status === 504) return 'timeout'
  if (status === 429) return 'rate-limited'
  if (status === 503) return 'service-unavailable'
  return 'service-error'
}

function asSpeechError(error) {
  if (error instanceof SpeechSynthesisError) return error
  if (error instanceof BreezeError) {
    const code = error.status ? speechCodeForStatus(error.status) : 'service-error'
    return new SpeechSynthesisError(code, error.message, { cause: error })
  }
  return new SpeechSynthesisError('service-error', error?.message || 'Breeze 语音合成失败', { cause: error })
}

async function* synthesize(input, signal) {
  if (!state.apiKey) {
    throw new SpeechSynthesisError('sign-in-required', '请先填写并保存 Breeze API Key。')
  }
  // The voice chosen in the plugin settings is the single source of truth.
  // DSH may pass a voice from its own cached provider preview; ignoring it
  // keeps "read aloud" in sync with the selected voice and its preview.
  const snapshot = { ...state }
  let opened
  try {
    opened = await openSpeech({ ...snapshot, apiKey: snapshot.apiKey, text: input.text }, signal)
  } catch (error) {
    if (signal?.aborted) throw error
    throw asSpeechError(error)
  }
  const { response, url } = opened
  if (!response.ok) {
    const message = await readUpstreamError(response)
    if (response.status === 401 || response.status === 403) {
      authProblem = message
      notifyAvailability()
    }
    throw new SpeechSynthesisError(speechCodeForStatus(response.status), message)
  }
  if (!response.body) throw new SpeechSynthesisError('service-error', 'Breeze 返回了空响应体。')
  let received = 0
  try {
    for await (const chunk of response.body) {
      if (signal?.aborted) throw signal.reason ?? new Error('Speech synthesis canceled')
      const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk)
      if (bytes.byteLength === 0) continue
      received += bytes.byteLength
      yield bytes
    }
  } catch (error) {
    if (signal?.aborted) throw error
    console.warn(LOG, `${url} audio stream ended early after ${received} bytes:`, error?.message ?? String(error))
    throw new SpeechSynthesisError('service-error', `Breeze 音频流提前中断（已收到 ${received} 字节）。`, { cause: error })
  }
  if (received === 0) throw new SpeechSynthesisError('service-error', 'Breeze 返回了空音频。')
  if (received % 2 !== 0) console.warn(LOG, `Breeze PCM stream had an odd byte length (${received})`)
}

async function route(req, res) {
  const host = String(req.headers?.host || '')
  if (!isLoopbackHost(host)) {
    sendError(res, 403, 'Breeze 语音设置接口只接受本机回环连接。', 'forbidden-host')
    return
  }
  let pathname
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname
  } catch {
    sendError(res, 400, '无效的请求地址。', 'invalid-url')
    return
  }
  const method = String(req.method || 'GET').toUpperCase()
  if (method === 'GET' && pathname === ROUTE_PREFIX + '/state') {
    sendJson(res, 200, publicState())
    return
  }
  if (method === 'POST' && (pathname === ROUTE_PREFIX + '/save' || pathname === ROUTE_PREFIX + '/voices' || pathname === ROUTE_PREFIX + '/preview')) {
    if (!isSameOrigin(req)) {
      sendError(res, 403, '已拒绝跨站写入请求。', 'forbidden-origin')
      return
    }
    if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers?.['content-type'] || ''))) {
      sendError(res, 415, '请使用 application/json 提交。', 'unsupported-media-type')
      return
    }
    let payload
    try {
      payload = await readJson(req)
    } catch (error) {
      if (error instanceof RequestError) sendError(res, error.status, error.message, error.code)
      else throw error
      return
    }
    try {
      if (pathname.endsWith('/save')) {
        const next = saveFromRoute(payload)
        sendJson(res, 200, next)
      } else if (pathname.endsWith('/voices')) {
        const voices = await refreshVoicesFromRoute()
        sendJson(res, 200, { ok: true, voices, state: publicState() })
      } else {
        const bytes = await previewAudio(payload)
        if (!res.writableEnded) {
          res.statusCode = 200
          res.setHeader('content-type', 'audio/L16; rate=24000; channels=1')
          res.setHeader('content-length', String(bytes.length))
          res.setHeader('cache-control', 'no-store')
          res.setHeader('x-content-type-options', 'nosniff')
          res.end(bytes)
        }
      }
    } catch (error) {
      if (error instanceof RequestError) sendError(res, error.status, error.message, error.code)
      else if (error instanceof BreezeError) sendError(res, error.status === 408 ? 504 : 502, error.message, 'breeze-error')
      else throw error
    }
    return
  }
  sendError(res, method === 'GET' ? 404 : 405, '没有这个 Breeze 语音接口。', 'not-found')
}

export function apply(ctx) {
  availabilityStopped = false

  ctx.effect(() => () => {
    availabilityStopped = true
    availabilityListeners.clear()
  }, 'breeze-tts: availability lifetime')

  ctx.effect(() => ctx.textToSpeech.register({
    info: {
      id: PROVIDER_ID,
      name: 'Breeze',
      location: 'cloud',
      audio: { encoding: 'pcm-s16le', sampleRate: SAMPLE_RATE },
      maxCharacters: MAX_CHARACTERS,
      // Make DSH see a one-item voice list. The registry picks its own saved
      // voice only when it is in this list, otherwise it falls back to the
      // first entry. Exposing the whole catalog lets DSH keep a different
      // voice from the one selected and previewed in this plugin.
      get voices() { return [state.voiceId] },
    },
    availability: availabilitySource,
    synthesize,
  }), 'breeze-tts: synthesis provider')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    handler: async (req, res) => {
      try {
        await route(req, res)
      } catch (error) {
        console.warn(LOG, 'HTTP handler failed:', error?.message ?? String(error))
        if (!res.writableEnded) sendError(res, 500, 'Breeze 语音插件内部错误，请查看 DSH 日志。', 'internal-error')
      }
    },
  }), 'breeze-tts: HTTP API')

  console.info(LOG, state.apiKey ? 'provider registered (API key configured)' : 'provider registered (waiting for API key)')
}
