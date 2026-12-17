/**
 * Breeze website login helper.
 *
 * Opens a visible, dedicated Edge/Chrome window and talks to its loopback-only
 * Chrome DevTools Protocol endpoint. Once Breeze accepts the browser cookies,
 * the Cookie header is handed back to the host. Nothing is read from the user's
 * normal browser profile, and no page content or credentials leave this file.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { createServer } from 'node:net'

const LOGIN_URL = 'https://breezeblue.ai/'
const SITE_HOST = 'breezeblue.ai'
const SUMMARY_PATH = '/api/credits/summary'
const DEFAULT_TIMEOUT_MS = 10 * 60_000
const DEFAULT_POLL_MS = 1_000

/** Locate an installed Chromium-family browser without changing the user's default browser. */
export function findBrowserExecutable(env = process.env, platform = process.platform, exists = existsSync) {
  const configured = String(env.DSH_BREEZE_BROWSER || '').trim()
  if (configured && exists(configured)) return configured
  const candidates = []
  if (platform === 'win32') {
    const pf = env.ProgramFiles || 'C:\\Program Files'
    const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
    const local = env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
    candidates.push(
      join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    )
  } else if (platform === 'darwin') {
    candidates.push(
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      join(homedir(), 'Applications', 'Microsoft Edge.app', 'Contents', 'MacOS', 'Microsoft Edge'),
      join(homedir(), 'Applications', 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome'),
    )
  } else {
    candidates.push(
      '/usr/bin/microsoft-edge',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
    )
  }
  return candidates.find(path => exists(path)) || ''
}

function domainMatches(cookieDomain, requestHost) {
  const raw = String(cookieDomain || '').toLowerCase()
  const host = String(requestHost || '').toLowerCase()
  if (!raw || !host) return false
  if (raw.startsWith('.')) {
    const base = raw.slice(1)
    return host === base || host.endsWith('.' + base)
  }
  return host === raw
}

function pathMatches(cookiePath, requestPath) {
  const path = String(cookiePath || '/')
  if (!requestPath.startsWith(path)) return false
  return path.endsWith('/') || requestPath === path || requestPath.charAt(path.length) === '/'
}

/**
 * Turn CDP cookie records into the single-line Cookie header a browser would
 * send to Breeze's credit API. Never returns cookie attributes or non-Breeze
 * cookies.
 */
export function buildCookieHeader(cookies, { host = SITE_HOST, path = SUMMARY_PATH, now = Date.now() } = {}) {
  if (!Array.isArray(cookies)) return ''
  return cookies
    .filter(cookie => cookie && typeof cookie.name === 'string' && typeof cookie.value === 'string')
    .filter(cookie => /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(cookie.name))
    .filter(cookie => !/[;\r\n]/.test(cookie.value))
    .filter(cookie => domainMatches(cookie.domain, host))
    .filter(cookie => pathMatches(cookie.path, path))
    .filter(cookie => cookie.secure !== false)
    .filter(cookie => typeof cookie.expires !== 'number' || cookie.expires <= 0 || cookie.expires * 1000 > now)
    .sort((a, b) => String(b.path || '/').length - String(a.path || '/').length)
    .map(cookie => `${cookie.name}=${cookie.value}`)
    .join('; ')
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(error => error ? reject(error) : resolve(port))
    })
  })
}

function wait(ms) {
  return new Promise(resolve => {
    setTimeout(resolve, ms)
  })
}

class CdpClient {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    this.closed = false
    ws.addEventListener('message', event => {
      let message
      try { message = JSON.parse(String(event.data)) } catch { return }
      if (!message || typeof message.id !== 'number') return
      const entry = this.pending.get(message.id)
      if (!entry) return
      this.pending.delete(message.id)
      clearTimeout(entry.timer)
      if (message.error) entry.reject(new Error(message.error.message || 'Chrome DevTools error'))
      else entry.resolve(message.result || {})
    })
    const close = () => {
      this.closed = true
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer)
        entry.reject(new Error('Browser debugging connection closed'))
      }
      this.pending.clear()
    }
    ws.addEventListener('close', close)
    ws.addEventListener('error', close)
  }

  static connect(url) {
    return new Promise((resolve, reject) => {
      if (typeof globalThis.WebSocket !== 'function') {
        reject(new Error('当前 DSH 运行时缺少 WebSocket 支持。'))
        return
      }
      const ws = new WebSocket(url)
      const timer = setTimeout(() => {
        try { ws.close() } catch {}
        reject(new Error('连接浏览器调试端口超时。'))
      }, 5_000)
      timer.unref?.()
      ws.addEventListener('open', () => {
        clearTimeout(timer)
        resolve(new CdpClient(ws))
      }, { once: true })
      ws.addEventListener('error', () => {
        clearTimeout(timer)
        reject(new Error('无法连接浏览器调试端口。'))
      }, { once: true })
    })
  }

  call(method, params = {}) {
    if (this.closed) return Promise.reject(new Error('Browser debugging connection closed'))
    return new Promise((resolve, reject) => {
      const id = this.nextId++
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`浏览器调试请求超时：${method}`))
      }, 5_000)
      timer.unref?.()
      this.pending.set(id, { resolve, reject, timer })
      try {
        this.ws.send(JSON.stringify({ id, method, params }))
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error)
      }
    })
  }

  close() {
    this.closed = true
    try { this.ws.close() } catch {}
  }
}

async function targetsAt(port, fetchImpl) {
  const response = await fetchImpl(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1_500) })
  if (!response.ok) throw new Error(`debug endpoint HTTP ${response.status}`)
  const list = await response.json()
  return Array.isArray(list) ? list : []
}

/**
 * Create one reusable login-session controller. The caller owns persistence in
 * `onCaptured`; this module only obtains and validates a candidate Cookie.
 */
export function createSiteLoginSession({
  profileDir,
  verifyCookie,
  onCaptured,
  loginUrl = process.env.DSH_BREEZE_LOGIN_URL || LOGIN_URL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  pollMs = DEFAULT_POLL_MS,
  executable = findBrowserExecutable(),
  fetchImpl = fetch,
} = {}) {
  if (!profileDir) throw new Error('profileDir is required')
  if (typeof verifyCookie !== 'function' || typeof onCaptured !== 'function') throw new Error('verifyCookie and onCaptured are required')
  let generation = 0
  let child = null
  let socket = null
  let disposed = false
  let current = { active: false, phase: 'idle', message: '', startedAt: null, endedAt: null }

  function snapshot() {
    return { ...current }
  }

  function isActive(token) {
    return current.active && token === generation
  }

  function settle(token, phase, message) {
    if (!isActive(token)) return false
    current = { active: false, phase, message, startedAt: current.startedAt, endedAt: Date.now() }
    void closeBrowser()
    return true
  }

  async function stopProcess() {
    try { socket?.close() } catch {}
    socket = null
    const proc = child
    child = null
    if (!proc || proc.exitCode !== null) return
    if (process.platform === 'win32' && proc.pid) {
      await new Promise(resolve => {
        let done = false
        const finish = () => { if (!done) { done = true; resolve() } }
        try {
          const killer = spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
          killer.once('error', finish)
          killer.once('exit', finish)
        } catch { finish() }
        const timer = setTimeout(finish, 1_500)
        timer.unref?.()
      })
    } else {
      try { proc.kill('SIGTERM') } catch {}
    }
  }

  async function closeBrowser() {
    await stopProcess()
  }

  async function runLoop(token, port) {
    const deadline = Date.now() + timeoutMs
    let lastHeader = ''
    let lastVerifiedAt = 0
    while (isActive(token)) {
      if (Date.now() > deadline) {
        settle(token, 'failed', '登录等待超时，请重新打开浏览器登录。')
        return
      }
      if (child && child.exitCode !== null) {
        settle(token, 'cancelled', '浏览器窗口已关闭，未完成登录。')
        return
      }
      try {
        if (!socket || socket.closed) {
          const targets = await targetsAt(port, fetchImpl)
          const page = targets.find(target => target.type === 'page' && target.webSocketDebuggerUrl)
          if (page) socket = await CdpClient.connect(page.webSocketDebuggerUrl)
        }
        if (socket && !socket.closed) {
          const result = await socket.call('Network.getAllCookies')
          const header = buildCookieHeader(result.cookies)
          if (header && header !== lastHeader && Date.now() - lastVerifiedAt >= 1_500) {
            lastVerifiedAt = Date.now()
            let valid = false
            try { valid = Boolean(await verifyCookie(header)) } catch {}
            if (!isActive(token)) return
            lastHeader = header
            if (valid) {
              try {
                await onCaptured(header)
              } catch (error) {
                settle(token, 'failed', '已读取登录 Cookie，但保存失败：' + (error?.message || String(error)))
                return
              }
              if (!isActive(token)) return
              current = {
                active: false,
                phase: 'success',
                message: '登录成功，已自动读取并保存 Breeze Cookie。',
                startedAt: current.startedAt,
                endedAt: Date.now(),
              }
              await closeBrowser()
              return
            }
          }
        }
      } catch {
        // The window can still be starting, navigating, or closing. Retry until
        // the deadline or until the browser process exits.
        try { socket?.close() } catch {}
        socket = null
      }
      if (isActive(token)) await wait(pollMs)
    }
  }

  async function start() {
    if (disposed) return snapshot()
    if (current.active) return snapshot()
    if (!executable) {
      current = {
        active: false, phase: 'failed', startedAt: null, endedAt: Date.now(),
        message: '未找到 Microsoft Edge 或 Google Chrome。请先安装浏览器，或手动粘贴 Cookie。',
      }
      return snapshot()
    }
    const token = ++generation
    current = { active: true, phase: 'starting', message: '正在打开 Breeze 登录窗口…', startedAt: Date.now(), endedAt: null }
    let port
    try {
      port = await freePort()
      mkdirSync(profileDir, { recursive: true })
    } catch (error) {
      settle(token, 'failed', '无法准备登录浏览器：' + (error?.message || String(error)))
      return snapshot()
    }
    if (!isActive(token)) return snapshot()
    try {
      child = spawn(executable, [
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${profileDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-session-crashed-bubble',
        '--disable-background-mode',
        '--disable-features=msEdgeFirstRunExperience',
        '--window-size=1120,860',
        '--new-window',
        loginUrl,
      ], { stdio: 'ignore', windowsHide: false })
    } catch (error) {
      settle(token, 'failed', '无法打开登录浏览器：' + (error?.message || String(error)))
      return snapshot()
    }
    child.once('error', () => {
      settle(token, 'failed', '无法启动登录浏览器。请检查 Edge 或 Chrome 是否可正常运行。')
    })
    // The loop distinguishes a manual window close from graceful success.
    child.once('exit', () => {
      if (isActive(token)) settle(token, 'cancelled', '浏览器窗口已关闭，未完成登录。')
    })
    current = { ...current, phase: 'waiting', message: '登录窗口已打开。请在浏览器里登录 Breeze，成功后会自动保存 Cookie。' }
    void runLoop(token, port)
    return snapshot()
  }

  async function cancel() {
    if (current.active) {
      generation++
      current = { active: false, phase: 'cancelled', message: '已取消浏览器登录。', startedAt: current.startedAt, endedAt: Date.now() }
      await closeBrowser()
    }
    return snapshot()
  }

  function reset() {
    if (!current.active) current = { active: false, phase: 'idle', message: '', startedAt: null, endedAt: null }
  }

  function dispose() {
    disposed = true
    generation++
    current = { active: false, phase: 'idle', message: '', startedAt: null, endedAt: null }
    void closeBrowser()
  }

  return { start, cancel, reset, dispose, getStatus: snapshot, browserName: executable ? basename(executable) : '' }
}
