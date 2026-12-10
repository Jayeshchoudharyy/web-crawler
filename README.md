# WebQA Studio (AstroCrawler)

A modern, self-hosted **Website QA Monitoring & Automated Link Auditor** built with **Next.js 16 (App Router + TypeScript + Tailwind CSS)**, **Cheerio**, **Turso Cloud SQLite**, **Vercel Cron**, and **Gmail SMTP / Resend**.

Live Repository: `https://github.com/Jayeshchoudharyy/web-crawler`

---

## What It Checks

- **Page Loading & HTTP Errors:** Detects unreachable pages, timeouts, DNS/TLS issues, `4xx`/`5xx` HTTP errors (`400`, `401`, `403`, `404`, `408`, `429`, `500`, `502`, `503`, `504`, `505`), and Cloudflare origin errors (`520–526`).
- **Response Speed & Timeouts:** Configurable request timeout (`request_timeout_ms`, default `10000ms`) and performance warning threshold (`perf_threshold_ms`, default `3000ms`) powered by bounded `AbortSignal.timeout` + streaming body caps (`512 KB` HTML / `64 KB` link checks).
- **Payment Button Link Consistency:** Inspects payment buttons (Razorpay, Stripe, PayPal, Gumroad, Cashfree, PayU, PhonePe, or checkout/pay keywords) and verifies that all payment buttons on a page point to the same link — reporting mismatched button names and links in email alerts.
- **Same-Link Button Audit:** Checks non-payment CTA buttons for link consistency and surfaces mismatched button labels and destinations.
- **Countdown Timers & SEO/Performance Diagnostics:** Detects countdown timer widgets, broken links, missing titles/meta descriptions/H1s/alt tags, and server timing/size metrics.
- **Automated Email & Telegram Reports:** Dispatches detailed HTML + plain-text audit summaries via **Gmail SMTP (`nodemailer`)** or **Resend**, with optional Telegram alerts.

---

## Project Structure

```text
web-crawler/
├── vercel.json                        # Vercel Cron schedule (9:00 AM & 21:00 IST)
├── .env.example                       # Environment variable template
├── src/
│   ├── app/
│   │   ├── page.tsx                   # Server-rendered Dashboard entry
│   │   ├── setup/page.tsx             # Cloud setup guide (/setup)
│   │   └── api/
│   │       ├── crawl/route.ts         # Manual crawl trigger
│   │       ├── cron/crawl/route.ts    # Scheduled cron endpoint
│   │       ├── targets/               # CRUD + bulk URL import & actions
│   │       ├── lists/route.ts         # Saved link backups API
│   │       ├── runs/route.ts          # Historical runs & results API
│   │       ├── settings/route.ts      # Notification & threshold settings API
│   │       └── email/test/route.ts    # Test email endpoint
│   ├── components/
│   │   ├── CrawlerDashboard.tsx       # Main SaaS workspace shell & navigation
│   │   └── dashboard/                 # Overview, Websites, Results, Charts, SEO, Performance, Email & Settings views
│   ├── crawler/
│   │   ├── engine.ts                  # Self-contained HTTP + Cheerio crawler engine
│   │   └── cli.ts                     # CLI runner (`npm run crawl`)
│   └── lib/
│       ├── db.ts                      # Turso (libSQL) + local JSON fallback store
│       ├── email.ts                   # Gmail SMTP + Resend email builder & sender
│       ├── http-codes.ts              # HTTP & network error definitions
│       └── telegram.ts                # Optional Telegram notifications
```

---

## Twice-Daily Cloud Automation Schedule

[`vercel.json`](./vercel.json) schedules `/api/cron/crawl` **twice daily** using two once-per-day cron entries compatible with the **Vercel Hobby** plan:

| Run | Local Time (IST) | UTC Time | Cron Expression | Endpoint |
| --- | --- | --- | --- | --- |
| Morning | **09:00 AM IST** | `03:30 UTC` | `30 3 * * *` | `/api/cron/crawl?slot=morning` |
| Evening | **21:00 IST (9:00 PM)** | `15:30 UTC` | `30 15 * * *` | `/api/cron/crawl?slot=evening` |

> **Note:** Vercel evaluates cron expressions in UTC (`UTC+0`). Both `GET` and `POST` requests to `/api/cron/crawl` execute the full crawl and respect an optional `Authorization: Bearer <CRON_SECRET>` header when `CRON_SECRET` is configured.

---

## Local Development

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Create `.env.local`**
   ```bash
   cp .env.example .env.local
   ```
   Leave `TURSO_DATABASE_URL` blank to use automatic local file storage (`data/local-db.json`), or connect a Turso database.

3. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Available Scripts**
   - `npm run dev` — Start Next.js development server
   - `npm run build` — Create production build
   - `npm run start` — Start production server
   - `npm run lint` — Run ESLint checks
   - `npm run crawl` — Execute the crawler from the CLI (`src/crawler/cli.ts`)

---

## Environment Variables (`.env.example`)

| Variable | Required | Description |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | Cloud | Turso libSQL database URL (optional locally; falls back to `data/local-db.json`) |
| `TURSO_AUTH_TOKEN` | Cloud | Turso authentication token |
| `ALERT_EMAIL_TO` | Yes (for email) | Recipient email address (or configure in Dashboard Settings) |
| `ALERT_EMAIL_FROM` | Optional | Custom sender email address |
| `SMTP_HOST` / `SMTP_PORT` | SMTP | Mail server host & port (defaults to `smtp.gmail.com` / `465`) |
| `SMTP_USER` / `SMTP_PASS` | SMTP | Gmail address & 16-character Google App Password |
| `RESEND_API_KEY` | Fallback | Resend API key used if SMTP is not configured |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Optional | Bot credentials for instant Telegram alerts |
| `CRON_SECRET` | Optional | Bearer secret protecting `/api/cron/crawl` |

---

## Free Cloud Deployment (Vercel + Turso)

1. **Database ([Turso](https://turso.tech)):** Create a free SQLite database and copy `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
2. **Email Alerts (Gmail App Password or Resend):** Generate a Google App Password for `SMTP_USER` / `SMTP_PASS` (or configure `RESEND_API_KEY`).
3. **Deploy to Vercel:** Import `Jayeshchoudharyy/web-crawler` into Vercel, add the environment variables above in **Project Settings → Environment Variables**, and deploy. `vercel.json` automatically activates the `09:00 AM` & `21:00 IST` cloud runs.
