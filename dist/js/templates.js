import { newWorkflow } from './types.js';
import { makeNode, connect } from './engine.js';
import { registry } from './nodes.js';
export const templates = [
    { name: 'Image optimizer', category: 'Image', description: 'Resize images, encode WebP and bundle the results.', steps: ['images', 'resize', 'compress', 'zip'] },
    { name: 'Social media images', category: 'Image', description: 'Fit images within 1080 × 1080 and export JPEG.', steps: ['images', ['resize', { width: 1080, height: 1080 }], ['convert', { format: 'image/jpeg' }], 'zip'] },
    { name: 'Website image converter', category: 'Image', description: 'Convert raster images to web-ready WebP.', steps: ['images', 'convert', 'zip'] },
    { name: 'Privacy-friendly sharing', category: 'Image', description: 'Re-encode images to remove source metadata, then rename.', steps: ['images', 'metadata', 'sequence', 'zip'] },
    { name: 'Batch watermarking', category: 'Image', description: 'Add your text watermark to every image.', steps: ['images', 'watermark', 'zip'] },
    { name: 'Images to PDF', category: 'PDF', description: 'Combine raster images into a single PDF, one image per page.', steps: ['images', 'images-pdf'] },
    { name: 'Application document preparation', category: 'PDF', description: 'Resize document scans and create a combined PDF.', steps: ['images', ['resize', { width: 1600, height: 2000 }], 'images-pdf'] },
    { name: 'CSV data cleaner', category: 'Data', description: 'Remove blank and duplicate rows from a CSV file.', steps: ['files', 'parse-csv', 'empty-rows', 'unique-rows', 'table-csv'] },
    { name: 'JSON to CSV converter', category: 'Data', description: 'Paste an array of JSON objects and export CSV.', steps: ['json', 'json-csv'] },
    { name: 'Duplicate file detector', category: 'File', description: 'Identify identical files using SHA-256. Inspect both result branches.', steps: ['files', 'duplicates'] },
    { name: 'Batch file renamer', category: 'File', description: 'Rename a batch sequentially and export ZIP.', steps: ['files', 'sequence', 'zip'] },
    { name: 'Text cleanup pipeline', category: 'Text', description: 'Trim text, remove empty and duplicate lines.', steps: ['text', 'trim', 'empty-lines', 'unique-lines'] },
    { name: 'File checksum report', category: 'File', description: 'Calculate SHA-256 hashes for your selected files.', steps: ['files', 'hash', 'zip'] },
    { name: 'Thumbnail pack', category: 'Image', description: 'Generate 320px thumbnails and download a ZIP.', steps: ['images', 'thumb', 'zip'] },
    { name: 'Website asset pipeline', category: 'Image', advanced: true, description: 'Generate compressed hero images and thumbnails, plus a checksum manifest, in one ZIP.', steps: ['images', ['resize', { width: 1920, height: 1080 }], ['compress', { format: 'image/webp', quality: 82 }], ['prefix', { value: 'hero-' }], ['thumb', { width: 360, height: 360 }], ['convert', { format: 'image/webp', quality: 75 }], ['prefix', { value: 'thumb-' }], 'checksum-manifest', ['zip', { name: 'website-assets.zip' }]], links: [[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [5, 6], [3, 7], [6, 7], [3, 8], [6, 8], [7, 8]] },
    { name: 'Private photo export', category: 'Image', advanced: true, description: 'Strip source metadata, resize, rename and include an integrity manifest.', steps: ['images', 'metadata', ['resize', { width: 1600, height: 1600 }], ['convert', { format: 'image/jpeg', quality: 85 }], ['sequence', { prefix: 'photo-' }], 'checksum-manifest', ['zip', { name: 'private-photos.zip' }]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [4, 6], [5, 6]] },
    { name: 'Content creator bundle', category: 'Image', advanced: true, description: 'Produce a watermarked full-size set and smaller preview copies.', steps: ['images', ['resize', { width: 1920, height: 1920 }], ['watermark', { text: '© My work' }], ['prefix', { value: 'full-' }], ['thumb', { width: 480, height: 480 }], ['prefix', { value: 'preview-' }], ['zip', { name: 'creator-bundle.zip' }]], links: [[0, 1], [1, 2], [2, 3], [2, 4], [4, 5], [3, 6], [5, 6]] },
    { name: 'Verified file archive', category: 'File', advanced: true, description: 'Deduplicate files, create a SHA-256 manifest for unique files, and package originals with it.', steps: ['files', 'duplicates', 'checksum-manifest', ['zip', { name: 'verified-archive.zip' }], 'file-info'], links: [[0, 1], [1, 2, 'unique'], [1, 3, 'unique'], [2, 3], [1, 4, 'duplicates']] },
    { name: 'Small vs large file sorter', category: 'File', advanced: true, description: 'Create separate ZIP archives for files at most 1 MiB and larger files.', steps: ['files', 'route-size', ['zip', { name: 'small-files.zip' }], ['zip', { name: 'large-files.zip' }]], links: [[0, 1], [1, 2, 'small'], [1, 3, 'large']] },
    { name: 'Image and document organizer', category: 'File', advanced: true, description: 'Separate common image extensions from other files into two archives.', steps: ['files', 'route-extension', ['zip', { name: 'images.zip' }], ['zip', { name: 'other-files.zip' }]], links: [[0, 1], [1, 2, 'match'], [1, 3, 'other']] },
    { name: 'Compressed backup pack', category: 'File', advanced: true, description: 'Gzip each file, create a checksum manifest of the compressed files, and bundle them.', steps: ['files', 'gzip', 'checksum-manifest', ['zip', { name: 'compressed-backup.zip' }]], links: [[0, 1], [1, 2], [1, 3], [2, 3]] },
    { name: 'Dataset audit and cleanup', category: 'Data', advanced: true, description: 'Merge matching CSVs, clean rows, export cleaned data and dataset statistics together.', steps: ['files', 'parse-csv', 'merge-tables', 'trim-cells', 'empty-rows', 'unique-rows', 'stats', 'csv-safe', ['zip', { name: 'data-audit.zip' }]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [5, 7], [6, 8], [7, 8]] },
    { name: 'Spreadsheet sharing pack', category: 'Data', advanced: true, description: 'Remove a configurable column (default: email), deduplicate, and neutralize common formula prefixes. Not anonymization.', steps: ['files', 'parse-csv', ['drop-columns', { columns: 'email' }], 'trim-cells', 'unique-rows', 'csv-safe', 'table-csv'] },
    { name: 'Contact list cleaner', category: 'Data', advanced: true, description: 'For CSVs with an email header: trim cells, remove duplicates by email, and export a cleaned list.', steps: ['files', 'parse-csv', 'trim-cells', 'empty-rows', ['dedupe-key', { column: 'email' }], ['sort-rows', { column: 'email' }], 'csv-safe', 'table-csv'] },
    { name: 'Large CSV batch export', category: 'Data', advanced: true, description: 'Clean and split CSVs into 1,000-row chunks, each with the original header.', steps: ['files', 'parse-csv', 'trim-cells', 'empty-rows', 'csv-safe', 'split-table', ['zip', { name: 'csv-batches.zip' }]] },
    { name: 'Category breakdown', category: 'Data', advanced: true, description: 'Count rows by a configurable category header and export the summary.', steps: ['files', 'parse-csv', 'trim-cells', 'group-count', 'csv-safe', 'table-csv'] },
    { name: 'JSON developer bundle', category: 'Data', advanced: true, description: 'Create formatted, key-sorted JSON, a minified version and NDJSON from an array.', steps: ['json', 'json-sort', ['text-file', { name: 'formatted.json' }], 'json-min', ['text-file', { name: 'compact.json' }], 'json-ndjson', ['zip', { name: 'json-bundle.zip' }]], links: [[0, 1], [1, 2], [0, 3], [3, 4], [0, 5], [2, 6], [4, 6], [5, 6]] },
    { name: 'Log records to CSV', category: 'Data', advanced: true, description: 'Paste newline-delimited JSON objects and export a CSV with formula prefixes neutralized.', steps: ['text', 'ndjson-json', 'json-csv', 'parse-csv', 'csv-safe', 'table-csv'] },
    { name: 'Research link and email extractor', category: 'Text', advanced: true, description: 'Extract unique web URLs and email addresses into separate text files, bundled locally.', steps: ['text', 'extract-urls', ['text-file', { name: 'links.txt' }], 'extract-emails', ['text-file', { name: 'emails.txt' }], ['zip', { name: 'research-extract.zip' }]], links: [[0, 1], [1, 2], [0, 3], [3, 4], [2, 5], [4, 5]] },
    { name: 'Clean notes to HTML', category: 'Text', description: 'Normalize Unicode, trim each line, and turn basic Markdown into safe escaped HTML.', steps: ['text', 'normalize-unicode', 'trim-lines', 'markdown-html'] },
    { name: 'Gzip unpacker', category: 'File', description: 'Decompress selected Gzip files and bundle the extracted contents.', steps: ['files', 'gunzip', ['zip', { name: 'extracted.zip' }]] },
    { name: 'Document scan cleanup', category: 'PDF', advanced: true, description: 'Resize, grayscale and enhance contrast on scans before creating a PDF.', steps: ['images', ['resize', { width: 1600, height: 2200 }], 'grayscale', ['contrast', { amount: 125 }], 'images-pdf'] },
    { name: 'Transparent product image pack', category: 'Image', advanced: true, description: 'Remove plain backgrounds, make transparent thumbnails and export both sizes in one ZIP.', steps: ['images', 'remove-background', ['resize', { width: 320, height: 320 }], ['rename', { name: 'thumbnail' }], ['zip', { name: 'transparent-assets.zip' }]], links: [[0, 1], [1, 2], [2, 3], [1, 4], [3, 4]] },
];
export function fromTemplate(t) {
    const w = newWorkflow(t.name);
    w.description = t.description;
    for (const s of t.steps) {
        const [type, config] = typeof s === 'string' ? [s, {}] : s;
        const n = makeNode(type, 60 + w.nodes.length * 250, 100);
        Object.assign(n.config, config);
        w.nodes.push(n);
    }
    const links = t.links ?? t.steps.slice(1).map((_, j) => [j, j + 1]);
    const levels = new Map();
    for (const [a, b, port] of links) {
        const src = w.nodes[a], dst = w.nodes[b];
        w.edges.push(connect(w, src.id, port ?? registry.get(src.type).outputs[0].id, dst.id));
        levels.set(b, Math.max(levels.get(b) ?? 0, (levels.get(a) ?? 0) + 1));
    }
    const lanes = new Map();
    w.nodes.forEach((n, j) => { const depth = levels.get(j) ?? 0, lane = lanes.get(depth) ?? 0; n.x = 60 + depth * 250; n.y = 100 + lane * 160; lanes.set(depth, lane + 1); });
    return w;
}
