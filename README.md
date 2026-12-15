<div align="center">

# Ryota Ikezawa

[![GitHub followers](https://img.shields.io/github/followers/paveg?label=Follow%20%40paveg&logo=github&color=24292f)](https://github.com/paveg)
[![X](https://img.shields.io/badge/Follow-%40paveg__-000000?logo=x&logoColor=white)](https://x.com/paveg_)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-xpav-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/xpav/)
[![Blog](https://img.shields.io/badge/Blog-funailog.com-0b7285)](https://www.funailog.com)

**SRE Tech Lead at [freee](https://github.com/freee), in Japan.**<br>
I write small, well-tested libraries for [Hono](https://hono.dev), plus a few tools I use myself.

Author of **[hono-problem-details](https://github.com/paveg/hono-problem-details)**, RFC 9457 errors for Hono:<br>
[![npm downloads](https://img.shields.io/npm/dm/hono-problem-details?label=npm%20downloads&color=0b7285)](https://www.npmjs.com/package/hono-problem-details) [![GitHub stars](https://img.shields.io/github/stars/paveg/hono-problem-details?style=flat&color=0b7285)](https://github.com/paveg/hono-problem-details/stargazers)

[Portfolio](https://www.funailog.com/en/portfolio/) · [Blog](https://www.funailog.com) · [npm](https://www.npmjs.com/~paveg) · [Tuck](#tuck) · [Hono middleware](#hono-middleware) · [Other projects](#other-projects)

</div>

## About

- SRE tech lead on the Developer Experience team at [freee K.K.](https://github.com/freee), working on the internal platform: Kubernetes (EKS), Istio, Karpenter and CI/CD.
- At freee since 2015, as software engineer, tech lead, engineering manager and architect. Details are in my [portfolio](https://www.funailog.com/en/portfolio/).
- I mostly write Go, TypeScript and Ruby.
- Blog: [funailog.com](https://www.funailog.com) · X: [@paveg_](https://x.com/paveg_) · LinkedIn: [xpav](https://www.linkedin.com/in/xpav/)

## Tuck

**[Tuck](https://gettuck.app)** is a read-it-later app I build and run: save an article, and it gives you clean text and a short summary.
The web app has extensions for [Chrome](https://chromewebstore.google.com/detail/akfapdhaonebdjacjolcnhjbjcjmknjg), [Firefox](https://addons.mozilla.org/firefox/addon/tuck/) and [Safari](https://apps.apple.com/jp/app/tuck/id6757695682?l=en-US&mt=12), works in English and Japanese, and has a free plan.
It runs on Cloudflare Workers with Hono, D1, Queues and Vectorize, and has shipped 1.0 through 1.33 since January 2026.

## Hono middleware

Cards show stars and npm downloads over the last 30 days, updated daily.

<p>
<a href="https://github.com/paveg/hono-problem-details"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/oss/hono-problem-details-dark.svg"><img alt="hono-problem-details: RFC 9457 problem+json error responses" src="assets/oss/hono-problem-details-light.svg" width="380"></picture></a>
<a href="https://github.com/paveg/hono-idempotency"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/oss/hono-idempotency-dark.svg"><img alt="hono-idempotency: Stripe-style Idempotency-Key middleware" src="assets/oss/hono-idempotency-light.svg" width="380"></picture></a>
<a href="https://github.com/paveg/hono-webhook-verify"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/oss/hono-webhook-verify-dark.svg"><img alt="hono-webhook-verify: Webhook signature verification" src="assets/oss/hono-webhook-verify-light.svg" width="380"></picture></a>
<a href="https://github.com/paveg/hono-cf-access"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/oss/hono-cf-access-dark.svg"><img alt="hono-cf-access: Country / ASN blocking and maintenance mode" src="assets/oss/hono-cf-access-light.svg" width="380"></picture></a>
</p>

Also: [hono-dpop](https://github.com/paveg/hono-dpop), [RFC 9449](https://www.rfc-editor.org/rfc/rfc9449.html) DPoP proof verification for resource servers.

All five run mutation testing in CI with [mutator](https://github.com/mizchi/mutator) and fail below a 95% score; blueprism does the same with [Stryker](https://stryker-mutator.io).

## Other projects

| Project                                                 | What it does                                                                               | Where it stands                                                                     |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| [blueprism](https://github.com/paveg/blueprism)         | Thin page-object DSL for Playwright, where every element is a plain `Locator`              | On npm since December 2026. About 1 to 4 µs per element access; 100% mutation score |
| [abx](https://github.com/paveg/abx)                     | Fish-style abbreviations for zsh, written in Rust                                          | `brew install paveg/tap/abx`. 20 to 68 µs per trigger key, +0.8 ms shell startup    |
| [similarity-go](https://github.com/paveg/similarity-go) | Finds duplicate and similar Go functions by comparing their ASTs                           | `go install`, binaries on GitHub Releases                                           |
| [app-template](https://github.com/paveg/app-template)   | Starter for Cloudflare Workers apps: D1, Google and passkey sign-in, a small design system | First version in December 2026                                                      |

abx and blueprism have documentation sites: [paveg.github.io/abx](https://paveg.github.io/abx/) and [paveg.github.io/blueprism](https://paveg.github.io/blueprism/).

Issues and pull requests are welcome.
