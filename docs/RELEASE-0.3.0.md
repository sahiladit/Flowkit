# FlowKit 0.3.0 — refined toolkit

## Changes
- Warm off-white surfaces, forest/emerald accents, updated app icons, refined typography, spacing, navigation, cards, forms, studio and responsive dark/light themes.
- Tool-first homepage with featured background remover, popular tools, search, functional workflow example and category navigation. No company or pricing pages.
- Simple tool view remains the default: drop/choose files, configure, run, download. Image input preview and checkerboard output preview, clear empty states, and improved output styling.
- New typed image node `remove-background`: automatic dominant border color or explicit hex color; adjustable tolerance and edge softness; border-connected color removal preserves enclosed foreground details; transparent PNG export. Up to 12 megapixels per image. Runs in existing workers, with existing bounded fallback. No additional dependencies, uploads, AI model or remote APIs.
- New advanced template: Transparent product image pack (original transparent output and resized transparent thumbnail bundled into ZIP).
- 102 registered nodes (95 processing utilities and 7 input/output), 33 templates.

## Verification
- `npm run lint`, `npm run typecheck`, `npm run build`: passed.
- `npm run test`: 61/61 passed, including 7 background remover tests covering pixel alpha, explicit/automatic color, disconnected foreground, soft edges, existing transparency, resource bounds and registry/template wiring.
- `npm run test:e2e`: attempted; Chromium blocked navigation with `net::ERR_BLOCKED_BY_ADMINISTRATOR` before any browser assertions. Added an actual downloaded-PNG alpha check to the suite. Visual rendering, responsive behavior and browser image export still require local verification. No screenshots are claimed.
- Existing CSP remains strict; no `unsafe-eval` or external scripts introduced.

## Limitations
Color removal is not AI subject segmentation. Works best on plain/near-solid backgrounds with contrast. Similar-colored foreground touching the border can be removed; enclosed background areas may remain; complex backgrounds, hair and fine detail are not reliably segmented. Transparency is preserved where possible. Animated images are reduced to still frames. Existing PDF editing and media transcoding remain omitted.

## Local run and deployment check
Use Node.js 22+. Extract into a new directory, then `npm run preview` (compiled `dist/` included) and visit http://localhost:4173. To rebuild: `npm install && npm run build`. For local browser testing follow README and run `npm run test:e2e`. Check background removal on real images, themes, mobile and PWA offline behavior before deployment. Deploy `dist/` to an HTTPS static host; existing Netlify, Vercel and GitHub Pages configuration retained. Back up local workflows first. A different origin/port uses different local storage. Existing schema remains version 1.
