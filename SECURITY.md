# Security

Hatch takes orders and card payments for small businesses, so security reports are very welcome.

## Reporting a problem

Please **don't open a public issue** for a security problem. Report it privately through GitHub instead: on this
repository's **Security** tab, choose **Report a vulnerability**. Only the maintainers see the report.

Helpful things to include: what you found, how to reproduce it, and what someone could do with it. You'll get a
reply within a few days, and we'll keep you posted until it's fixed. Please give us a reasonable time to fix it before
telling anyone else.

## Scope

The code in this repository: the kiosk, phone ordering, kitchen display, admin, Console and their APIs. Problems in a
card provider's own systems (for example Square) should go to that provider.

Please don't test against a business's live site, take real payments, or read other people's data: run Hatch
locally (`docs/setup.md`) or ask us for a test site.
