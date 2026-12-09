# WebQA Crawler — Free Twice-Daily Webpage, Button-Link, Timer & Payment Monitor

Built with **Next.js 16 + Playwright + Turso Free SQLite + GitHub Actions (2x Daily) + Free Gmail SMTP / Resend**.

## What It Checks
- **Page Loading & HTTP Codes:** `200`, `201`, `301/302`, `400`, `401`, `402`, `403`, `404`, `410`, `429`, `500`, `502`, `503`, `504`, `505`, Cloudflare `520–526`, plus DNS/SSL/Timeout errors.
- **All Buttons Same-Link Check:** Verifies whether every button on a page contains the same link. Reports the **Matched Link** if all match, or lists every **Mismatched Button Name + Link** in the email report.
- **Multiple Links Bulk Import:** Paste many URLs at once in the dashboard.
- **Timers & Payment Links:** Confirms countdown timers actively tick (not frozen/expired) and verifies HTTPS + health of Stripe/Razorpay/PayPal/checkout payment links.
- **Automated Email Reports:** Sends full HTML + plain-text reports via Gmail SMTP (`nodemailer`) or Resend.

## 100% Free Cloud Deployment (5 Minutes)
1. **Turso Database (Free):** Create a DB at `turso.tech` and copy `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`.
2. **Gmail App Password (Free):** Enable 2FA on Google and create an App Password (`SMTP_USER`, `SMTP_PASS`, `ALERT_EMAIL_TO`).
3. **GitHub Actions (Free Automation):** Push this folder to a GitHub repo and add those env vars under **Settings → Secrets and variables → Actions**. [`.github/workflows/crawl.yml`](.github/workflows/crawl.yml) runs automatically twice daily (`04:23` & `16:23` UTC).
4. **Vercel Hobby (Free Dashboard):** Import the GitHub repo in Vercel with `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` (plus optional `GITHUB_TOKEN` & `GITHUB_REPO` for remote **Run Crawl Now**).
