# Changelog

All notable changes to this project are documented here. The project follows
[Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-12-16

### Added

- A one-click **浏览器登录获取 Breeze Cookie** flow in the settings page. It
  opens a visible, dedicated Edge/Chrome window; after the user signs in to
  Breeze there, the host reads the browser's cookies over a loopback-only
  Chrome DevTools connection, checks them against the credit summary endpoint,
  and saves the Cookie without exposing it back to the settings API.
- Browser-login session controls: cancellation, a 10-minute timeout, automatic
  browser cleanup, and an isolated login profile under
  `%USERPROFILE%\.dsh\breeze-tts\browser-login-profile`.
- Offline coverage for cookie filtering and path precedence, browser lookup,
  the site-login API routes, cookie validation/redaction, and the settings-page
  start → cancel → poll → saved flow. Also smoke-tested with a real Edge CDP
  session on Windows.

## [0.2.0] - 2026-12-16

### Added

- Optional Breeze website daily credit check-in, with a masked Cookie field,
  manual check-in and balance refresh, an automatic check-in switch, and a
  configurable Beijing-time schedule (default 08:01).
- Host-side 30-second scheduler with startup catch-up, one claim per UTC day,
  a 15-minute retry cooldown after failures, and a fresh credit summary after
  a successful claim.
- Offline tests for the Beijing/UTC schedule, Cookie storage and redaction,
  balance parsing, claim success/already-claimed/failure/expiry paths, plus a
  full settings-page check-in render test.

### Changed

- Refresh the credit balance in the background after saving a Cookie so a slow
  Breeze endpoint cannot delay the settings-saved confirmation.

## [0.1.1] - 2026-12-15

### Fixed

- Make the voice saved in the plugin the single voice used by DSH's official
  read-aloud button, manual playback, and preview.
- Prevent an older DSH voice preference or the first directory entry from
  overriding the plugin setting during synthesis.

### Changed

- Expose locale resources and the plugin icon in the package manifest.
- Add open-source packaging files: license, security policy, changelog, and
  release-ready documentation.
- Rename the package to `dsh-breeze-read-aloud` for the public release to
  avoid colliding with existing `dsh-breeze-tts` plugins. The provider id
  and the local settings directory remain `breeze-tts`.

## [0.1.0] - 2026-12-15

### Added

- Initial DSH bundle with a Breeze TTS provider, plugin settings page, voice
  browsing and preview, independent manual/automatic read-aloud switches,
  dark-theme dropdown styling, and offline tests.
