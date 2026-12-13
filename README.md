# ivdni-visual-code-engine

[中文](README.zh-CN.md) · [Architecture / 技术架构](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Release notes](RELEASE_NOTES.md) · [Audit](OPEN_SOURCE_AUDIT.md)

Development-time JSX instrumentation maps Chromium selections to controlled React/TypeScript/CSS fixture source, previews patches and supports hash-checked apply/revert.

## Install and run

Requires Node.js 22.12+ and npm; no IVDNI main repository or private services required.

```sh
git clone https://github.com/galokme/ivdni-visual-code-engine.git
cd ivdni-visual-code-engine
npm ci
npm run build
npx playwright install chromium
npm run demo
```

The demo starts its own server on port 4173, modifies the bundled fixture, then reverts it. Keep the fixture unchanged and stop any existing server on that port. Results are generated under `evidence/`. To explore the fixture only, run `npm run dev` and open http://127.0.0.1:4173.

## Scope and limitations

Controlled fixtures only. CSS selectors and shared component edits can affect multiple instances. The current main implementation includes basic symlink rejection but does not provide production-grade race protection, concurrent editing, recovery, arbitrary-site mapping or an approval UI. See SECURITY.md. The recording script is an illustrative walkthrough, not acceptance evidence.

## License and release status

Project-owned code: [MIT](LICENSE). Third-party packages and fonts keep their
original licenses; the root MIT license does not replace them.
Version 0.1.0 is prepared; publication is blocked until server-side history clearance.
`private: true` intentionally prevents accidental npm publication.
