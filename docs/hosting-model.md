# Hosting model

Hatch is **open source (AGPL-3.0)**, and there is a **paid hosted service** for trucks that want it run for them.

## Why AGPL-3.0
- **MIT:** anyone could run a paid hosted copy without sharing anything back. Rejected.
- **FSL (Functional Source License):** stronger protection, but not open source. Rejected for now.
- **AGPL-3.0:** genuinely open source, and anyone who runs a modified Hatch as a network service must publish
  their changes. That keeps the project open and discourages closed resold copies.

## What the hosted service offers
- Onboarding: account setup, Square connection, menu import.
- A pre-configured hardware bundle: receipt printer, 4G router and SIM, tablets.
- Updates, backups and support.
- No Cloudflare or Square developer setup for the truck.

## Self-hosting
- Bring your own Cloudflare account and your own Square developer application (OAuth credentials, webhooks,
  Apple Pay domain verification).
- The `billing` plugin (platform fees and monthly minimum) is **off by default**, so a self-hosted install charges
  nothing. See `docs/plugins.md`.
- Community support only, through GitHub issues. No guaranteed response.
- A self-hosting guide will be written once the app is scaffolded.

## Name
"Hatch" is a common word. If the hosted service becomes a real business, register the name as a trademark: the
code can be forked, the name can't.
