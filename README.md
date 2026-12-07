# Naw Downloader — Backend skeleton (alpha)

Vietnamese iOS Shortcuts media downloader project. This **is not yet a functional media downloader**. It provides a minimal, dependency-free HTTP service with strict supported-domain recognition and an explicit `501 EXTRACTOR_NOT_CONFIGURED` response. It does not promise to remove watermarks, access private posts, or download protected content.

## Endpoints

- `GET /health` — basic health check.
- `GET /api/capabilities` — planned capabilities (`downloadReady:false`).
- `POST /api/resolve` with JSON `{ "url": "https://www.tiktok.com/..." }` — validates platform but intentionally fails safely until real extractors are integrated and tested.

## Run and test

Requires Node.js 20+. Run `npm test` and `npm start`. Deploy on Render using the **Free** Node web-service plan, build command `npm install`, start command `npm start`. No secrets are required at this stage.

## Security and privacy

Never send a social-media password or cookie to the backend. Do not publish API tokens to the repository. No URL is fetched by this initial implementation (prevents SSRF from supplied URLs). Endpoints have no CORS header. Future extractors must implement provider-specific validation, content limits, safe redirects, and no-watermark proof, with explicit failures when unavailable.

## Limitations

An iPhone shortcut has not yet been created, signed, or tested. Thumbnails, multiple-photo selection, high-quality video extraction, transcoding and watermark-free downloading require additional implementations. Free hosting and upstream platform rules may restrict availability.

## Preview API (0.2.0)

`POST /api/inspect` with `{"url":"https://www.tiktok.com/@example/video/123"}` runs metadata-only inspection using yt-dlp. It returns preview items, tentative media type and maximum reported height when available; it does **not** download media, make download links available, or claim any preview is watermark-free. Other platforms currently return `INSPECTOR_NOT_CONFIGURED`.

Caution: upstream may block Render IPs, return 403 or change APIs. The no-watermark invariant remains enforced by explicitly returning `downloadReady:false`. Real extraction, content authorization, safer network isolation and iOS photo preview still need engineering and actual platform tests.
