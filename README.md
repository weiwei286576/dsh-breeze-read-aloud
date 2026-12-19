# dsh-breeze-read-aloud

`dsh-breeze-read-aloud` 是一个面向 **DeepSeek Harness（DSH）** 的社区朗读插件，把 **Breeze TTS** 接入 DSH 的助手回复。它注册一个 `breeze-tts` 语音合成提供方，复用 DSH 原本的朗读按钮、分段和播放器，不另外做一套聊天界面，也不需要修改 DSH 源码或额外构建。

*A community DSH plugin that brings Breeze TTS to assistant replies, with voice selection, speech controls, manual or automatic read-aloud, and optional daily Breeze credit check-in.*

> 非官方社区插件，与 Breeze、DeepSeek 均无从属或背书关系。使用朗读功能需要自行准备 Breeze API Key，并遵守对应服务条款；朗读产生的 API 用量可能计费。

![Breeze 朗读设置页](docs/settings-light.png)

暗色模式下的音色下拉菜单：

![暗色模式下的音色下拉菜单](docs/settings-dark-dropdown.png)

## 功能

- **两种朗读方式，各自一个开关**
  - `自动朗读新回复`：默认关闭。开启并保存后，新出现的助手回复会自动朗读。
  - `显示手动朗读按钮`：默认开启。关闭并保存后，助手回复操作栏上的官方朗读按钮会隐藏；自动朗读若仍开启，不受影响。
- **Breeze API Key 配置**：在插件配置页粘贴保存，输入框留空不会覆盖已保存的 Key，清除后不会回显明文。
- **音色选择**：填写 Key 后从 Breeze 音色接口读取，可在下拉框选择；也支持先试听再保存。
- **语音一致性**：插件保存的音色是朗读的唯一来源。官方朗读按钮、试听与合成均使用同一个已保存音色。
- **技术文本口语化**：合成前在 Host 本地整理朗读文本。`action_required`、`autoRead`、`guidanceScale` 等标识符会按词拆开并加短停顿，`/`、`\`、常见运算符会转成可朗读的说法，URL / 邮箱读成简短中文提示；普通中英文、标点、小数和版本号保持不变。详见[朗读文本适配](#朗读文本适配)。
- **中文朗读更稳定**：对含汉字且不含日文假名 / 韩文的文本，显式使用 Breeze TTS 2 标准模型并指定 `language_code: "zh"`，避免默认自动路由偶发的拖长和后半段越来越小声。无需额外设置；其他语言保持 Breeze 的自动路由。
- **朗读参数**：语速 `0.50–2.00`、音量 `0.01–2.00`、情感表现 `guidance_scale 1.0–10.0`、`use_speaker_boost`、可选的 `instructions` 风格提示。
- **试听**：用当前表单里尚未保存的参数请求一段 24 kHz PCM 并在窗口内播放，不会改动已保存设置。
- **状态提示**：显示未配置 / 待验证 / 已就绪以及 Breeze 返回的错误说明。
- **浏览器登录获取 Cookie**：在设置页点「打开浏览器登录 Breeze」，在弹出的独立浏览器窗口中登录；成功后自动读取、验证并保存 Breeze Cookie，无需手动找 `F12`。
- **每日签到领积分**：可选配置 Breeze 网站登录 Cookie，手动签到或按北京时间自动签到；设置页显示积分余额、今日领取状态与最近一次签到结果。

## 安装

这是一个 DSH bundle。仓库内不包含 `node_modules`、构建产物或本地设置。

1. 下载本仓库源码或 Release 压缩包并解压，或者 `git clone` 本仓库。
2. 打开 DSH 的 **插件（Plugins）→ 添加插件（Add plugin）**，选择包含 `package.json` 的 `dsh-breeze-read-aloud` 目录安装。
3. 安装完成后按 DSH 的提示重新加载或重启客户端。

本地插件安装方式可能随 DSH 版本变化；请以你所安装 DSH 的插件管理界面为准。当前版本面向提供实验性 `text-to-speech` / `read-aloud` 接口的 DSH desktop，并已在 Windows 版 DSH desktop 上开发与验证。其他平台和版本尚未测试。

## 配置与使用

1. 打开 DSH 侧栏的 **插件**，进入 **已安装**，找到 `dsh-breeze-read-aloud` 并点 **查看**。
2. 在 **Breeze API Key** 粘贴你的 Key，点 **保存并读取音色**。这一步保存设置并请求 Breeze 的账号可见音色列表；更换 Key 后也会重新读取。
3. 在 **音色** 下拉框中选择声音，按需调整语速 / 音量 / 情感表现、增强人声或填写 `instructions`。
4. 点 **试听当前设置** 检查效果（试听使用当前表单值，不保存）；满意后点 **保存设置**。
5. 按需勾选 **自动朗读新回复** / **显示手动朗读按钮**，再点 **保存设置**。开关只有保存后才生效。
6. 如需签到，在设置页点 **打开浏览器登录 Breeze**，在弹出的窗口里完成登录，等待页面提示登录成功并已自动保存 Cookie；确认自动签到开关和时间后点 **保存设置**。也可以手动粘贴 Cookie。随后可以点 **立即签到** 或 **刷新积分**。

### 每日签到

签到是 Breeze 网站给登录用户的每日积分活动，**只认网站登录 Cookie，不认 API Key**。本功能默认不会发起签到请求，直到你填写并保存 Cookie。

**方式一：自动获取（推荐）**

1. 在插件设置页点 **打开浏览器登录 Breeze**。DSH Host 会在本机启动一个独立的 Microsoft Edge 或 Google Chrome 窗口，并打开 `https://breezeblue.ai`；不会读取你日常浏览器的资料。
2. 在这个窗口里登录 Breeze（使用与 API Key 同一账号）。完成后无需复制 Cookie，也不要点「取消登录」；插件会定期检查登录态，成功后提示「登录成功，已自动读取并保存 Breeze Cookie」并自动关闭登录窗口。窗口只登录而不签到也可以，Cookie 会先被保存。
3. 确认 **每天自动签到** 与 **自动签到时间（北京时间）**，点 **保存设置**。点 **立即签到** 可立刻领取；**刷新积分** 可读取余额与今日状态。

**方式二：手动粘贴**

1. 用浏览器打开 `https://breezeblue.ai` 并登录，按 `F12` → **Network** → 选一个发往 `breezeblue.ai` 的请求 → 复制请求头里的整行 `Cookie`。
2. 粘贴到 **Breeze 站点 Cookie（仅签到用）** 文本框，按需设置自动签到开关与时间，再点 **保存设置**。

登录过程中可点 **取消登录** 中止并关闭专用窗口；等待超过 10 分钟或手动关闭窗口都会结束本次登录。**清除 Cookie** 只删除插件保存的 Cookie 并停止自动签到，不会清除 API Key，也不会自动清空专用登录浏览器资料。

- 默认时间为 **08:01**。Breeze 每日积分按 UTC 日期换日，即北京时间 08:00；本插件用 UTC 日期保证同一天最多自动领取一次。
- 自动签到由 DSH Host 调度：到点时若 DSH 正在运行会自动领取；若过了设定时间才打开 DSH，会立即补领；同一天不会重复领取。
- 获取失败、Cookie 失效或领取失败后，自动重试间隔约 15 分钟。Cookie 失效时不会发送领取请求。
- 签到调用的是 Breeze 网站自身的积分接口 `/api/credits/summary` 与 `/api/credits/daily-claim`。它不是公开的 Developer API 稳定契约，Breeze 改版后可能需要适配。

### 开关语义

- **手动关闭、自动开启**：官方朗读按钮从回复栏隐藏，但自动朗读仍会在后台点击它，因此仍能出声。
- **手动开启、自动关闭**：每条可朗读回复旁有官方朗读按钮，由你点击；不会自动播报。
- **两个都关**：不显示手动按钮，也不自动请求，不会产生朗读调用费用。
- **自动开启**：启用前已经显示在页面上的回复不会重播；启用后只尝试最新出现的一条。每次自动朗读都会请求 Breeze 合成，可能计费。

### 朗读文本适配

DSH 官方朗读器会先把 Markdown 转成纯文本并分段，然后才把文本交给 Breeze。对人和对语音模型来说，“看得清”的文本并不一样：`action_required` 的下划线、`autoRead` 的大小写边界、路径里的斜杠，以及 URL 中的一串符号，都可能被读成下划线、停顿错位或逐字母拼读。

插件在 Host 发起 Breeze 请求前做一层确定性的本地整理（不调用另一个模型，也不会增加网络请求）：

- `action_required` → `action，required`；`autoRead` → `auto Read`；`HTTPServer` → `HTTP Server`；
- `docs/breeze-read-aloud` → `docs 斜杠 breeze read aloud`；Windows 路径中的 `\` 读作“反斜杠”；
- `README.md`、`test_file.txt` 读作 `README 点 md`、`test，file 点 txt`；小数 `3.14` 和版本号 `v0.3.0` 保持原样；
- `https://…` → `网页链接`，邮箱地址 → `邮箱地址`；`!==`、`>=`、`->`、`&&` 等常见运算符转为“不等于”“大于等于”“指向”“并且”等口语说法；
- 整理后仍限制在 Breeze 单次 1000 字符以内，超出时优先在标点或空白边界截断。

这层处理针对朗读可懂度，不是逐字转写：例如 URL 只读“网页链接”，不念完整地址；`action_required` 会多一个短停顿，因此音频比原始文本略长。技术缩写仍按字母读（`API`、`KEY`），不会强行拼成英文单词。

### 中文朗读的模型路由

Breeze 的流式语音接口在不传 `model_id` 时会自动选择模型；对中文文本，自动路由会使用多语言模型 `breeze-tts-2-multilingual`。2026-12-19 用同一音色、同一段回复做了多组真实对比：默认自动路由有两次明显越读越慢，其中一段从开头约 `-24.5 dB` 降到末尾约 `-39.1 dB`；同文本改用显式的 `model_id: "breeze-tts-2"` 和 `language_code: "zh"` 后，流式请求的时长更稳定，电平从头到尾基本维持在 `-22` 至 `-28.5 dB`，没有再出现同类衰减。

因此从 0.3.2 起，插件对含汉字且不含日文假名 / 韩文的文本自动固定这一标准中文路由，试听和正式朗读都会生效；纯英文等其他文本仍交给 Breeze 自动路由。这个改动只选择合成模型，不修改你的音色、语速、音量、情感表现或 `instructions`，也不会对音频做二次增益或裁剪。不同音色、文本和账号额度下的实际听感仍可能不同；如果仍想更响一些，可以适当调高设置页的音量。

## 数据与安全

- 设置保存在 `%USERPROFILE%\.dsh\breeze-tts\settings.json`（或 `$DSH_HOME/breeze-tts/settings.json`）。**API Key 和可选的网站 Cookie 都以明文存在此本机文件中**；请不要分享、同步或上传这个文件。
- 自动登录使用独立浏览器资料目录 `%USERPROFILE%\.dsh\breeze-tts\browser-login-profile`（或 `$DSH_HOME/breeze-tts/browser-login-profile`）。其中会保存你在这个专用窗口里登录 Breeze 的 Cookie；它与日常浏览器隔离，请不要复制或上传该目录。如需彻底退出，可在 Breeze 账号中撤销会话后删除该目录。
- 已保存的 Key 不回传给网页。配置接口只返回 `hasKey` 和 Key 尾部 4 位用于提示。已保存的 Cookie 永不回传，只返回 `hasCookie` 标志。
- 浏览器端只访问同源 `/breeze-tts/api/*`；请求 Breeze 的是 DSH Host 端，浏览器不直接持有 Key 去访问上游。
- 设置 API 只接受本机回环 Host；写接口还检查同源 `Origin` / `Sec-Fetch-Site` 与 `application/json`。实际运行时 DSH Web 的登录鉴权位于这些路由之前。
- 自动登录只在点击按钮期间启动专用浏览器：调试端口仅监听 `127.0.0.1` 的随机端口，页面必须通过回环调试连接读取；Cookie 只在 Breeze 的 `api/credits/summary` 验证通过后才交给 Host 保存。插件不会把 Cookie 内容发送给设置页。
- 朗读文本只发送给 `https://api.breeze.blue`。只有填写并保存了 Cookie 后，Host 才会把 Cookie 发给 `https://breezeblue.ai` 的积分接口。插件没有遥测，不会把 Key、Cookie 或朗读文本发给其他服务。

安全报告方式见 [SECURITY.md](SECURITY.md)。

## 架构

| 组件 | 条目 | 作用 |
| --- | --- | --- |
| 语音合成 | `text-to-speech` | DSH 官方 TTS 注册表，托管并把 `breeze-tts` 设为默认提供方 |
| 语音合成提供方 | `breeze-tts` | Host 端插件：保管设置、请求 Breeze、注册合成器、调度每日签到 |
| 朗读服务 | `read-aloud` | DSH 官方分段朗读控制器 |
| 朗读按钮 | `ui-read-aloud` | DSH 官方回复操作栏朗读入口 |

Host 半负责 Breeze 凭据、网站 Cookie、设置持久化、上游 HTTP、每日签到调度和向 DSH `textToSpeech` 注册 provider；Client 半负责 DSH 插件配置页、通过本机桥保存设置、显示签到状态、控制官方朗读按钮的显隐，以及自动点击官方朗读按钮。

更完整的接口、状态机、源码位置与限制见 [docs/DETAIL.md](docs/DETAIL.md)。

## 测试

需要 Node.js。测试没有第三方依赖，也不访问 Breeze 或消耗真实额度。

```sh
npm test
```

等价命令：

```sh
node --test test/host.test.mjs test/client.test.mjs
```

离线用例不需要真实 Key 或 Cookie。Host 的 `fetch`、文件系统和官方模块用测试替身；Client 用 VM + mock React / DOM / fetch 加载真实客户端 bundle。

覆盖：provider 与路由注册、初始状态不回显 Key 或 Cookie、跨站 / 非 JSON / 非回环拒绝、设置保存与范围夹取、音色分页与鉴权头、试听 PCM 与未保存参数、合成流与错误码映射、保存音色后向 DSH 暴露的唯一音色、合成时忽略 DSH 传入的旧音色、清除 Key 后不发请求、朗读文本的标识符/路径/URL/运算符整理与长度上限、中文标准模型路由与其他语言回退、试听和正式合成的请求参数；北京时间/UTC 签到调度、Cookie 与时间校验、积分解析、首次领取、已领取、领取失败、Cookie 失效、清除 Cookie、浏览器 Cookie 域名/路径/有效期/安全检查、浏览器可执行文件定位、浏览器登录接口与接受已验证 Cookie；以及客户端工厂 / 导出、插槽注册、手动显隐、暗色模式下拉配色、自动朗读不重播旧回复且只点新出现按钮、完整签到设置卡片渲染、浏览器登录开始、取消和轮询成功的界面流程。当前为 Host 23 条 + Client 6 条，共 29 条离线测试。

自动测试不代替真实听感、账号额度与计费验证；这些需要配置自己的 Breeze Key 后手动试听。

## 依赖与限制

- 面向提供 `@deepseek-ai/dsh-text-to-speech` 实验性 TTS / read-aloud 接口的 DSH desktop。DSH 升级后请重新运行测试并核对组件是否仍为“运行中”。
- 不新增 npm 依赖、不需要打包步骤。Client 是一个原生 DSH 客户端 bundle。
- 单次合成文本上限按 Breeze 默认额度设为 1000 字符；DSH 官方朗读器负责把长回复分段后再逐段请求。
- 朗读文本会在插件本地做口语化整理（标识符拆分、路径符号读法、URL/邮箱替换等），因此实际音频与屏幕文字不是逐字对应；如果希望原样朗读代码或符号，请以当前版本的整理规则为准。
- 首次安装预置了示例候选音色（`Breeze Voice 1–3`），不代表你的账号一定有权限使用；保存 Key 后请务必执行一次音色读取并选择自己可用的音色。
- 如果在 DSH 已启动时修改脚本，需要重新加载插件或重启 DSH，Host 改动才会生效；保存音色后旧朗读计划可能因音色变化而提示重新朗读，再点一次朗读会使用新音色。
- 自动朗读依赖 DSH 官方回复操作栏的 `button[data-read-aloud]` DOM 语义；若 DSH 升级改了该控件，手动配置和 provider 仍在，但自动点击可能失效，需要重新适配。
- 自动朗读是客户端尽力而为的 UI 触发，不会替代 DSH 播放器；一旦用户在同一朗读按钮上先手动开始朗读，该按钮会被记为已处理，避免重复触发。
- 每日签到依赖 Breeze 网站 Cookie 和未公开的网站积分接口；登录过期、站点改版、风控或积分规则调整都可能导致签到失败。插件不会自动刷新登录 Cookie，也不会绕过站点限制。
- 自动登录需要本机装有 Microsoft Edge 或 Google Chrome。若都找不到，设置页会提示失败，仍可使用手动粘贴方式；登录窗口需要留在打开状态，直到插件提示成功或超时。

## 卸载

优先在 DSH 插件页卸载 `dsh-breeze-read-aloud`（或从 profile bundle 列表中移除）。设置文件在 DSH 用户目录下的 `breeze-tts`，卸载不会自动删除；不再使用时请自行删除该目录里的 API Key 和网站 Cookie。

## 贡献与许可

欢迎提交 issue 和改进，参见 [CONTRIBUTING.md](CONTRIBUTING.md)。本项目使用 [MIT License](LICENSE)，版本变化见 [CHANGELOG.md](CHANGELOG.md)。
