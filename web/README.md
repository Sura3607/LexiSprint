# LexiSprint Frontend (PWA)

> **Status:** UI Design System is **approved (Style 01: iOS 26 Pure Capsule Glass)**. Ready to scaffold frontend components into `web/` and build to `web/dist/`.

Before scaffolding the frontend framework or visual components, review:
- [specs/00-product-spec.md](../specs/00-product-spec.md)
- [specs/03-api-contract.md](../specs/03-api-contract.md)
- [specs/04-ui-design-brief.md](../specs/04-ui-design-brief.md)

## Target Devices & PWA Requirements
- Desktop Web, iPhone 12 Pro Max (iOS Safari PWA), iPad (iPadOS Safari PWA)
- 100% tap-only learning flow
- `viewport-fit=cover` + `env(safe-area-inset-*)` support
- Web Speech API (`window.speechSynthesis`) pronunciation helper
- Build output goes into `web/dist/` so `web/embed.go` bundles it into the Go binary
