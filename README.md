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
