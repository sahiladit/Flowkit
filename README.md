# FlowKit

**Make anything flow.** A local-first visual automation workspace for images, text, data and files. No account, backend, paid API or analytics. The included static build can be served immediately with Node.js.

**Release:** 0.3.0 — refined visual identity, image previews and local background removal, not a production-certified release. Browser E2E verification was blocked in the delivery environment. See [release notes](docs/RELEASE-0.3.0.md) and [verification and limitations](docs/IMPLEMENTATION.md).

## Start on macOS, Windows or Linux

Install Node.js 22 or newer, then extract the project and open a terminal in `FlowKit`.

```sh
npm install
npm run dev
```

Open **http://localhost:4173** or **http://127.0.0.1:4173**. `dev` compiles TypeScript and starts a static development server; rerun it after changing sources (no hot-module replacement). `PORT` can be set in the environment. Do not open `dist/index.html` directly via `file://`; workers, service workers, and cryptography need a supported origin.

To try the included prebuilt application without installing any npm packages:

```sh
npm run preview
```

This uses only Node.js built-ins. The only build dependency is TypeScript 5.8.3; the project has no third-party runtime packages.

## Using FlowKit

- **Home:** create or import a workflow, open a template, browse recent workflows or launch a quick tool.
- **Studio:** click or drag tools from the library. Adding a compatible tool after a single-output node connects it automatically. For manual connections, click an output port followed by an input port, or use the selected node's inspector. Invalid and cyclic connections are rejected. Remove edges from the inspector. Shift-click nodes to multi-select. Pan on the blank canvas and zoom with the wheel or controls; use Fit or Auto layout when needed. The Steps toggle provides a non-canvas editor; phones use the step editor automatically.
- **Execution:** add runtime text and/or choose files in the bottom panel, then Run workflow. Status and timing are derived from actual worker execution. Stop terminates active workers. Download individual outputs or a ZIP. Preview text, CSV and images; other binary files can be downloaded. File contents and runtime text aren't included in workflow exports. To retry, rerun the workflow after correcting an error.
- **My workflows:** autosave, search, sort, rename, duplicate, favorite, export or delete. Quick tools are temporary unless you explicitly save them. Input contents do not survive refresh.
- **Settings:** appearance, concurrency, stop-on-error, download preference, local data backup/import, storage estimates and clearing data.

Try **Image optimizer**: choose a PNG/JPEG, set the Resize width/height, run, then download the ZIP containing WebP outputs. Or try **Text cleanup pipeline** with duplicate and blank lines.

## Tool catalog

102 registered node definitions (95 processing/utility operations and 7 input/output nodes). See `src/nodes.ts` for authoritative definitions and [node development](docs/NODES.md) for extension details.

| Category | Nodes | Examples |
|---|---:|---|
| Input | 5 | Files, images, text, CSV, JSON |
| Output | 2 | Download, inspect |
| Image | 18 | Resize, crop, rotate, flip, WebP/JPEG/PNG conversion, compression, target size, metadata re-encode, watermark, filters, thumbnails, dimensions, Base64 |
| Text | 30 | Case, whitespace, line sorting/deduplication, literal and regex replacement, word/character counts, Base64, URL encoding, slug, JSON, text file, safe Markdown subset |
| Data | 23 | CSV/TSV/JSON conversion, columns, rows, merge, numeric aggregation, statistics |
| File | 15 | ZIP create/extract, renaming, filters, file info, SHA-256, duplicate routing |
| PDF | 1 | Images to PDF (JPEG-encoded pages) |
| Logic | 7 | Conditional route, limit, sort, pass/merge, delay |

Thirty-two templates are included, including 16 marked Advanced. Search and filter by category or difficulty. See [release notes](docs/RELEASE-0.2.0.md) for examples. Existing-PDF editing and media transcoding are deliberately omitted because dependencies and browser verification were unavailable. See the implementation report for the complete limitations.

## Architecture

Strict TypeScript and native DOM/SVG/CSS. An independent directed acyclic graph engine validates and orders typed ports, schedules up to four concurrent nodes, and dispatches actual processors to module workers. IndexedDB stores workflows, preferences and metadata-only run history. A service worker precaches a content-versioned application shell and local processing modules. The server is only a static file server; no processing occurs there. See [architecture](docs/ARCHITECTURE.md).

## Workflow format and privacy

`.flowkit.json` contains `schemaVersion`, `id`, `name`, `description`, `nodes` (IDs, types, config, x/y), `edges` (from/out/to/in), `createdAt`, `modifiedAt` and `favorite`. Only schema 1 is accepted. Imported configuration keys and parameters are allowlisted; file content and runtime text are excluded. Node configuration values such as watermark text, replacement strings and workflow titles can themselves be sensitive: inspect exports before sharing.

All processors are local. No third-party scripts, remote fonts, trackers or upload endpoints are included. Initial static asset loading and update checks use the hosting origin. Hosting providers may log ordinary page requests. The origin's browser storage is not encrypted by FlowKit. A compromised browser, extension or hosting origin can still access data; this is not a secure sandbox for untrusted documents. Avoid processing highly sensitive or malicious files until independently reviewed.

## Browser compatibility and offline

Modern Chromium is the primary target; Firefox and Safari are not verified. `OffscreenCanvas`, `createImageBitmap`, Web Crypto, module workers, IndexedDB and service workers must be available for the corresponding features. Image format and filter support vary; unsupported encoders/filters report errors. HTTPS or localhost is required for secure-context APIs. Install via your browser's PWA controls when available. After the first successful cache install, all included static processing modules are intended to be available offline. Offline verification is included in the E2E suite but was blocked here.

Limits: 100 workflow nodes, 500 connections, 100 input files, 128 MiB aggregate input and per-node output, 256 MiB retained output budget, 40 MP decoded/output raster images, 16 MiB UTF-8 text, 100,000 CSV rows, 1,000 ZIP entries, 128 MiB expanded archive with per-entry and expansion-ratio limits. Worker timeouts: 120 seconds per node, 3 seconds for regex. Decoding and intermediate allocations can exceed these limits before validation; avoid large/untrusted files. ZIP export uses stored entries, not compression, and folder paths are flattened on extraction. CSV values are preserved as strings; opening an exported CSV in spreadsheet software can trigger formula interpretation if input contains formula-like cells.

## Build and tests

```sh
npm run lint       # TypeScript diagnostics plus unused symbols/parameters
npm run typecheck
npm run test       # Builds and runs Node's built-in test runner
npm run build
npm run preview
```

The browser suite is a separate development-only harness. Install Python 3 and run:

```sh
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
npm run test:e2e
```

On Linux, set `CHROMIUM_PATH` to a system Chromium executable if necessary. The app runtime does **not** need Python. Browser tests check actual download contents, image dimensions, PDF structure, persistence, offline use and mobile layout. The packaged report records what actually passed in the delivery environment.

## Deploy

Run `npm run build`, then upload the **contents of `dist/`** to any HTTPS static host. Alternatively deploy the included dist directly. Routing uses URL fragments and does not require server rewrites. Keep assets and the service worker on the same origin and base path.

- **Cloudflare Pages:** build `npm run build`, output `dist`, Node 22+. `_headers` is included in the output.
- **Netlify:** included `netlify.toml`; set Node 22 or use the environment configuration in the file.
- **Vercel:** included `vercel.json`; choose Other framework and Node 22+.
- **GitHub Pages:** upload `dist/` as Pages artifact, or use the included Actions workflow. Relative assets support repository subpaths.

Use HTTPS. Keep `sw.js` uncached or revalidated. Host CSP headers can reinforce the meta CSP in `index.html`. Inspect the deployment host's request logging and security settings separately.

## Contribute and license

Add nodes using the registry, validate their configurations, provide tests for actual output, and run all checks. Use small, reviewable changes; avoid external network requests in processors. Do not commit private fixtures or `node_modules`.

Original source is MIT licensed. TypeScript is Apache-2.0 and is a development-only dependency. Optional test tools have separate licenses; see `THIRD_PARTY.md`.

### Background remover
Choose an image in Quick tools → Background remover, select `auto` or a hex color, adjust tolerance and softness, then run. The output is a transparent PNG; both the original and result are previewed locally. Best for uniform backgrounds and product images. This is border-connected color segmentation, not a semantic AI model; complex scenery, hair and similar foreground/background colors may require another tool. The limit is 12 megapixels per image. A batch transparent product image pack template is included.
