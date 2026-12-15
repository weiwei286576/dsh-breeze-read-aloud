# dsh-breeze-read-aloud

`dsh-breeze-read-aloud` 是一个面向 **DeepSeek Harness（DSH）** 的社区朗读插件，把 **Breeze TTS** 接入 DSH 的助手回复。它注册一个 `breeze-tts` 语音合成提供方，复用 DSH 原本的朗读按钮、分段和播放器，不另外做一套聊天界面，也不需要修改 DSH 源码或额外构建。

*A community DSH plugin that brings Breeze TTS to assistant replies, with voice selection, speech controls, and manual or automatic read-aloud.*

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
- **朗读参数**：语速 `0.50–2.00`、音量 `0.01–2.00`、情感表现 `guidance_scale 1.0–10.0`、`use_speaker_boost`、可选的 `instructions` 风格提示。
- **试听**：用当前表单里尚未保存的参数请求一段 24 kHz PCM 并在窗口内播放，不会改动已保存设置。
- **状态提示**：显示未配置 / 待验证 / 已就绪以及 Breeze 返回的错误说明。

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

### 开关语义

- **手动关闭、自动开启**：官方朗读按钮从回复栏隐藏，但自动朗读仍会在后台点击它，因此仍能出声。
- **手动开启、自动关闭**：每条可朗读回复旁有官方朗读按钮，由你点击；不会自动播报。
- **两个都关**：不显示手动按钮，也不自动请求，不会产生朗读调用费用。
- **自动开启**：启用前已经显示在页面上的回复不会重播；启用后只尝试最新出现的一条。每次自动朗读都会请求 Breeze 合成，可能计费。

## 数据与安全

- 设置保存在 `%USERPROFILE%\.dsh\breeze-tts\settings.json`（或 `$DSH_HOME/breeze-tts/settings.json`）。**API Key 以明文存在此本机文件中**；请不要分享、同步或上传这个文件。
- 已保存的 Key 不回传给网页。配置接口只返回 `hasKey` 和 Key 尾部 4 位用于提示。
- 浏览器端只访问同源 `/breeze-tts/api/*`；请求 Breeze 的是 DSH Host 端，浏览器不直接持有 Key 去访问上游。
- 设置 API 只接受本机回环 Host；写接口还检查同源 `Origin` / `Sec-Fetch-Site` 与 `application/json`。实际运行时 DSH Web 的登录鉴权位于这些路由之前。
- 朗读文本只发送给 `https://api.breeze.blue`。插件没有遥测，不会把 Key 或文本发给其他服务。

安全报告方式见 [SECURITY.md](SECURITY.md)。

## 架构

| 组件 | 条目 | 作用 |
| --- | --- | --- |
| 语音合成 | `text-to-speech` | DSH 官方 TTS 注册表，托管并把 `breeze-tts` 设为默认提供方 |
| 语音合成提供方 | `breeze-tts` | Host 端插件：保管设置、请求 Breeze、注册合成器 |
| 朗读服务 | `read-aloud` | DSH 官方分段朗读控制器 |
| 朗读按钮 | `ui-read-aloud` | DSH 官方回复操作栏朗读入口 |

Host 半负责 Breeze 凭据、设置持久化、上游 HTTP 和向 DSH `textToSpeech` 注册 provider；Client 半负责 DSH 插件配置页、通过本机桥保存设置、控制官方朗读按钮的显隐，以及自动点击官方朗读按钮。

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

离线用例不需要真实 Key。Host 的 `fetch`、文件系统和官方模块用测试替身；Client 用 VM + mock React / DOM / fetch 加载真实客户端 bundle。

覆盖：provider 与路由注册、初始状态不回显 Key、跨站 / 非 JSON / 非回环拒绝、设置保存与范围夹取、音色分页与鉴权头、试听 PCM 与未保存参数、合成流与错误码映射、保存音色后向 DSH 暴露的唯一音色、合成时忽略 DSH 传入的旧音色、清除 Key 后不发请求；以及客户端工厂 / 导出、插槽注册、手动显隐、暗色模式下拉配色、自动朗读不重播旧回复且只点新出现按钮。

自动测试不代替真实听感、账号额度与计费验证；这些需要配置自己的 Breeze Key 后手动试听。

## 依赖与限制

- 面向提供 `@deepseek-ai/dsh-text-to-speech` 实验性 TTS / read-aloud 接口的 DSH desktop。DSH 升级后请重新运行测试并核对组件是否仍为“运行中”。
- 不新增 npm 依赖、不需要打包步骤。Client 是一个原生 DSH 客户端 bundle。
- 单次合成文本上限按 Breeze 默认额度设为 1000 字符；DSH 官方朗读器负责把长回复分段后再逐段请求。
- 首次安装预置了示例候选音色（`Breeze Voice 1–3`），不代表你的账号一定有权限使用；保存 Key 后请务必执行一次音色读取并选择自己可用的音色。
- 如果在 DSH 已启动时修改脚本，需要重新加载插件或重启 DSH，Host 改动才会生效；保存音色后旧朗读计划可能因音色变化而提示重新朗读，再点一次朗读会使用新音色。
- 自动朗读依赖 DSH 官方回复操作栏的 `button[data-read-aloud]` DOM 语义；若 DSH 升级改了该控件，手动配置和 provider 仍在，但自动点击可能失效，需要重新适配。
- 自动朗读是客户端尽力而为的 UI 触发，不会替代 DSH 播放器；一旦用户在同一朗读按钮上先手动开始朗读，该按钮会被记为已处理，避免重复触发。

## 卸载

优先在 DSH 插件页卸载 `dsh-breeze-read-aloud`（或从 profile bundle 列表中移除）。设置文件在 DSH 用户目录下的 `breeze-tts`，卸载不会自动删除；不再使用时请自行删除该目录里的 Key。

## 贡献与许可

欢迎提交 issue 和改进，参见 [CONTRIBUTING.md](CONTRIBUTING.md)。本项目使用 [MIT License](LICENSE)，版本变化见 [CHANGELOG.md](CHANGELOG.md)。
