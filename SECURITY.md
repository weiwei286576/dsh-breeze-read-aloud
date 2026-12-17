# Security Policy

## Supported versions

Security fixes are provided for the latest released version. The current
release line is `0.3.x`.

## Reporting a vulnerability

Please do not open a public issue for a vulnerability or for anything that
contains an API key or private conversation text.

Use the repository's **Security → Report a vulnerability** form (GitHub
private vulnerability reporting). Include the affected version, a concise
description of the impact, and reproduction steps without real credentials.

## API keys and private data

- The Breeze API key is stored in plain text in
  `%USERPROFILE%\.dsh\breeze-tts\settings.json` (or the corresponding
  `$DSH_HOME` path). Never attach that file, its contents, or a full key to an
  issue, pull request, log, or screenshot.
- The optional Breeze website login Cookie used for daily credit check-in is
  stored in plain text in the same local settings file. It is equivalent to a
  website login session: do not share it, commit it, or paste it into an issue.
  The settings API never returns the saved Cookie to the browser. Revoke the
  session in your Breeze account if it may have been exposed.
- The optional browser-login helper uses a separate Edge/Chrome profile in
  `%USERPROFILE%\.dsh\breeze-tts\browser-login-profile` (or the corresponding
  `$DSH_HOME` path). That profile holds the cookies of the Breeze login you
  perform there; do not copy, upload, or commit it. The helper only reads
  cookies for Breeze and only contacts a loopback DevTools endpoint while a
  login window is open.
- The plugin sends speech text to `https://api.breeze.blue` only for speech
  synthesis. If you configure a site Cookie, the host also sends it to
  `https://breezeblue.ai/api/credits/summary` and
  `https://breezeblue.ai/api/credits/daily-claim` for credit and check-in
  operations. Read-aloud text is processed by DSH locally before the provider
  request.
- Telemetry is not collected by the plugin. Request data is handled by the
  configured upstream service under its own terms and privacy policy.
- If a key may have been exposed, revoke it in the Breeze account and issue a
  new key. Removing the file from a later commit does not remove it from Git
  history.

## Scope

This is an unofficial community plugin and is not affiliated with or endorsed
by Breeze or DeepSeek. Vulnerabilities in DSH, Breeze, or other third-party
services should be reported to their respective maintainers.
