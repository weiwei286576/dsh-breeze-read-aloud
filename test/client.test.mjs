import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8')

function setup(initialState, onRequest) {
  const calls = []
  const disposers = []
  let loaderDefinition
  let observerCallback
  let slotOptions
  let slotComponent
  let injectName
  let style
  const buttons = []
  const sandbox = {
    console,
    Response,
    Promise,
    Uint8Array,
    Int16Array,
    Error,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    RegExp,
    WeakSet,
    Symbol,
    fetch: async (url, init) => {
      calls.push({ url: String(url), method: init?.method ?? 'GET', ...(init?.body === undefined ? {} : { body: init.body }) })
      if (onRequest) {
        const handled = await onRequest(calls[calls.length - 1])
        if (handled !== undefined) return handled
      }
      if (String(url) === '/breeze-tts/api/state') return new Response(JSON.stringify(initialState), { status: 200 })
      return new Response(JSON.stringify({ ok: false, error: { message: 'unexpected request' } }), { status: 500 })
    },
    document: {
      documentElement: { attributes: {}, setAttribute(name, value) { this.attributes[name] = value }, getAttribute(name) { return this.attributes[name] ?? null } },
      head: { appendChild(node) { if (node.id === 'dsh-breeze-read-aloud-style') style = node } },
      body: {},
      getElementById() { return null },
      querySelectorAll() { return buttons },
      createElement(tag) { return { tagName: tag } },
    },
    window: {
      __ModuleLoader__: { load(definition) { loaderDefinition = definition } },
      setTimeout: (callback, delay) => setTimeout(callback, delay),
      clearTimeout: id => clearTimeout(id),
    },
    MutationObserver: class {
      constructor(callback) { observerCallback = callback }
      observe(target, options) { this.observed = { target, options } }
      disconnect() { this.disconnected = true }
    },
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(source, sandbox, { filename: 'dsh-breeze-read-aloud-client.js' })

  assert.ok(loaderDefinition)
  assert.equal(loaderDefinition.id, 'dsh-breeze-read-aloud')
  const hooks = []
  let cursor = 0
  const react = {
    createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
    useState(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial
      return [hooks[index], value => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value }]
    },
    useEffect(setupEffect) { hooks.push({ effect: setupEffect }) },
    useRef(initial) { return { current: initial } },
  }
  const component = loaderDefinition.factory(name => {
    assert.equal(name, 'react')
    return react
  })
  const ctx = {
    effect(setupEffect) {
      const dispose = setupEffect()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    slots: {
      inject(name, callback) { injectName = name; return callback() },
      register(options, view) { slotOptions = options; slotComponent = view; return () => {} },
    },
  }
  return {
    component, ctx, calls, buttons,
    observerCallback: () => observerCallback(),
    getStyle: () => style,
    getDocumentElement: () => sandbox.document.documentElement,
    getSlot: () => ({ injectName, slotOptions, slotComponent }),
    render() { cursor = 0; return slotComponent() },
    cleanup() { for (const dispose of disposers) dispose() },
    runEffects() {
      for (const hook of hooks) {
        if (hook && typeof hook.effect === 'function') hook.effect()
      }
    },
  }
}

test('client bundle registers its lazy factory and valid exports', () => {
  const env = setup({ ok: true, hasKey: false, voices: [], availability: { phase: 'failed' } })
  assert.deepEqual([...env.component.inject], ['slots'])
  assert.equal(env.component.name, 'dsh-breeze-read-aloud')
  assert.equal(typeof env.component.apply, 'function')
})

test('apply installs styles, registers settings by package name, and loads state', async () => {
  const state = { ok: true, hasKey: false, voiceId: '', voices: [], speed: 1, volume: 1, guidanceScale: 1, speakerBoost: false, instructions: '', autoRead: false, manualRead: true, availability: { phase: 'failed', message: 'need key' } }
  const env = setup(state)
  env.component.apply(env.ctx)
  assert.equal(env.getStyle().id, 'dsh-breeze-read-aloud-style')
  assert.match(env.getStyle().textContent, /data-breeze-manual/)
  const slot = env.getSlot()
  assert.equal(slot.injectName, 'plugins.bundle.config')
  assert.equal(slot.slotOptions.name, 'plugins.bundle.config')
  assert.equal(slot.slotOptions.key, 'dsh-breeze-read-aloud')
  assert.equal(typeof slot.slotComponent, 'function')
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.deepEqual(env.calls[0], { url: '/breeze-tts/api/state', method: 'GET' })
  assert.equal(env.getStyle().textContent.includes('button[data-read-aloud]'), true)
  // Native select popups need explicit option colors; DSH marks dark mode on body.
  assert.match(env.getStyle().textContent, /body\[data-ds-dark-theme\] \.dsh-btts select option\{[^}]*background-color:#23252b;[^}]*color:#f3f4f6/)
  assert.match(env.getStyle().textContent, /body\[data-ds-dark-theme\] \.dsh-btts select\{[^}]*color-scheme:dark/)

  // First render is the loading state and must not throw without browser-only APIs.
  assert.equal(slot.slotComponent().type, 'section')
})

test('manualRead false sets the document visibility switch immediately from loaded state', async () => {
  const env = setup({ ok: true, hasKey: false, voices: [], autoRead: false, manualRead: false, availability: { phase: 'failed' } })
  env.component.apply(env.ctx)
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(env.getDocumentElement().getAttribute('data-breeze-manual'), 'off')
})

test('autoRead ignores existing replies and clicks only newly added idle read buttons', async () => {
  const newButton = () => ({
    disabled: false, clicks: 0, attrs: { 'data-read-aloud': 'idle' },
    getAttribute(name) { return this.attrs[name] ?? null },
    click() { this.clicks++; this.attrs['data-read-aloud'] = 'loading' },
  })
  const oldButton = newButton()
  const env = setup({ ok: true, hasKey: true, voices: [{ voice_id: 'v', name: 'V' }], voiceId: 'v', autoRead: true, manualRead: true, speed: 1, volume: 1, guidanceScale: 1, availability: { phase: 'ready' } })
  env.buttons.push(oldButton)
  env.component.apply(env.ctx)
  await new Promise(resolve => setTimeout(resolve, 40))
  assert.equal(oldButton.clicks, 0)
  await new Promise(resolve => setTimeout(resolve, 370))
  assert.equal(oldButton.clicks, 0, 'the already-rendered reply must not be replayed when auto-read loads enabled')

  const firstNew = newButton()
  env.buttons.push(firstNew)
  env.observerCallback()
  await new Promise(resolve => setTimeout(resolve, 380))
  assert.equal(firstNew.clicks, 1)
  assert.equal(oldButton.clicks, 0)

  const secondNew = newButton()
  env.buttons.push(secondNew)
  env.observerCallback()
  await new Promise(resolve => setTimeout(resolve, 380))
  assert.equal(secondNew.clicks, 1)
  assert.equal(firstNew.clicks, 1)
})

test('settings render check-in balance, cookie, automatic schedule and action controls', async () => {
  const state = {
    ok: true, hasKey: true, voices: [{ voice_id: 'v', name: 'V' }], voiceId: 'v',
    speed: 1, volume: 1, guidanceScale: 1, manualRead: true, autoRead: false,
    availability: { phase: 'ready' },
    checkIn: {
      autoCheckIn: true, checkInTime: '08:01', hasCookie: true, lastCheckInDate: '',
      last: { at: null, ok: null, note: '' },
      credits: { balance: 321, claimedToday: false, claimAvailable: true, claimAmount: 25, standardAmount: 20 },
      creditsNote: '',
    },
  }
  const env = setup(state)
  env.component.apply(env.ctx)
  env.render()
  env.runEffects()
  await new Promise(resolve => setTimeout(resolve, 30))
  const text = node => typeof node === 'string' || typeof node === 'number'
    ? String(node)
    : (node && typeof node === 'object' ? (node.children || []).map(text).join(' ') : '')
  const walk = (node, result = []) => {
    if (!node || typeof node !== 'object') return result
    result.push(node)
    for (const child of node.children || []) walk(child, result)
    return result
  }
  const first = env.render()
  const all = walk(first)
  const rendered = text(first)
  assert.match(rendered, /每日签到领积分/)
  assert.match(rendered, /今日可签到/)
  assert.match(rendered, /321/)
  assert.match(rendered, /今日可领取 25 积分/)
  assert.match(rendered, /Breeze 站点 Cookie（仅签到用）/)
  assert.match(rendered, /每天自动签到/)
  assert.match(rendered, /自动签到时间（北京时间）/)
  const cookieInput = all.find(node => node.type === 'textarea' && /整行 Cookie|已保存站点 Cookie/.test(node.props.placeholder || ''))
  assert.ok(cookieInput)
  assert.equal(cookieInput.props.value, '')
  cookieInput.props.onChange({ target: { value: 'sid=temp' } })
  env.render() // rerender must not throw
  assert.equal(walk(env.render()).find(node => node.type === 'textarea' && /Cookie/.test(node.props.placeholder || '')).props.value, 'sid=temp')

  const checkButton = all.find(node => node.type === 'button' && text(node) === '立即签到')
  const refreshButton = all.find(node => node.type === 'button' && text(node) === '刷新积分')
  const clearButton = all.find(node => node.type === 'button' && text(node) === '清除 Cookie')
  assert.ok(checkButton && refreshButton && clearButton)
  assert.equal(checkButton.props.disabled, false)
  const autoCheckbox = all.find(node => node.type === 'input' && node.props.type === 'checkbox' && node.props.checked === true)
  assert.ok(autoCheckbox, 'daily auto check-in is checked from saved state')
  assert.ok(env.getStyle().textContent.includes('.dsh-btts-checkin-card'))
})

test('browser login starts, cancels and polls until the fresh cookie state is saved', async t => {
  const base = {
    ok: true, hasKey: true, voices: [{ voice_id: 'v', name: 'V' }], voiceId: 'v',
    speed: 1, volume: 1, guidanceScale: 1, manualRead: true, autoRead: false,
    availability: { phase: 'ready' },
    siteLogin: { active: false, phase: 'idle', message: '' },
    checkIn: {
      autoCheckIn: true, checkInTime: '08:01', hasCookie: false, lastCheckInDate: '',
      last: { at: null, ok: null, note: '' }, credits: null, creditsNote: '',
    },
  }
  const waiting = { active: true, phase: 'waiting', message: '登录窗口已打开，请登录 Breeze。' }
  const success = { active: false, phase: 'success', message: '登录成功，已自动读取并保存 Breeze Cookie。' }
  const stateWith = (siteLogin, hasCookie) => ({
    ...base, siteLogin,
    checkIn: {
      ...base.checkIn, hasCookie,
      credits: hasCookie ? { balance: 123, claimedToday: false, claimAvailable: true, claimAmount: 10 } : null,
    },
  })
  const env = setup(base, async call => {
    if (call.url === '/breeze-tts/api/site-login' && call.method === 'POST') {
      const action = JSON.parse(call.body).action
      if (action === 'start') return Response.json({ ok: true, siteLogin: waiting, state: stateWith(waiting, false) })
      if (action === 'cancel') return Response.json({ ok: true, siteLogin: { active: false, phase: 'cancelled', message: '已取消。' }, state: stateWith({ active: false, phase: 'cancelled', message: '已取消。' }, false) })
    }
    if (call.url === '/breeze-tts/api/site-login' && call.method === 'GET') {
      return Response.json({ ok: true, siteLogin: success, state: stateWith(success, true) })
    }
  })
  t.after(() => env.cleanup())
  env.component.apply(env.ctx)
  env.render()
  env.runEffects()
  await new Promise(resolve => setTimeout(resolve, 30))
  const text = node => typeof node === 'string' || typeof node === 'number'
    ? String(node)
    : (node && typeof node === 'object' ? (node.children || []).map(text).join(' ') : '')
  const walk = (node, result = []) => {
    if (!node || typeof node !== 'object') return result
    result.push(node)
    for (const child of node.children || []) walk(child, result)
    return result
  }
  let tree = env.render()
  assert.match(text(tree), /打开独立登录窗口/)
  let startButton = walk(tree).find(node => node.type === 'button' && text(node) === '打开浏览器登录 Breeze')
  assert.ok(startButton)
  assert.equal(startButton.props.disabled, false)

  await startButton.props.onClick()
  tree = env.render()
  assert.match(text(tree), /登录窗口已打开，请登录 Breeze。/)
  assert.ok(walk(tree).find(node => node.type === 'button' && text(node) === '等待浏览器登录…' && node.props.disabled === true))
  let cancelButton = walk(tree).find(node => node.type === 'button' && text(node) === '取消登录')
  assert.ok(cancelButton)
  await cancelButton.props.onClick()
  tree = env.render()
  assert.match(text(tree), /已取消浏览器登录。/)
  assert.ok(walk(tree).find(node => node.type === 'button' && text(node) === '打开浏览器登录 Breeze'))

  startButton = walk(tree).find(node => node.type === 'button' && text(node) === '打开浏览器登录 Breeze')
  await startButton.props.onClick()
  await new Promise(resolve => setTimeout(resolve, 1150))
  tree = env.render()
  assert.match(text(tree), /登录成功，已自动读取并保存 Breeze Cookie。/)
  assert.match(text(tree), /今日可签到/)
  assert.ok(walk(tree).find(node => node.type === 'button' && text(node) === '打开浏览器登录 Breeze'))
  assert.ok(env.calls.some(call => call.url === '/breeze-tts/api/site-login' && call.body === '{"action":"start"}'))
  assert.ok(env.calls.some(call => call.url === '/breeze-tts/api/site-login' && call.body === '{"action":"cancel"}'))
  assert.ok(env.calls.some(call => call.url === '/breeze-tts/api/site-login' && call.method === 'GET'))
})
