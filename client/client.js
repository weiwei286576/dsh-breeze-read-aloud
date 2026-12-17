window.__ModuleLoader__.load({
	id: "dsh-breeze-read-aloud",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		var react = require("react");
		var h = react.createElement;
		var useState = react.useState;
		var useEffect = react.useEffect;
		var useRef = react.useRef;

		var API = "/breeze-tts/api";
		var STYLE_ID = "dsh-breeze-read-aloud-style";
		var LOG = "[dsh-breeze-read-aloud]";
		var settingsState = null;
		var readSeen = new WeakSet();
		var scanTimer = null;
		var previewSource = null;
		var previewContext = null;
		var previewResolve = null;

		var CSS = [
			".dsh-btts{display:flex;flex-direction:column;gap:15px;font-size:13px;line-height:1.55;color:inherit}",
			".dsh-btts-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
			".dsh-btts-title{font-size:15px;font-weight:650;letter-spacing:.01em}",
			".dsh-btts-desc{opacity:.68;font-size:12px;margin-top:3px}",
			".dsh-btts-badge{flex:none;border:1px solid rgba(128,128,128,.28);border-radius:999px;padding:1px 9px;font-size:11px;opacity:.8;white-space:nowrap;margin-top:1px}",
			".dsh-btts-badge.ready{color:#168347;border-color:rgba(22,131,71,.38);background:rgba(22,163,74,.08);opacity:1}",
			".dsh-btts-field{display:flex;flex-direction:column;gap:5px;min-width:0}",
			".dsh-btts-label{font-weight:600}",
			".dsh-btts-hint{font-size:11.5px;line-height:1.45;opacity:.63}",
			".dsh-btts input[type=text],.dsh-btts input[type=password],.dsh-btts select,.dsh-btts textarea{box-sizing:border-box;width:100%;color:inherit;background:rgba(128,128,128,.08);border:1px solid rgba(128,128,128,.27);border-radius:8px;padding:7px 9px;font:inherit;outline:none}",
			".dsh-btts select option{background-color:#ffffff;color:#18202c}",
			"body[data-ds-dark-theme] .dsh-btts select{color-scheme:dark;background-color:#23252b}",
			"body[data-ds-dark-theme] .dsh-btts select option{background-color:#23252b;color:#f3f4f6}",
			".dsh-btts input[type=text]:focus,.dsh-btts input[type=password]:focus,.dsh-btts select:focus,.dsh-btts textarea:focus{border-color:rgba(100,125,255,.75);box-shadow:0 0 0 2px rgba(100,125,255,.12)}",
			".dsh-btts textarea{resize:vertical;min-height:55px}",
			".dsh-btts-row{display:flex;align-items:center;justify-content:space-between;gap:14px}",
			".dsh-btts-slider-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px}",
			".dsh-btts-value{font-variant-numeric:tabular-nums;font-size:12px;opacity:.72}",
			".dsh-btts input[type=range]{box-sizing:border-box;width:100%;margin:2px 0 0;padding:0;accent-color:#647dff;background:transparent;border:0}",
			".dsh-btts-check{display:flex;align-items:center;gap:8px;cursor:pointer}",
			".dsh-btts-check input[type=checkbox]{accent-color:#647dff;margin:0}",
			".dsh-btts-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}",
			".dsh-btts-btn{appearance:none;border:1px solid rgba(128,128,128,.3);background:rgba(128,128,128,.08);color:inherit;border-radius:8px;padding:6px 12px;font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap}",
			".dsh-btts-btn:hover:not(:disabled){background:rgba(128,128,128,.16)}",
			".dsh-btts-btn.primary{background:#4f66eb;border-color:#4f66eb;color:#fff}",
			".dsh-btts-btn.primary:hover:not(:disabled){background:#4259d8}",
			".dsh-btts-btn.danger{color:#c94d4d}",
			".dsh-btts-btn:disabled{opacity:.48;cursor:default}",
			".dsh-btts-msg{font-size:12px;line-height:1.5;padding:7px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.22);overflow-wrap:anywhere}",
			".dsh-btts-msg.ok{color:#168347;border-color:rgba(22,131,71,.3);background:rgba(22,163,74,.07)}",
			".dsh-btts-msg.error{color:#c94d4d;border-color:rgba(201,77,77,.3);background:rgba(220,38,38,.06)}",
			".dsh-btts-msg.info{opacity:.8}",
			".dsh-btts-sep{height:1px;background:rgba(128,128,128,.18);border:0;margin:1px 0}",
			".dsh-btts-tip{font-size:11.5px;opacity:.6}",
			".dsh-btts-checkin-card{display:flex;flex-direction:column;gap:8px;border:1px solid rgba(128,128,128,.24);border-radius:10px;padding:11px 12px;background:rgba(128,128,128,.055)}",
			".dsh-btts-login{display:flex;flex-direction:column;gap:8px;border:1px solid rgba(100,125,255,.3);border-radius:10px;padding:11px 12px;background:rgba(100,125,255,.055)}",
			".dsh-btts-login [data-login-phase=failed]{color:#c94d4d;opacity:1}",
			".dsh-btts-checkin-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
			".dsh-btts-checkin-grid{display:flex;align-items:flex-end;gap:18px;flex-wrap:wrap}",
			".dsh-btts-checkin-num{font-size:24px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}",
			".dsh-btts-checkin-meta{font-size:12px;line-height:1.55;opacity:.74}",
			".dsh-btts .dsh-btts-time{width:112px;max-width:112px}",
			"html[data-breeze-manual=\"off\"] button[data-read-aloud]{display:none !important}",
		].join("\n");

		function installStyle() {
			if (document.getElementById(STYLE_ID)) return;
			var style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			(document.head || document.documentElement).appendChild(style);
		}

		async function apiRequest(path, method, payload) {
			var init = { method: method || "GET", cache: "no-store" };
			if (init.method !== "GET") {
				init.headers = { "content-type": "application/json" };
				init.body = JSON.stringify(payload || {});
			}
			var response;
			try {
				response = await fetch(API + path, init);
			} catch (error) {
				throw new Error("无法连接 DSH 本机服务：" + (error && error.message ? error.message : "网络错误"));
			}
			var text = await response.text();
			var body = null;
			try { body = text ? JSON.parse(text) : null; } catch (_) {}
			if (!response.ok || body && body.ok === false) {
				throw new Error(body && body.error && body.error.message ? body.error.message : "请求失败（HTTP " + response.status + "）");
			}
			if (!body) throw new Error("本机服务返回了无法解析的响应。");
			return body;
		}

		function syncManualVisibility() {
			var visible = !settingsState || settingsState.manualRead !== false;
			document.documentElement.setAttribute("data-breeze-manual", visible ? "on" : "off");
		}

		function rememberExistingReadButtons() {
			var buttons = document.querySelectorAll("button[data-read-aloud]");
			for (var i = 0; i < buttons.length; i++) readSeen.add(buttons[i]);
		}

		function publish(next) {
			if (!next || typeof next !== "object") return;
			var wasAuto = Boolean(settingsState && settingsState.autoRead);
			settingsState = next;
			syncManualVisibility();
			if (next.autoRead === true && !wasAuto) {
				// Enabling auto-read must not replay every button already on screen.
				rememberExistingReadButtons();
			}
			if (next.autoRead === true) scheduleScan();
		}

		function scheduleScan() {
			if (scanTimer !== null || !settingsState || settingsState.autoRead !== true) return;
			scanTimer = window.setTimeout(function () {
				scanTimer = null;
				scanForNewReplies();
			}, 320);
		}

		function scanForNewReplies() {
			if (!settingsState || settingsState.autoRead !== true) return;
			var buttons = document.querySelectorAll("button[data-read-aloud]");
			var candidates = [];
			for (var i = 0; i < buttons.length; i++) {
				var button = buttons[i];
				if (readSeen.has(button)) continue;
				var phase = button.getAttribute("data-read-aloud");
				if (phase !== "idle") {
					// A control already loading/playing was started by the user. Mark it
					// seen, otherwise its return to idle would trigger a second reading.
					readSeen.add(button);
					continue;
				}
				if (button.disabled || button.getAttribute("aria-disabled") === "true") {
					readSeen.add(button);
					continue;
				}
				readSeen.add(button);
				candidates.push(button);
			}
			if (candidates.length === 0) return;
			// If a conversation switch mounts many controls at once, read only the
			// newest reply rather than replaying the visible history.
			var target = candidates[candidates.length - 1];
			if (candidates.length > 1) console.info(LOG, "multiple new read buttons appeared; reading the newest only");
			try {
				target.click();
				console.info(LOG, "auto-read clicked a new assistant reply");
			} catch (error) {
				console.warn(LOG, "auto-read click failed:", error && error.message ? error.message : String(error));
			}
		}

		function stopPreview() {
			if (previewSource) {
				try {
					previewSource.onended = null;
					previewSource.stop();
				} catch (_) {}
				previewSource = null;
			}
			if (previewResolve) {
				var resolve = previewResolve;
				previewResolve = null;
				resolve();
			}
		}

		async function playPcm(bytes) {
			var AudioCtor = window.AudioContext || window.webkitAudioContext;
			if (!AudioCtor) throw new Error("当前窗口不支持 Web Audio，无法试听。");
			if (!previewContext) previewContext = new AudioCtor();
			if (previewContext.state === "suspended") await previewContext.resume();
			var count = Math.floor(bytes.byteLength / 2);
			if (count === 0) throw new Error("Breeze 返回了空音频。");
			var samples = new Int16Array(bytes, 0, count);
			var audioBuffer = previewContext.createBuffer(1, count, 24000);
			var channel = audioBuffer.getChannelData(0);
			for (var i = 0; i < count; i++) channel[i] = samples[i] / 32768;
			stopPreview();
			var source = previewContext.createBufferSource();
			source.buffer = audioBuffer;
			source.connect(previewContext.destination);
			previewSource = source;
			await new Promise(function (resolve) {
				previewResolve = resolve;
				source.onended = function () {
					if (previewSource === source) previewSource = null;
					if (previewResolve === resolve) {
						previewResolve = null;
						resolve();
					}
				};
				source.start();
			});
		}

		function errorMessage(error) {
			return error && error.message ? error.message : String(error);
		}

		function BreezeSettings() {
			var dataState = useState(null);
			var data = dataState[0];
			var setData = dataState[1];
			var keyState = useState("");
			var apiKey = keyState[0];
			var setApiKey = keyState[1];
			var voiceState = useState("");
			var voiceId = voiceState[0];
			var setVoiceId = voiceState[1];
			var speedState = useState(1);
			var speed = speedState[0];
			var setSpeed = speedState[1];
			var volumeState = useState(1);
			var volume = volumeState[0];
			var setVolume = volumeState[1];
			var guidanceState = useState(1);
			var guidance = guidanceState[0];
			var setGuidance = guidanceState[1];
			var boostState = useState(false);
			var speakerBoost = boostState[0];
			var setSpeakerBoost = boostState[1];
			var instructionsState = useState("");
			var instructions = instructionsState[0];
			var setInstructions = instructionsState[1];
			var autoState = useState(false);
			var autoRead = autoState[0];
			var setAutoRead = autoState[1];
			var manualState = useState(true);
			var manualRead = manualState[0];
			var setManualRead = manualState[1];
			var busyState = useState("");
			var busy = busyState[0];
			var setBusy = busyState[1];
			var noticeState = useState(null);
			var notice = noticeState[0];
			var setNotice = noticeState[1];
			var previewState = useState(false);
			var previewing = previewState[0];
			var setPreviewing = previewState[1];
			var cookieState = useState("");
			var siteCookie = cookieState[0];
			var setSiteCookie = cookieState[1];
			var checkAutoState = useState(true);
			var autoCheckIn = checkAutoState[0];
			var setAutoCheckIn = checkAutoState[1];
			var checkTimeState = useState("08:01");
			var checkInTime = checkTimeState[0];
			var setCheckInTime = checkTimeState[1];
			var checkBusyState = useState("");
			var checking = checkBusyState[0];
			var setChecking = checkBusyState[1];
			var loginState = useState({ active: false, phase: "idle", message: "" });
			var siteLogin = loginState[0];
			var setSiteLogin = loginState[1];
			var aliveRef = useRef(true);
			var loginTimerRef = useRef(null);

			function stopLoginWatch() {
				if (loginTimerRef.current !== null) {
					window.clearTimeout(loginTimerRef.current);
					loginTimerRef.current = null;
				}
			}

			function watchSiteLogin() {
				stopLoginWatch();
				loginTimerRef.current = window.setTimeout(async function () {
					loginTimerRef.current = null;
					try {
						var latest = await apiRequest("/site-login", "GET");
						if (!aliveRef.current) return;
						var nextLogin = latest && latest.siteLogin ? latest.siteLogin : { active: false, phase: "idle", message: "" };
						setSiteLogin(nextLogin);
						if (nextLogin.active) {
							watchSiteLogin();
							return;
						}
						if (nextLogin.phase === "success") {
							if (latest.state) hydrate(latest.state);
							setNotice({ kind: "ok", text: nextLogin.message || "登录成功，已自动读取并保存 Breeze Cookie。" });
						} else if (nextLogin.message) {
							setNotice({ kind: nextLogin.phase === "failed" ? "error" : "info", text: nextLogin.message });
						}
					} catch (error) {
						if (!aliveRef.current) return;
						setNotice({ kind: "error", text: "查询浏览器登录状态失败：" + errorMessage(error) });
						watchSiteLogin();
					}
				}, 1000);
			}

			function hydrate(next) {
				if (!next || typeof next !== "object") return;
				setData(next);
				setVoiceId(next.voiceId || "");
				setSpeed(typeof next.speed === "number" ? next.speed : 1);
				setVolume(typeof next.volume === "number" ? next.volume : 1);
				setGuidance(typeof next.guidanceScale === "number" ? next.guidanceScale : 1);
				setSpeakerBoost(next.speakerBoost === true);
				setInstructions(typeof next.instructions === "string" ? next.instructions : "");
				setAutoRead(next.autoRead === true);
				setManualRead(next.manualRead !== false);
				setSiteCookie("");
				var checkInfo = next.checkIn && typeof next.checkIn === "object" ? next.checkIn : {};
				setAutoCheckIn(checkInfo.autoCheckIn !== false);
				setCheckInTime(typeof checkInfo.checkInTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(checkInfo.checkInTime) ? checkInfo.checkInTime : "08:01");
				var loginInfo = next.siteLogin && typeof next.siteLogin === "object"
					? next.siteLogin
					: { active: false, phase: "idle", message: "" };
				setSiteLogin(loginInfo);
				if (loginInfo.active) watchSiteLogin();
				else stopLoginWatch();
				publish(next);
			}

			function setCheckInfo(info) {
				if (!info) return;
				setData(function (previous) {
					if (!previous) return previous;
					return Object.assign({}, previous, { checkIn: info });
				});
			}

			useEffect(function () {
				aliveRef.current = true;
				apiRequest("/state", "GET").then(function (next) {
					if (!aliveRef.current) return;
					hydrate(next);
					// Populate the balance when the settings page opens. The host
					// caches this read for 60 seconds, so re-opening is cheap.
					if (next && next.checkIn && next.checkIn.hasCookie) {
						apiRequest("/checkin", "GET").then(function (latest) {
							if (aliveRef.current && latest && latest.checkIn) setCheckInfo(latest.checkIn);
						}).catch(function () {});
					}
				}).catch(function (error) {
					if (aliveRef.current) setNotice({ kind: "error", text: errorMessage(error) });
				});
				return function () {
					aliveRef.current = false;
					stopLoginWatch();
					stopPreview();
				};
			}, []);

			if (!data) {
				return h("section", { className: "dsh-btts" },
					h("div", { className: "dsh-btts-head" },
						h("div", null,
							h("div", { className: "dsh-btts-title" }, "Breeze 语音朗读"),
							h("div", { className: "dsh-btts-desc" }, "读取本机设置…")
						)
					),
					notice ? h("div", { className: "dsh-btts-msg " + notice.kind }, notice.text) : null
				);
			}

			var isReady = data.availability && data.availability.phase === "ready";
			var disabled = busy !== "" || checking !== "";

			async function handleSave(readVoices) {
				if (disabled) return;
				if (readVoices && !data.hasKey && !apiKey.trim()) {
					setNotice({ kind: "error", text: "请先粘贴 Breeze API Key，再读取音色。" });
					return;
				}
				setNotice(null);
				setBusy("save");
				var saved = null;
				try {
					saved = await apiRequest("/save", "POST", {
						apiKey: apiKey.trim(),
						voiceId: voiceId,
						speed: Number(speed),
						volume: Number(volume),
						guidanceScale: Number(guidance),
						speakerBoost: speakerBoost,
						instructions: instructions,
						autoRead: autoRead,
						manualRead: manualRead,
						siteCookie: siteCookie,
						autoCheckIn: autoCheckIn,
						checkInTime: checkInTime,
					});
					hydrate(saved);
					setApiKey("");
					if (saved.checkIn && saved.checkIn.hasCookie) {
						// Refresh the balance in the background. A slow or unavailable
						// credits endpoint must not hold up the "saved" confirmation.
						apiRequest("/checkin", "GET").then(function (latest) {
							if (aliveRef.current && latest && latest.checkIn) setCheckInfo(latest.checkIn);
						}).catch(function () {});
					}
					if (readVoices && saved.hasKey) {
						setBusy("voices");
						try {
							var listed = await apiRequest("/voices", "POST", {});
							hydrate(listed.state);
							setNotice({ kind: "ok", text: "已保存，并读取到 " + listed.voices.length + " 个 Breeze 音色。现在可以试听或选择音色。" });
						} catch (error) {
							setNotice({ kind: "error", text: "设置已保存，但读取音色失败：" + errorMessage(error) });
							try {
								var fresh = await apiRequest("/state", "GET");
								setData(fresh);
								publish(fresh);
							} catch (_) {}
						}
					} else {
						setNotice({
							kind: "ok",
							text: saved.hasKey ? "设置已保存。" : "设置已保存。填写并保存 API Key 后即可朗读。",
						});
					}
				} catch (error) {
					setNotice({ kind: "error", text: errorMessage(error) });
				} finally {
					if (aliveRef.current) setBusy("");
				}
			}

			async function handleRefreshVoices() {
				if (disabled) return;
				if (!data.hasKey) {
					setNotice({ kind: "error", text: "请先填写 Breeze API Key 并保存。" });
					return;
				}
				setNotice(null);
				setBusy("voices");
				try {
					var listed = await apiRequest("/voices", "POST", {});
					hydrate(listed.state);
					setNotice({ kind: "ok", text: "已读取到 " + listed.voices.length + " 个 Breeze 音色。" });
				} catch (error) {
					setNotice({ kind: "error", text: errorMessage(error) });
					try {
						var fresh = await apiRequest("/state", "GET");
						setData(fresh);
						publish(fresh);
					} catch (_) {}
				} finally {
					if (aliveRef.current) setBusy("");
				}
			}

			async function handleClearKey() {
				if (disabled) return;
				if (!data.hasKey && !apiKey.trim()) return;
				if (!window.confirm("清除已保存的 Breeze API Key？清除后朗读按钮将不可用，直到重新填写 Key。")) return;
				setNotice(null);
				setBusy("clear");
				try {
					var saved = await apiRequest("/save", "POST", { clearKey: true });
					hydrate(saved);
					setApiKey("");
					setNotice({ kind: "ok", text: "已清除保存的 API Key。" });
				} catch (error) {
					setNotice({ kind: "error", text: errorMessage(error) });
				} finally {
					if (aliveRef.current) setBusy("");
				}
			}

			async function handleCheckIn() {
				if (disabled) return;
				if (!data.checkIn || !data.checkIn.hasCookie) {
					setNotice({ kind: "error", text: "请先粘贴 Breeze 站点 Cookie，再点「保存设置」。" });
					return;
				}
				setNotice({ kind: "info", text: "正在向 Breeze 签到，请稍候…" });
				setChecking("now");
				try {
					var result = await apiRequest("/checkin", "POST", {});
					if (result.state) {
						setData(result.state);
						publish(result.state);
					} else if (result.checkIn) {
						setCheckInfo(result.checkIn);
					}
					if (aliveRef.current) setNotice({ kind: "ok", text: result.note || "签到成功。" });
				} catch (error) {
					if (aliveRef.current) setNotice({ kind: "error", text: "签到失败：" + errorMessage(error) });
					try {
						var fresh = await apiRequest("/state", "GET");
						if (aliveRef.current) {
							setData(fresh);
							publish(fresh);
						}
					} catch (_) {}
				} finally {
					if (aliveRef.current) setChecking("");
				}
			}

			async function handleRefreshCheckIn() {
				if (disabled) return;
				setChecking("refresh");
				try {
					var latest = await apiRequest("/checkin", "GET");
					if (latest && latest.checkIn) setCheckInfo(latest.checkIn);
					if (aliveRef.current) {
						var info = latest && latest.checkIn ? latest.checkIn : {};
						setNotice(info.creditsNote
							? { kind: info.credits ? "ok" : "error", text: info.creditsNote }
							: { kind: "ok", text: "积分已刷新。" });
					}
				} catch (error) {
					if (aliveRef.current) setNotice({ kind: "error", text: "刷新积分失败：" + errorMessage(error) });
				} finally {
					if (aliveRef.current) setChecking("");
				}
			}

			async function handleClearCookie() {
				if (disabled) return;
				var info = data.checkIn || {};
				if (!info.hasCookie && !siteCookie.trim()) return;
				if (!window.confirm("清除已保存的 Breeze 站点 Cookie？清除后自动签到会停止，直到重新填写 Cookie。API Key 和其他朗读设置不受影响。")) return;
				setNotice(null);
				setChecking("clear");
				try {
					var saved = await apiRequest("/save", "POST", { clearCookie: true });
					hydrate(saved);
					setNotice({ kind: "ok", text: "已清除保存的 Breeze 站点 Cookie。" });
				} catch (error) {
					setNotice({ kind: "error", text: errorMessage(error) });
				} finally {
					if (aliveRef.current) setChecking("");
				}
			}

			async function handleBrowserLogin() {
				if (disabled || (siteLogin && siteLogin.active)) return;
				setNotice({ kind: "info", text: "正在打开独立浏览器窗口，请稍候…" });
				setBusy("login");
				try {
					var started = await apiRequest("/site-login", "POST", { action: "start" });
					if (!aliveRef.current) return;
					var info = started && started.siteLogin ? started.siteLogin : { active: false, phase: "failed", message: "" };
					setSiteLogin(info);
					if (info.active) {
						setNotice({ kind: "info", text: info.message || "请在浏览器窗口里登录 Breeze；登录成功后会自动读取并保存 Cookie。" });
						watchSiteLogin();
					} else {
						setNotice({ kind: "error", text: info.message || "无法打开登录浏览器。" });
					}
				} catch (error) {
					if (aliveRef.current) setNotice({ kind: "error", text: errorMessage(error) });
				} finally {
					if (aliveRef.current) setBusy("");
				}
			}

			async function handleCancelBrowserLogin() {
				if (disabled || !siteLogin || !siteLogin.active) return;
				setBusy("cancel-login");
				try {
					var stopped = await apiRequest("/site-login", "POST", { action: "cancel" });
					if (!aliveRef.current) return;
					stopLoginWatch();
					setSiteLogin(stopped && stopped.siteLogin ? stopped.siteLogin : { active: false, phase: "cancelled", message: "" });
					setNotice({ kind: "info", text: "已取消浏览器登录。" });
				} catch (error) {
					if (aliveRef.current) setNotice({ kind: "error", text: errorMessage(error) });
				} finally {
					if (aliveRef.current) setBusy("");
				}
			}

			async function handlePreview() {
				if (previewing) return;
				if (!data.hasKey && !apiKey.trim()) {
					setNotice({ kind: "error", text: "请先填写并保存 Breeze API Key，再试听。" });
					return;
				}
				setPreviewing(true);
				setNotice({ kind: "info", text: "正在用当前设置向 Breeze 请求试听…" });
				try {
					var payload = {
						apiKey: apiKey.trim() || undefined,
						voiceId: voiceId,
						speed: Number(speed),
						volume: Number(volume),
						guidanceScale: Number(guidance),
						speakerBoost: speakerBoost,
						instructions: instructions,
					};
					var response;
					try {
						response = await fetch(API + "/preview", {
							method: "POST",
							cache: "no-store",
							headers: { "content-type": "application/json" },
							body: JSON.stringify(payload),
						});
					} catch (error) {
						throw new Error("无法连接 DSH 本机服务：" + errorMessage(error));
					}
					if (!response.ok) {
						var raw = await response.text();
						var parsed = null;
						try { parsed = JSON.parse(raw); } catch (_) {}
						throw new Error(parsed && parsed.error && parsed.error.message ? parsed.error.message : "试听失败（HTTP " + response.status + "）");
					}
					var bytes = await response.arrayBuffer();
					if (!aliveRef.current) return;
					setNotice({ kind: "info", text: "正在播放试听…" });
					await playPcm(bytes);
					if (aliveRef.current) setNotice({ kind: "ok", text: "试听结束。调整参数后可再次试听，满意后点「保存设置」。" });
				} catch (error) {
					if (aliveRef.current) {
						setNotice({ kind: "error", text: "试听失败：" + errorMessage(error) });
						try {
							var fresh = await apiRequest("/state", "GET");
							if (aliveRef.current) {
								setData(fresh);
								publish(fresh);
							}
						} catch (_) {}
					}
				} finally {
					if (aliveRef.current) setPreviewing(false);
				}
			}

			var options = [];
			var voices = Array.isArray(data.voices) ? data.voices : [];
			var hasCurrent = false;
			for (var i = 0; i < voices.length; i++) {
				var voice = voices[i];
				if (voice.voice_id === voiceId) hasCurrent = true;
				var label = voice.name && voice.name !== voice.voice_id
					? voice.name + " · " + voice.voice_id
					: voice.voice_id;
				options.push(h("option", { key: voice.voice_id, value: voice.voice_id }, label));
			}
			if (!hasCurrent && voiceId) options.push(h("option", { key: voiceId, value: voiceId }, voiceId));

			var checkInfo = data.checkIn && typeof data.checkIn === "object" ? data.checkIn : {};
			var loginInfo = siteLogin && typeof siteLogin === "object" ? siteLogin : {};
			var loginActive = loginInfo.active === true;
			var loginPhase = typeof loginInfo.phase === "string" ? loginInfo.phase : "idle";
			var loginMessage = typeof loginInfo.message === "string" ? loginInfo.message : "";
			var checkCredits = checkInfo.credits && typeof checkInfo.credits === "object" ? checkInfo.credits : null;
			var checkLast = checkInfo.last && typeof checkInfo.last === "object" ? checkInfo.last : {};
			var hasSiteCookie = checkInfo.hasCookie === true;
			var checkBadge = !hasSiteCookie
				? "未配置 Cookie"
				: checkCredits
					? checkCredits.claimedToday
						? "今日已签到"
						: checkCredits.claimAvailable
							? "今日可签到"
							: "签到状态已读取"
					: checkLast.ok === true
						? "今日已签到"
						: checkLast.ok === false ? "上次签到失败" : "等待读取积分";
			var checkBadgeReady = hasSiteCookie && Boolean(checkCredits && (checkCredits.claimedToday || checkCredits.claimAvailable) || checkLast.ok === true);
			var checkBalance = checkCredits && typeof checkCredits.balance === "number" ? String(checkCredits.balance) : "—";
			var checkSummary = "";
			if (checkCredits) {
				if (checkCredits.claimedToday) {
					checkSummary = "今日已领取" + (typeof checkCredits.claimAmount === "number" ? " +" + checkCredits.claimAmount + " 积分" : "");
				} else if (checkCredits.claimAvailable) {
					checkSummary = "今日可领取" + (typeof checkCredits.claimAmount === "number" ? " " + checkCredits.claimAmount + " 积分" : "积分");
				} else {
					checkSummary = "当前没有可领取的每日积分";
				}
			}

			return h("section", { className: "dsh-btts" },
				h("div", { className: "dsh-btts-head" },
					h("div", null,
						h("div", { className: "dsh-btts-title" }, "Breeze 语音朗读"),
						h("div", { className: "dsh-btts-desc" }, "使用你自己的 Breeze API Key。Key 只保存在本机 DSH 数据目录，不会回显明文。")
					),
					h("span", { className: "dsh-btts-badge" + (isReady ? " ready" : "") }, isReady ? "已就绪" : data.hasKey ? "待验证/修正" : "未配置")
				),
				notice ? h("div", { className: "dsh-btts-msg " + notice.kind }, notice.text) : null,
				data.availability && data.availability.phase !== "ready"
					? h("div", { className: "dsh-btts-tip" }, "状态：" + data.availability.message)
					: null,

				h("div", { className: "dsh-btts-checkin-card" },
					h("div", { className: "dsh-btts-checkin-head" },
						h("div", null,
							h("div", { className: "dsh-btts-label" }, "每日签到领积分"),
							h("div", { className: "dsh-btts-hint" }, "用 Breeze 网站登录 Cookie 签到；请使用与 API Key 所属账号相同的 Breeze 网站登录态。")
						),
						h("span", { className: "dsh-btts-badge" + (checkBadgeReady ? " ready" : "") }, checkBadge)
					),
					h("div", { className: "dsh-btts-checkin-grid" },
						h("div", null,
							h("div", { className: "dsh-btts-checkin-num" }, checkBalance),
							h("div", { className: "dsh-btts-checkin-meta" }, "当前积分")
						),
						h("div", { className: "dsh-btts-checkin-meta" },
							checkSummary ? h("div", null, checkSummary) : null,
							checkInfo.lastCheckInDate ? h("div", null, "已签到日期（UTC）：" + checkInfo.lastCheckInDate) : h("div", null, "还没有签到记录"),
							checkLast.note ? h("div", null, checkLast.note) : null
						)
					),
					checkInfo.creditsNote ? h("div", { className: "dsh-btts-hint" }, checkInfo.creditsNote) : null
				),
				h("div", { className: "dsh-btts-login" },
					h("div", { className: "dsh-btts-label" }, "自动获取 Breeze Cookie"),
					h("div", { className: "dsh-btts-hint" }, "推荐点下方按钮打开独立登录窗口，在该窗口中登录 breezeblue.ai。登录成功后插件会自动读取并保存 Cookie；不会读取你日常浏览器的资料。"),
					h("div", { className: "dsh-btts-actions" },
						h("button", {
							type: "button",
							className: "dsh-btts-btn primary",
							disabled: disabled || loginActive,
							onClick: handleBrowserLogin,
						}, busy === "login" ? "正在打开浏览器…" : loginActive ? "等待浏览器登录…" : "打开浏览器登录 Breeze"),
						loginActive
							? h("button", {
								type: "button",
								className: "dsh-btts-btn danger",
								disabled: disabled,
								onClick: handleCancelBrowserLogin,
							}, busy === "cancel-login" ? "正在取消…" : "取消登录")
							: null
					),
					loginMessage
						? h("div", {
							className: "dsh-btts-hint",
							role: "status",
							"data-login-phase": loginPhase,
						}, loginMessage)
						: null
				),
				h("label", { className: "dsh-btts-field" },
					h("span", { className: "dsh-btts-label" }, "Breeze 站点 Cookie（仅签到用）"),
					h("textarea", {
						rows: 2,
						spellCheck: false,
						autoComplete: "off",
						value: siteCookie,
						placeholder: hasSiteCookie
							? "已保存站点 Cookie，留空表示不修改"
							: "粘贴浏览器里 breezeblue.ai 的整行 Cookie",
						onChange: function (event) { setSiteCookie(event.target.value); },
					}),
					h("span", { className: "dsh-btts-hint" }, "签到接口只认网站登录 Cookie，不认 API Key。可用上方按钮自动获取；也可手动从浏览器请求头复制整行 Cookie 粘贴到这里，然后点「保存设置」。Cookie 等同于登录态，会以明文保存在本机设置文件中，请勿分享给他人。")
				),
				h("label", { className: "dsh-btts-check" },
					h("input", {
						type: "checkbox", checked: autoCheckIn,
						onChange: function (event) { setAutoCheckIn(event.target.checked); },
					}),
					h("span", null, "每天自动签到")
				),
				h("label", { className: "dsh-btts-field" },
					h("span", { className: "dsh-btts-label" }, "自动签到时间（北京时间）"),
					h("input", {
						className: "dsh-btts-time",
						type: "text",
						inputMode: "numeric",
						maxLength: 5,
						placeholder: "08:01",
						value: checkInTime,
						onChange: function (event) { setCheckInTime(event.target.value); },
					}),
					h("span", { className: "dsh-btts-hint" }, "默认 08:01。Breeze 每天北京时间 08:00 换日；DSH 开着时到点自动领，过了时间才打开也会补领；同一天不会重复领取。Cookie 失效或领取失败后约 15 分钟再试。")
				),
				h("div", { className: "dsh-btts-actions" },
					h("button", {
						type: "button",
						className: "dsh-btts-btn primary",
						disabled: disabled || !hasSiteCookie,
						onClick: handleCheckIn,
					}, checking === "now" ? "正在签到…" : "立即签到"),
					h("button", {
						type: "button",
						className: "dsh-btts-btn",
						disabled: disabled || !hasSiteCookie,
						onClick: handleRefreshCheckIn,
					}, checking === "refresh" ? "正在刷新积分…" : "刷新积分"),
					h("button", {
						type: "button",
						className: "dsh-btts-btn danger",
						disabled: disabled || (!hasSiteCookie && !siteCookie.trim()),
						onClick: handleClearCookie,
					}, "清除 Cookie")
				),
				h("span", { className: "dsh-btts-tip" }, "填写 Cookie、关闭自动签到或修改签到时间后，请点下方「保存设置」生效。签到请求由本机 DSH 发往 breezeblue.ai。"),
				h("hr", { className: "dsh-btts-sep" }),

				h("label", { className: "dsh-btts-field" },
					h("span", { className: "dsh-btts-label" }, "Breeze API Key"),
					h("input", {
						type: "password",
						autoComplete: "off",
						spellCheck: false,
						value: apiKey,
						placeholder: data.hasKey ? "已保存（尾号 " + data.keyHint + "），留空表示不修改" : "粘贴 Breeze API Key（xi-api-key）",
						onChange: function (event) { setApiKey(event.target.value); },
					}),
					h("span", { className: "dsh-btts-hint" }, "在 Breeze 控制台创建 API Key 后粘贴到这里。Key 以明文存于本机用户目录的插件设置文件，请勿共享该文件。")
				),
				h("div", { className: "dsh-btts-field" },
					h("span", { className: "dsh-btts-label" }, "音色"),
					voices.length > 0
						? h("select", {
							value: voiceId,
							disabled: disabled,
							onChange: function (event) { setVoiceId(event.target.value); },
						}, options)
						: h("div", { className: "dsh-btts-tip" }, "保存 Key 后点击「保存并读取音色」从 Breeze 获取。"),
					h("span", { className: "dsh-btts-hint" }, voices.length > 0 ? "共 " + voices.length + " 个音色可选。更换 API Key 后会自动重新读取。" : "尚未读取音色列表。")
				),
				h("div", { className: "dsh-btts-actions" },
					h("button", {
						type: "button",
						className: "dsh-btts-btn primary",
						disabled: disabled,
						onClick: function () { handleSave(true); },
					}, busy === "save" ? "正在保存…" : busy === "voices" ? "正在读取音色…" : "保存并读取音色"),
					h("button", {
						type: "button",
						className: "dsh-btts-btn",
						disabled: disabled || !data.hasKey,
						onClick: handleRefreshVoices,
					}, "刷新音色"),
					h("button", {
						type: "button",
						className: "dsh-btts-btn danger",
						disabled: disabled || (!data.hasKey && !apiKey.trim()),
						onClick: handleClearKey,
					}, "清除 Key")
				),
				h("hr", { className: "dsh-btts-sep" }),

				h("div", { className: "dsh-btts-field" },
					h("div", { className: "dsh-btts-slider-row" },
						h("label", { className: "dsh-btts-label", htmlFor: "dsh-btts-speed" }, "语速"),
						h("span", { className: "dsh-btts-value" }, Number(speed).toFixed(2) + " ×")
					),
					h("input", {
						id: "dsh-btts-speed", type: "range", min: 0.5, max: 2, step: 0.05,
						value: speed,
						onChange: function (event) { setSpeed(Number(event.target.value)); },
					}),
					h("span", { className: "dsh-btts-hint" }, "0.50×（慢）～ 2.00×（快），默认 1.00×。")
				),
				h("div", { className: "dsh-btts-field" },
					h("div", { className: "dsh-btts-slider-row" },
						h("label", { className: "dsh-btts-label", htmlFor: "dsh-btts-volume" }, "音量"),
						h("span", { className: "dsh-btts-value" }, Number(volume).toFixed(2))
					),
					h("input", {
						id: "dsh-btts-volume", type: "range", min: 0.01, max: 2, step: 0.01,
						value: volume,
						onChange: function (event) { setVolume(Number(event.target.value)); },
					}),
					h("span", { className: "dsh-btts-hint" }, "0.01 ～ 2.00，默认 1.00；这是合成输出音量，不是本机系统音量。")
				),
				h("div", { className: "dsh-btts-field" },
					h("div", { className: "dsh-btts-slider-row" },
						h("label", { className: "dsh-btts-label", htmlFor: "dsh-btts-guidance" }, "情感表现 · guidance_scale"),
						h("span", { className: "dsh-btts-value" }, Number(guidance).toFixed(1))
					),
					h("input", {
						id: "dsh-btts-guidance", type: "range", min: 1, max: 10, step: 0.1,
						value: guidance,
						onChange: function (event) { setGuidance(Number(event.target.value)); },
					}),
					h("span", { className: "dsh-btts-hint" }, "1.0 ～ 10.0，默认 1.0；数值越高越贴近 instructions 中的表达要求，过高可能不自然。")
				),
				h("label", { className: "dsh-btts-check" },
					h("input", {
						type: "checkbox", checked: speakerBoost,
						onChange: function (event) { setSpeakerBoost(event.target.checked); },
					}),
					h("span", null, "增强人声清晰度（use_speaker_boost）")
				),
				h("label", { className: "dsh-btts-field" },
					h("span", { className: "dsh-btts-label" }, "情感 / 风格提示（可选 · instructions）"),
					h("textarea", {
						rows: 2,
						maxLength: 4000,
						value: instructions,
						placeholder: "例如：用温柔、耐心、略带笑意的语气朗读；不要播音腔。",
						onChange: function (event) { setInstructions(event.target.value); },
					}),
					h("span", { className: "dsh-btts-hint" }, "用自然语言描述期望的表达方式，留空则不发送。")
				),
				h("div", { className: "dsh-btts-actions" },
					h("button", {
						type: "button",
						className: "dsh-btts-btn",
						disabled: previewing || (!data.hasKey && !apiKey.trim()),
						onClick: handlePreview,
					}, previewing ? "正在试听…" : "试听当前设置"),
					h("button", {
						type: "button",
						className: "dsh-btts-btn primary",
						disabled: disabled,
						onClick: function () { handleSave(false); },
					}, "保存设置"),
				),
				h("span", { className: "dsh-btts-tip" }, "试听使用当前表单里的值（包括尚未保存的调整）；试听本身不会保存设置。"),

				h("hr", { className: "dsh-btts-sep" }),
				h("div", { className: "dsh-btts-field" },
					h("span", { className: "dsh-btts-label" }, "朗读方式"),
					h("label", { className: "dsh-btts-check" },
						h("input", {
							type: "checkbox", checked: autoRead,
							onChange: function (event) { setAutoRead(event.target.checked); },
						}),
						h("span", null, "自动朗读新回复")
					),
					h("span", { className: "dsh-btts-hint" }, "开启并保存后，每条新的助手回复完成时自动点击朗读。只读最新出现的一条；已启用前就在屏幕上的旧回复不会重播。")
				),
				h("label", { className: "dsh-btts-check" },
					h("input", {
						type: "checkbox", checked: manualRead,
						onChange: function (event) { setManualRead(event.target.checked); },
					}),
					h("span", null, "显示手动朗读按钮")
				),
				h("span", { className: "dsh-btts-hint" }, "关闭并保存后，助手回复操作栏上的朗读按钮会隐藏；自动朗读（若开启）仍会播放。手动朗读始终走 DSH 官方朗读器。"),
				h("div", { className: "dsh-btts-tip" }, "费用提醒：自动朗读会为每条新回复向 Breeze 发起语音合成请求，可能产生费用；默认关闭。")
			);
		}

		function setupReader(ctx) {
			var start = function () {
				installStyle();
				syncManualVisibility();
				var observer = null;
				try {
					observer = new MutationObserver(function () { scheduleScan(); });
					observer.observe(document.body, { childList: true, subtree: true });
				} catch (error) {
					console.warn(LOG, "could not observe replies for auto-read:", errorMessage(error));
				}
				var active = true;
				apiRequest("/state", "GET").then(function (next) {
					if (active) publish(next);
				}).catch(function (error) {
					console.warn(LOG, "could not load settings for auto-read:", errorMessage(error));
				});
				return function () {
					active = false;
					if (observer) observer.disconnect();
					if (scanTimer !== null) {
						window.clearTimeout(scanTimer);
						scanTimer = null;
					}
				};
			};
			if (ctx && typeof ctx.effect === "function") {
				ctx.effect(function () { return start(); }, "breeze-tts: auto reader");
			} else {
				start();
			}
		}

		function registerSettings(ctx) {
			try {
				ctx.slots.inject("plugins.bundle.config", function () {
					return ctx.slots.register({
						name: "plugins.bundle.config",
						key: "dsh-breeze-read-aloud",
						inject: function () { return {}; },
					}, BreezeSettings);
				});
			} catch (error) {
				console.warn(LOG, "settings slot registration failed:", errorMessage(error));
			}
		}

		exports.apply = function (ctx) {
			try {
				setupReader(ctx);
			} catch (error) {
				console.warn(LOG, "reader setup failed:", errorMessage(error));
			}
			try {
				registerSettings(ctx);
				console.info(LOG, "client loaded");
			} catch (error) {
				console.warn(LOG, "client setup failed:", errorMessage(error));
			}
		};
		exports.inject = ["slots"];
		exports.name = "dsh-breeze-read-aloud";
		return module.exports;
	}
});
