# Security Policy

## Supported versions

Security fixes are provided for the latest released version. The current
release line is `0.1.x`.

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
- The plugin sends API requests to `https://api.breeze.blue` and sends text to
  that endpoint only for speech synthesis. Read-aloud text is processed by
  DSH locally before the provider request.
- Telemetry is not collected by the plugin. Request data is handled by the
  configured upstream service under its own terms and privacy policy.
- If a key may have been exposed, revoke it in the Breeze account and issue a
  new key. Removing the file from a later commit does not remove it from Git
  history.

## Scope

This is an unofficial community plugin and is not affiliated with or endorsed
by Breeze or DeepSeek. Vulnerabilities in DSH, Breeze, or other third-party
services should be reported to their respective maintainers.
