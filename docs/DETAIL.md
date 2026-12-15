# dsh-breeze-read-aloud 技术与验收细节

## 1. 目标与边界

本插件让 DSH 的助手回复通过 Breeze API 朗读，同时保留 DSH 自己提供的朗读按钮、分段、音频队列与停止/暂停控制。

- **手动**：复用 DSH 官方 `ui-read-aloud` 在助手回复下渲染的按钮；本插件只控制显示/隐藏。
- **自动**：监听页面变化，在出现新的官方可朗读按钮时以程序点击；不自行抓取消息文本，不绕过 DSH 的 read-aloud 控制器。
- **配置**：有自己的配置面板，键为 `plugins.bundle.config` / `dsh-breeze-read-aloud`。
- **非目标**：替换 DSH 的朗读 UI；提供音频下载；转录音频；跨设备同步 Key。

## 2. 文件布局

| 路径 | 作用 |
| --- | --- |
| `package.json` | DSH 本地插件清单：主入口 `host/index.js`，Client bundle，bundle patch |
| `cordis.patch.yml` | 注册 TTS 提供方及官方朗读依赖，并将 `text-to-speech.defaultProvider` 指向 `breeze-tts` |
| `host/index.js` | Host 半：状态/密钥、Breeze HTTP、provider、Web 路由 |
| `client/client.js` | DSH Web 客户端半：配置 React UI、样式、官方按钮显隐、自动朗读观察器 |
| `locale/zh.json`, `locale/en.json` | 插件标题、摘要和详细文档入口 |
| `icon.svg` | 原创语音朗读图标，经受 `./icon` 导出 |
| `test/host.test.mjs` | Host 离线单元/路由测试（8 条） |
| `test/client.test.mjs` | 真实客户端 bundle + mock DOM 的测试（4 条） |
| `README.md` | 用户安装、配置、开关语义、安全与限制 |
| `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md` | 开源发布、贡献与安全说明 |

不需要构建工具或第三方依赖。`package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`；`dsh.client` 指向 Web 平台原生 bundle（`window.__ModuleLoader__.load` 格式）。

## 3. Host 端

### 3.1 Provider 注册

`apply(ctx)` 使用：

- `ctx.textToSpeech.register(provider)`，id 为 `breeze-tts`，显示名 `Breeze`，`location: "cloud"`；
- `info.audio` 为 `{ encoding: "pcm-s16le", sampleRate: 24000 }`，`maxCharacters: 1000`，`voices` 只返回当前插件所选音色（`[state.voiceId]` 的 getter）。DSH registry 只在保存的 voice 属于 provider 的 voices 列表时使用它，否则取第一项；暴露完整音色目录会让 DSH 缓存的独立音色选择覆盖插件选择；
- `availability.subscribe(listener)` 在 Key、音色或鉴权问题改变时通知 DSH，使朗读入口的状态实时更新；
- `ctx.webServer.register({ kind: "prefix", path: "/breeze-tts/api", handler })` 提供浏览器设置桥。

`availability` 规则：

| 条件 | 返回 |
| --- | --- |
| 没有 Key | `{ phase: "failed", message: "请先填写 Breeze API Key" }` |
| 最近一次 401/403 且未更换 Key / 未成功刷新 | `{ phase: "failed", message: <Breeze 的错误详情> }` |
| 没有有效音色 | `{ phase: "failed", message: "请先选择音色" }` |
| 以上皆否 | `{ phase: "ready" }` |

DSH `readAloud` 会把 `failed` 呈现为 unavailable；配置好 Key 和音色后，官方朗读按钮才可用。

### 3.2 合成的流式路径

`synthesize(input, signal)`：

1. 要求已有 Key，只以当前插件内存设置快照（含已保存的 `state.voiceId`）构造请求。即使 DSH 传入旧的或其它 `input.voice`，也忽略它，确保实际朗读与插件所选音色和试听一致；
2. `POST https://api.breeze.blue/v1/text-to-speech/{voice_id}/stream?output_format=pcm`；
3. 请求头带 `xi-api-key: <key>`、`content-type: application/json`，JSON 包含 `text`、`voice_settings` 及可选 `instructions`；
4. 将上游响应体按收到的 chunk 原样 `yield` 给 DSH，由官方读取器播放；取消时把 `AbortSignal` 传给 `fetch` 并停止读取；
5. 空响应或流中途异常会抛出带稳定错误码的 `SpeechSynthesisError`。

HTTP 到 DSH 错误码：

| Breeze HTTP | `SpeechSynthesisError.code` |
| --- | --- |
| 400 / 413 / 422 | `text-rejected` |
| 401 / 403 | `api-key-invalid` |
| 402 | `quota-exceeded` |
| 404 / 503 / 无注册 provider | `service-unavailable` |
| 408 / 504 | `timeout` |
| 429 | `rate-limited` |
| 其他 | `service-error` |

Host 会尝试 `import` DSH 安装目录中的官方 `SpeechSynthesisError`（`DSH_INSTALL_DIR` 的兄弟包 `dsh-text-to-speech`）；加载失败时使用兼容形状的本地错误类，确保错误码仍可被上层读取。

### 3.3 音色读取

`GET https://api.breeze.blue/v1/voices?page=N&page_size=100[&next_page_token=…]`，带 `xi-api-key`。最多翻 20 页，按 `voice_id` 去重，只保留 `voice_id`、`name`、`tags`（最多 12 个），丢弃其余可能很长的字段。若账号音色列表为空或接口失败，不覆盖已保存列表。

初始 `DEFAULT_VOICES` 是三个文档示例候选；**只有 Key 验证成功并拉取到实际列表后，才保证是账号可用音色**。改变 Key 会把旧列表重置为默认候选并清鉴权错误，随后客户端自动执行刷新。

### 3.4 设置存储

默认路径：`%USERPROFILE%\.dsh\breeze-tts\settings.json`；优先 `DSH_HOME`。

JSON 字段：

| 字段 | 类型/默认 | 说明 |
| --- | --- | --- |
| `apiKey` | string / `""` | 仅 Host 读写的明文凭据 |
| `voiceId` | string / 第一候选 | 当前插件选择的音色 id；也是 provider 向 DSH 声明的唯一可选 voice |
| `voices` | `{voice_id,name,tags}[]` | 最近一次成功读取的目录；默认 3 条 |
| `speed` | 0.5–2.0 / 1 | 范围夹取，三位小数 |
| `volume` | 0.01–2.0 / 1 | 上限是 Breeze 输出增益，不是系统音量 |
| `guidanceScale` | 1–10 / 1 | `guidance_scale`，越贴近 instructions |
| `speakerBoost` | boolean / false | `use_speaker_boost` |
| `instructions` | string ≤4000 / `""` | 可选；空白串不发送 |
| `autoRead` | boolean / false | 自动点击新回复的开关 |
| `manualRead` | boolean / true | 官方按钮是否显示 |

写入时先写 `settings.json.tmp` 再 rename；若 Windows 上覆盖 rename 抛错则退回直接写入目标文件。设置或 Key 的任何变更都会触发 availability 通知。

### 3.5 浏览器设置桥

| 方法与路径 | 请求 | 返回 |
| --- | --- | --- |
| `GET /breeze-tts/api/state` | 无 | 不含明文 Key 的完整可编辑状态，含 `hasKey`、`keyHint`、`availability` |
| `POST /breeze-tts/api/save` | JSON 任意设置子集；`apiKey: ""` 或省略保留现有 Key；`clearKey: true` 清空 | 新 state |
| `POST /breeze-tts/api/voices` | `{}` | `{ ok: true, voices, state }`；需要已保存 Key |
| `POST /breeze-tts/api/preview` | `{ apiKey?, voiceId?, speed?, volume?, guidanceScale?, speakerBoost?, instructions? }` | `200` 原始 PCM (`audio/L16; rate=24000; channels=1`)；可用表单里尚未保存的参数及临时 Key |

保护：

- 所有 `/breeze-tts/api/*` 请求必须来自 loopback Host（`localhost`、`127.0.0.1`、`::1`）；
- POST 必须 `Content-Type: application/json`，并验证 `Origin` 与 Host 同源且 `Sec-Fetch-Site` 允许；
- 请求体上限 64 KiB；解析失败/非对象返回明确 4xx；
- 返回 JSON 的 `apiKey` 永远不出现在 state；`keyHint` 只暴露末 4 位（Key 短于 4 位时为空）；
- 预览仅在 Breeze 成功时返回音频字节；失败返回错误 JSON，不缓存。

处于 DSH 自身 Web 鉴权之后的部分由宿主负责；命令行不带登录态的探测可能得到外层的 401，而不是该路由的返回。

### 3.6 内容安全

插件不记录 Key 或朗读文本。Host 仅记录 provider 已注册、音色刷新的错误或合成字节数等不含正文的信息。试听固定文本 `SAMPLE_TEXT` 不来自用户当前对话；实际朗读文本由 DSH `readAloud` 传给 provider，主机端填入上游 body，浏览器不直接把它发往第三方。

## 4. Client 端

### 4.1 注册方式

`client/client.js` 是一个 DSH 原生客户端 bundle：`window.__ModuleLoader__.load({ id: "dsh-breeze-read-aloud", factory })` 最后返回 `{ apply, inject: ["slots"], name: "dsh-breeze-read-aloud" }`。`apply(ctx)`：

1. `setupReader(ctx)` 通过 `ctx.effect` 安装样式、订阅状态、监听 DOM；卸载时断开 observer 并清除定时器。
2. `registerSettings(ctx)` 通过 `ctx.slots.inject("plugins.bundle.config", …)` 与 `ctx.slots.register({ name, key: "dsh-breeze-read-aloud", inject: () => ({}) }, BreezeSettings)` 挂入插件配置区。

配置表单只调用 `/breeze-tts/api/*`。加载失败会在设置页显示错误；不需要重启或刷新即可保存。

### 4.2 配置表单要点

- API Key 为 password 输入；已保存时 placeholder 只显示末 4 位，提交后清空 password 字段；改 Key 时自动触发音色重新拉取。
- 保存与读取音色：`/save` 返回 state 后，如果 `hasKey` 立即 `/voices`；失败时保留已保存设置并提示。
- 刷新失败会尝试 `/state` 恢复真实持久状态，避免界面和磁盘不一致。
- 滑块改变的是本地 React 状态；点“保存设置”前不落盘。试听请求当前表单值；更换 Key 尚未保存时预览用临时 `apiKey`；清 Key 使用原生 `window.confirm`。
- Web Audio 用 `AudioContext` 解码 `Int16Array`（24k、mono）为 `AudioBuffer`；试听中关闭设置页会停止并释放播放源。
- 试听按钮在“无已保存 Key 且当前未输入 Key”时禁用；保存按钮受 busy 状态互斥。
- 音色使用原生 `<select>`。Windows 的 Chromium 不按页面暗色自动给下拉弹层上色，所以必须同时设置 `color-scheme:dark` 与 `option` 的显式背景/文字色；DSH 手动暗色以 `body[data-ds-dark-theme]` 标记，而不是仅看系统 `prefers-color-scheme`。暗色规则为 `#23252b` 底、`#f3f4f6` 字；浅色 option 为白底深字。

### 4.3 手动朗读按钮

`syncManualVisibility()` 把 `<html data-breeze-manual="on|off">` 设为与 `manualRead` 对应。CSS 规则：

```css
html[data-breeze-manual="off"] button[data-read-aloud]{display:none !important}
```

该规则只隐藏 DSH 官方回复操作栏的朗读控件，不删除按钮，因此自动朗读仍可通过 DOM 触发它。

### 4.4 自动朗读状态机

- 客户端启动时 GET `/state`；`publish(next)` 更新内存快照和手动可见性。
- 全局 `WeakSet readSeen` 记录已经见过的按钮对象，避免重播。
- 当从 `autoRead=false` 变成 `true`（包括首次载入时为 true）时，先调用 `rememberExistingReadButtons()` 把屏幕上已经存在按钮加入已见，因此**启用不会重播历史**。
- 若自动为 true，`scheduleScan()` 在 320 ms 去抖后执行 `scanForNewReplies()`；同时 body 的 `MutationObserver` + 初始载入也会安排扫描。
- 扫描只考虑 `button[data-read-aloud="idle"]`、未 disabled 且未 `aria-disabled` 的未见表；phase 为 loading/playing/error 的按钮会直接标为已见，防止其恢复到 idle 时被误触发。
- 一次出现多个新候选（如切换会话一次挂载多个旧回复）时只点最末一个，避免全量连播；如果它们都是从未见过的历史节点，仍可能读该会话最新的一条。这是仅凭 DOM 语义做客户端自动朗读的已知限制。
- 成功触发只记录一条 `console.info("[dsh-breeze-read-aloud] auto-read clicked a new assistant reply")`，不记正文。
- 自动关闭后停止扫描；若正在播放，DSH 播放器不会被强行停止，需在朗读控制条停止。

## 5. 开发机验证记录

以下是 2026-12-15 在 Windows DSH desktop 上开发时的验证范围，供复现和判断兼容性参考：

1. DSH 插件页已安装列表中 `dsh-breeze-read-aloud` 条目存在，进入“查看”后显示自定义配置页，含 API Key、音色、三个滑块、增强人声、instructions、两个开关、试听 / 保存按钮；
2. 插件详情中 4 个组件均为“运行中”：`text-to-speech`、`breeze-tts`、`read-aloud`、`ui-read-aloud`；
3. 初始状态显示“未配置”；填入有效 Breeze Key 后状态变为“已就绪”，成功读取账号音色目录，界面不回显明文 Key（只显示末 4 位提示）；
4. 离线测试 Host 8 条、Client 4 条全部通过；其中包括保存音色后向 DSH 只暴露该音色，以及合成时忽略 DSH 传入旧音色的回归用例；
5. 暗色模式下展开音色下拉，确认弹层为深色底、浅色文字；脱敏截图见 `docs/settings-dark-dropdown.png`；
6. **未作为自动验收覆盖**：实际音频的主观听感、账号额度 / 计费、上游真实故障码与长回复自动朗读演示。音色目录读取成功不等同于对真实合成质量或计费的完整验收，建议配置自己的 Key 后手动试听。

建议首次真实配置时依次验证：

- 保存真实 Key 后点“保存并读取音色”，下拉列表应出现实际账号音色；
- 点“试听当前设置”，应能听到 24k PCM；再保存并点助手回复下方的官方朗读按钮；
- 单独关“显示手动朗读按钮”后，旧按钮消失；关自动不产生新请求；重新开自动并保存后，下一条新回复会自动触发；
- 观察 DSH 及插件日志里不应出现 API Key 或正文。

## 6. 已知边界与开发提示

- DSH 的 TTS/read-aloud 标记为实验性。插件按当前安装版的 `text-to-speech`、`read-aloud`、`ui-read-aloud` 公共接口写，不依赖内部数据库；但官网升级若改签名或按钮属性，需要同步适配。
- 客户端配置表单自定义程度较高，依赖 DSH 客户端提供 `ctx.slots`、`ctx.effect` 与共享 React。若 API 变更，`test/client.test.mjs` 的 mock 调用结构可作为兼容性检查起点。
- Host 测试以 mock `fetch` 和临时 `DSH_HOME` 运行，不访问外网；Client 测试也不启动浏览器。
- Windows 暂停 `rename` 覆盖等文件系统差异已有回退；不要在插件运行中手动编辑 settings.json，否则宿主内存状态可能覆盖你的改动。
- 上游 Breeze 新接口字段变化时，音色解析兼容裸数组或 `{ voices: [...] }`；合成只接受音频字节流，若上游改为 JSON 临时链接格式则需修改 provider。
- 卸载请走 DSH 插件管理，不建议直接删目录。删除后 Key 仍留在 `%USERPROFILE%\.dsh\breeze-tts\settings.json`，应单独清理。
