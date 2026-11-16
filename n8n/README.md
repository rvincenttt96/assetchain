# RwaStocks SEO workflows

Three importable n8n workflows. They do not require n8n Telegram credentials — paste the bot token into the **Config** node, then activate.

The live app already sends the same Friday digest and monthly audit from Express, so SEO monitoring runs even if n8n is offline.

## Files

| File | Schedule (Asia/Tehran) | What it does |
| --- | --- | --- |
| `rwastocks-seo-daily-health.json` | Every day 08:00 | Probes public URLs. Telegram only if a page is still a thin SPA shell or HTTP fails. |
| `rwastocks-seo-friday-digest.json` | Friday 10:00 | Full indexability digest for the ops group. |
| `rwastocks-seo-monthly-audit.json` | 1st of month 09:00 | Title, canonical, JSON-LD, og:image, robots, sitemap, and noindex checks. |

## Import

1. Open n8n → **Workflows** → **Import from File**.
2. Import all three JSON files.
3. Open each workflow → **Config** node.
4. Set `telegramBotToken` to the RwaStocks bot token. Leave `telegramChatId` as `-1003979770367` unless the ops group changes.
5. Save and **Activate**.

Timezone is already `Asia/Tehran` on every workflow.

## Endpoints the workflows expect

- `https://rwastocks.online/robots.txt`
- `https://rwastocks.online/sitemap.xml`
- `https://rwastocks.online/api/seo/status`
- `/` `/market` `/about` `/contact`
- `/stocks/fars` `/stocks/narenj` `/stocks/shtran` `/stocks/shasta` `/stocks/fmeli`
