# Freelance Quote & Scope Calculator

Static web app for freelancers: price a job, put the scope in writing, and get an invoice plus three overdue reminders. No build step, no dependencies, no server calls.

- `index.html` — the app
- `assets/quote.css`, `assets/quote.js` — styles and the calculation/document engine
- `../quote_check.py` — headless Chrome checks (36 items): totals, documents, copy, print, 320–1440px widths

Open `index.html` over HTTP (GitHub Pages) — asset paths are relative, so `file://` works too.

## What it computes

`base → rush(percent) → + expenses → subtotal → + tax(percent) → total → deposit(percent) / balance`.
Extra revision price = effective hourly (base ÷ hours) × hours per revision.
Late fee shown = balance × monthly rate.

## Legal boundary

Writing and pricing aid only, not legal advice. Late-payment interest is worded as "your rate or the maximum the law allows, whichever is lower" because courts commonly reduce it. The site stores nothing and sends nothing.

Tested by `python3 work/venture/quote_check.py` (Playwright + headless Chromium).
