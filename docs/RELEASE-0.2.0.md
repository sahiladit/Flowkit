# FlowKit 0.2.0

An expanded personal automation tool, not a company site. The source archive retains the original workflow schema, database name, privacy-first worker architecture, static hosting configuration and PWA shell.

## New in this release
- 22 additional processing nodes, 101 registered nodes total (94 processing nodes and 7 input/output nodes).
- 18 additional templates, 32 total; 16 marked advanced, with actual fan-out and fan-in graph links where useful.
- Refined home page, interactive example entry point, tool category shortcuts, more legible editor controls, responsive light/dark design, and searchable template and tool libraries with filters.
- No new third-party packages, backend or accounts.

## Advanced workflows
- Website asset pipeline: image and thumbnail branches, a SHA-256 manifest and ZIP.
- Private photo export: re-encoding, resize, JPEG conversion and manifest. Not a guarantee of removal of all identifiable information.
- Content creator bundle: watermarked images and smaller previews.
- Verified file archive: content deduplication, manifest, ZIP and duplicate report.
- Small vs large file sorter; image and document organizer: independent output ZIPs.
- Compressed backup pack: Gzip files with manifest.
- Dataset audit and cleanup: merge matching-header CSVs, remove blank/duplicate rows, statistics, CSV-safe output.
- Spreadsheet sharing pack: configure the columns to remove; this is not full anonymization.
- Contact list cleaner: requires an `email` header, or choose a different key in the inspector.
- Large CSV batch export: chunks with repeated headers.
- Category breakdown: configure the grouping header (default `category`).
- JSON developer bundle: paste a JSON array to get formatted JSON, minified JSON and NDJSON.
- Log records to CSV: paste newline-delimited JSON objects.
- Research link and email extractor: local regex-based extraction, not exhaustive validation.
- Document scan cleanup: images to grayscale PDF, no OCR.

Checksum manifests require unique case-insensitive filenames and reserve `manifest.csv`; use the rename tools to resolve collisions. Gzip decompression limits output to 64 MiB per file and 128 MiB overall. Formula-prefix neutralization alters leading formula-like strings, including negative numbers, and is not a guarantee against every spreadsheet behavior.

## Verification
47 Node.js automated tests pass; all 32 template graphs validate. Tests check real text/data transformations, branches, ZIP contents, Gzip roundtrips, checksums and error handling. Typecheck, lint and build pass. Chromium navigation was attempted again but blocked by administrator policy. Browser image transforms, visual rendering, mobile and offline behavior require local verification. Existing-PDF editing and audio/video transcoding remain omitted. No production certification is claimed.

## Run
With Node 22+, `npm run preview` starts the included build on http://localhost:4173. For source development, `npm install` then `npm run dev`. For checks: `npm run lint`, `npm run typecheck`, `npm run test`, and `npm run test:e2e` (see README for browser test prerequisites).

For an update from 0.1.0, back up workflows via Settings, stop the old server, then start this version at the same origin. Existing IndexedDB data is expected to remain compatible (schema unchanged), but upgrade persistence has not been verified in a real browser here.
