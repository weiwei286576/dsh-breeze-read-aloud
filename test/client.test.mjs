import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8')

function setup(initialState) {
  const calls = []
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
      calls.push({ url: String(url), method: init?.method ?? 'GET' })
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
      return [hooks[index], value => { hooks[index] = value }]
    },
    useEffect(setupEffect) { hooks.push({ effect: setupEffect }) },
    useRef(initial) { return { current: initial } },
  }
  const component = loaderDefinition.factory(name => {
    assert.equal(name, 'react')
    return react
  })
  const ctx = {
    effect(setupEffect) { return setupEffect() },
    slots: {
      inject(name, callback) { injectName = name; return callback() },
      register(options, view) { slotOptions = options; slotComponent = view; return () => {} },
    },
  }
  return { component, ctx, calls, buttons, observerCallback: () => observerCallback(), getStyle: () => style, getDocumentElement: () => sandbox.document.documentElement, getSlot: () => ({ injectName, slotOptions, slotComponent }) }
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
