# Changelog

All notable changes to this project are documented here. The project follows
[Semantic Versioning](https://semver.org/).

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
