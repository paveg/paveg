<div align="center">

# Ryota Ikezawa

**Site Reliability Engineer / Platform Engineer in Japan.**<br>
I write small, well-tested libraries for [Hono](https://hono.dev) and [Playwright](https://playwright.dev), and tools for my own shell.

[Portfolio](https://www.funailog.com/en/portfolio/) · [npm](https://www.npmjs.com/~paveg) · [Projects](#projects) · [Packages](#packages)

</div>

## Projects

What I am working on now, and where each one stands.

| Project                                                               | What it does                                                                                                                         | Where it stands                                                                                                                                                              |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [hono-problem-details](https://github.com/paveg/hono-problem-details) | [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html) `problem+json` error responses for Hono, with Zod, Valibot and OpenAPI hooks | [![npm downloads](https://img.shields.io/npm/dm/hono-problem-details?label=downloads&color=0b7285)](https://www.npmjs.com/package/hono-problem-details) my most used package |
| [hono-idempotency](https://github.com/paveg/hono-idempotency)         | Stripe-style `Idempotency-Key` middleware                                                                                            | Stores for memory, Redis, Workers KV, D1 and Durable Objects                                                                                                                 |
| [hono-webhook-verify](https://github.com/paveg/hono-webhook-verify)   | Webhook signature checks                                                                                                             | Stripe, GitHub, Slack, Shopify, Twilio and custom providers                                                                                                                  |
| [blueprism](https://github.com/paveg/blueprism)                       | Thin page-object DSL for Playwright, where every element is a plain `Locator`                                                        | On npm since December 2026. About 1 to 4 µs per element access; 100% mutation score                                                                                          |
| [abx](https://github.com/paveg/abx)                                   | Fish-style abbreviations for zsh, written in Rust                                                                                    | `brew install paveg/tap/abx`. 20 to 68 µs per trigger key, +0.8 ms shell startup                                                                                             |
| [similarity-go](https://github.com/paveg/similarity-go)               | Finds duplicate and similar Go functions by comparing their ASTs                                                                     | `go install`, binaries on GitHub Releases                                                                                                                                    |
| [app-template](https://github.com/paveg/app-template)                 | Starter for Cloudflare Workers apps: D1, Google and passkey sign-in, a small design system                                           | First version in December 2026                                                                                                                                               |

Mutation testing ([Stryker](https://stryker-mutator.io)) runs in CI for the Hono packages and blueprism above, and fails below a 95% score.
abx and blueprism have documentation sites: [paveg.github.io/abx](https://paveg.github.io/abx/) and [paveg.github.io/blueprism](https://paveg.github.io/blueprism/).

## Packages

npm downloads over the last 30 days, updated daily.

<p>
<a href="https://github.com/paveg/hono-problem-details"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/oss/hono-problem-details-dark.svg"><img alt="hono-problem-details: RFC 9457 problem+json error responses" src="assets/oss/hono-problem-details-light.svg" width="380"></picture></a>
<a href="https://github.com/paveg/hono-idempotency"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/oss/hono-idempotency-dark.svg"><img alt="hono-idempotency: Stripe-style Idempotency-Key middleware" src="assets/oss/hono-idempotency-light.svg" width="380"></picture></a>
<a href="https://github.com/paveg/hono-webhook-verify"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/oss/hono-webhook-verify-dark.svg"><img alt="hono-webhook-verify: Webhook signature verification" src="assets/oss/hono-webhook-verify-light.svg" width="380"></picture></a>
<a href="https://github.com/paveg/blueprism"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/oss/blueprism-dark.svg"><img alt="blueprism: Thin page-object DSL for Playwright" src="assets/oss/blueprism-light.svg" width="380"></picture></a>
</p>

Also for Hono: [hono-cf-access](https://github.com/paveg/hono-cf-access) (country and ASN blocking, maintenance mode) and [hono-dpop](https://github.com/paveg/hono-dpop) ([RFC 9449](https://www.rfc-editor.org/rfc/rfc9449.html) DPoP proofs).

Issues and pull requests are welcome.
