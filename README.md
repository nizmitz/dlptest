# dlptest

Upload/download test site for Chrome Enterprise DLP (Data Controls), served at
`https://dlptest.nizmitz.com`.

Four stations:

1. **Upload**: a classic multipart form plus a drag-and-drop `fetch()` upload, limit 20 MB.
2. **Download**: each sample served four ways (plain link, `download` attribute,
   `Content-Disposition: attachment`, fetch to blob), since Chrome hooks them differently.
3. **Confidential content**: bait for watermark, screenshot, print and clipboard rules.
4. **Paste**: reports clipboard payload types; pasted images are uploaded.

All "confidential" values are public test numbers: Visa/Mastercard test cards, SSA example
SSNs, and the example IBAN.

## How it runs

A Cloudflare Worker (`src/index.ts`) on the free plan:

- Sample files in `files/` are bundled into the Worker as binary modules (see `rules` in
  `wrangler.jsonc`).
- Uploads go to R2 bucket `dlptest-uploads`. A bucket lifecycle rule expires them after 1 day,
  and the Worker also hides and refuses anything older than 24 h, because lifecycle deletion
  can lag.
- `src/page.html` is the page; `src/lib.ts` renders it and HTML-escapes upload names.
- `*.workers.dev` is disabled because some Indonesian ISPs block it; the custom domain is the
  only URL.

The original version was a static Go binary on a droplet; see the first commit.

## Develop

```sh
npm ci
npm test            # unit tests (sanitize, escaping, rendering)
npm run typecheck
npm run dev         # local Worker + local R2 on http://localhost:8787
```

## Deploy

Push to `main` runs `.github/workflows/deploy.yml` in the `production` environment, which needs:

- secret `CLOUDFLARE_API_TOKEN`: Workers Scripts Edit, Workers R2 Storage Edit; Zone
  `nizmitz.com`: Workers Routes Edit, DNS Edit
- variable `CLOUDFLARE_ACCOUNT_ID`

Manual: `npx wrangler login && npm run deploy`.

One-time bucket setup (already done):

```sh
npx wrangler r2 bucket create dlptest-uploads --location apac
npx wrangler r2 bucket lifecycle add dlptest-uploads expire-after-1-day --expire-days 1
```
