import { catalog, registry } from './nodes.js';
import { makeNode, connect, order, parseWorkflow, execute } from './engine.js';
import { newWorkflow, uid, asBlob, asText, safeName } from './types.js';
import { workerRunner } from './runner.js';
import * as db from './storage.js';
import { templates, fromTemplate } from './templates.js';
import { zip } from './zip.js';
import { stringifyCSV } from './csv.js';
import { inject } from '@vercel/analytics';
// Initialize Vercel Web Analytics once, outside the render cycle.
inject();
const root = document.querySelector('#app');
const $ = (tag, cls = '', text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text !== undefined)
        e.textContent = text;
    return e;
};
const div = (cls = '', ...children) => { const e = $('div', cls); e.append(...children); return e; };
const label = (text, control, cls = 'field') => { const e = $('label', cls); e.append($('span', '', text), control); return e; };
const paths = { plus: 'M12 5v14M5 12h14', file: 'M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10zM13 3v7h7', image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 8h.01', text: 'M4 5h16M12 5v14M8 19h8', data: 'M3 5h18v14H3zM3 10h18M9 5v14', logic: 'M5 5h5v5H5zM14 14h5v5h-5zM10 7.5h6v6', output: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5', arrow: 'M5 12h14m-5-5 5 5-5 5', play: 'M7 4l14 8-14 8z', stop: 'M6 6h12v12H6z', undo: 'M9 4 4 9l5 5M4 9h10a5 5 0 0 1 0 10', redo: 'M15 4l5 5-5 5M20 9H10a5 5 0 0 0 0 10', settings: 'M4 7h16M4 17h16M8 4v6m8 4v6', shield: 'M12 3 4 6v5c0 5 4 8 8 10 4-2 8-5 8-10V6zM8 12l3 3 5-6', star: 'M12 3l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4L2.8 9.7l6.4-.9z', trash: 'M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', close: 'M6 6l12 12M18 6 6 18', minus: 'M5 12h14', fit: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5', layout: 'M4 5h6v5H4zM14 14h6v5h-6zM10 7h7v7', chevron: 'm9 18 6-6-6-6', folder: 'M3 6h7l2 2h9v12H3z', search: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12m5 11 5 5', check: 'm5 12 4 4L19 6', panel: 'M3 4h18v16H3zM9 4v16', pdf: 'M5 3h10l4 4v14H5zM14 3v5h5M8 13h8M8 17h6' };
function icon(name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon-svg'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', paths[name] || paths.file); s.append(p); return s; }
const categoryIcon = (c) => ({ Input: 'folder', Output: 'output', Image: 'image', Text: 'text', Data: 'data', File: 'file', Logic: 'logic', PDF: 'pdf' }[c] || 'file');
const button = (text, fn, cls = '', ic) => {
    const b = $('button', cls);
    b.type = 'button';
    if (ic)
        b.append(icon(ic));
    if (text)
        b.append(text);
    b.onclick = fn;
    return b;
};
const ib = (ic, title, fn) => { const b = button('', fn, 'icon ghost', ic); b.title = title; b.setAttribute('aria-label', title); return b; };
const inp = (value, placeholder, fn) => { const e = $('input'); e.value = value; e.placeholder = placeholder; e.setAttribute('aria-label', placeholder); e.onchange = () => fn(e.value); return e; };
const select = (options, value, fn) => {
    const e = $('select');
    for (const [v, t] of options) {
        const o = $('option', '', t);
        o.value = v;
        e.append(o);
    }
    e.value = value;
    e.onchange = () => fn(e.value);
    return e;
};
const check = (value, fn) => { const e = $('input'); e.type = 'checkbox'; e.checked = value; e.onchange = () => fn(e.checked); return e; };
const toast = (s) => { document.querySelector('.toast')?.remove(); const e = div('toast', s); e.setAttribute('role', 'status'); document.body.append(e); setTimeout(() => e.remove(), 5000); };
let prefs = db.defaultPrefs, workflows = [], w = newWorkflow(), page = 'home', selected = '', selection = new Set(), pending = null, undo = [], redo = [], runtimeFiles = [], runtimeText = '', outputs = [], updates = new Map(), logs = [], running = false, controller, summary = '', err = '', librarySearch = '', workflowSearch = '', workflowSort = 'recent', quickSearch = '', left = true, right = true, bottom = true, stepMode = false, view = { x: 35, y: 50, z: 1 }, saveTimer, saveStatus = 'Saved', quickMode = false, simpleMode = false;
let urls = [];
let inputPreviewURL;
function clearInputPreview() { if (inputPreviewURL)
    URL.revokeObjectURL(inputPreviewURL); inputPreviewURL = undefined; }
function inputPreview() { clearInputPreview(); const host = document.querySelector('#input-preview'); if (!host)
    return; host.replaceChildren(); const file = runtimeFiles[0]; if (!file || !/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(file.type))
    return; const img = $('img', 'inline-image'); inputPreviewURL = URL.createObjectURL(file); img.src = inputPreviewURL; img.alt = 'Original image: ' + file.name; host.append(div('image-stage', img), $('p', 'muted smalltext', runtimeFiles.length > 1 ? 'Original · first of ' + runtimeFiles.length + ' images' : 'Original · ' + file.name)); }
let waitingWorker = null;
const clone = (x) => structuredClone(x);
const theme = () => { document.documentElement.dataset.theme = prefs.theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : prefs.theme; };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
const pref = () => { theme(); void db.setPrefs(prefs).catch(e => toast(String(e))); };
const dispose = () => {
    for (const u of urls)
        URL.revokeObjectURL(u);
    urls = [];
};
function url(blob) { const u = URL.createObjectURL(blob); urls.push(u); return u; }
function download(blob, name) { const u = URL.createObjectURL(blob), a = $('a'); a.href = u; a.download = safeName(name); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); }
const itemBlob = (i) => i.kind === 'table' ? new Blob([stringifyCSV(i.rows)], { type: 'text/csv' }) : asBlob(i);
const itemDownload = (i) => download(itemBlob(i), i.name);
const bulk = async () => {
    try {
        download(await zip(outputs.map(i => i.kind === 'table' ? { kind: 'file', name: i.name, blob: itemBlob(i) } : i)), 'flowkit-results.zip');
    }
    catch (e) {
        toast(String(e));
    }
};
function schedule() {
    if (quickMode)
        return;
    w.modifiedAt = new Date().toISOString();
    const snapshot = clone(w);
    workflows = [snapshot, ...workflows.filter(x => x.id !== w.id)];
    saveStatus = 'Saving…';
    const status = document.querySelector('#save-status');
    if (status)
        status.textContent = saveStatus;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
        saveTimer = undefined;
        void db.save(snapshot).then(() => {
            saveStatus = 'Saved';
            const e = document.querySelector('#save-status');
            if (e)
                e.textContent = saveStatus;
        }).catch(e => { saveStatus = 'Save failed'; toast(String(e)); });
    }, 250);
}
async function flush() {
    if (saveTimer !== undefined) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
        if (!quickMode)
            await db.save(clone(w)).catch(e => toast(String(e)));
    }
}
function mutate(fn) {
    if (running)
        return;
    undo.push(clone(w));
    if (undo.length > 80)
        undo.shift();
    redo = [];
    fn();
    err = '';
    renderStudio();
    schedule();
}
function undoAction(back = true) {
    if (running)
        return;
    const source = back ? undo : redo, target = back ? redo : undo;
    if (!source.length)
        return;
    target.push(clone(w));
    w = source.pop();
    if (!w.nodes.some(n => n.id === selected))
        selected = '';
    selection = new Set(selected ? [selected] : []);
    pending = null;
    renderStudio();
    schedule();
}
async function navigate(p) {
    if (running) {
        toast('Stop the run before leaving the studio.');
        return;
    }
    await flush();
    page = p;
    location.hash = p;
    render();
}
function openWorkflow(x, quick = false, simple = quick) {
    if (running)
        return;
    void flush();
    w = clone(x);
    quickMode = quick;
    simpleMode = simple;
    if (!quick)
        try {
            localStorage.setItem('flowkit.active', w.id);
        }
        catch { }
    ;
    page = 'studio';
    location.hash = 'studio';
    selected = '';
    selection.clear();
    pending = null;
    undo = [];
    redo = [];
    runtimeFiles = [];
    runtimeText = '';
    outputs = [];
    updates.clear();
    logs = [];
    summary = '';
    err = '';
    view = { x: 35, y: 40, z: 1 };
    render();
    if (!simpleMode)
        requestAnimationFrame(fit);
    if (!quick)
        schedule();
}
const startNew = () => openWorkflow(newWorkflow());
const openTemplate = (i) => openWorkflow(fromTemplate(templates[i]), false, true);
function quickTool(type) { const d = registry.get(type); const input = d.inputs[0]?.kind; const t = fromTemplate({ name: d.label, category: d.category, description: d.description, steps: [input === 'image' ? 'images' : input === 'table' ? 'csv' : input === 'text' || (d.category === 'Text' && type !== 'join-text') || ['json-csv', 'csv-json', 'tsv', 'parse-csv', 'ndjson-json', 'json-ndjson'].includes(type) ? 'text' : 'files', type] }); openWorkflow(t, true); selected = t.nodes[1].id; selection = new Set([selected]); renderStudio(); }
function importFile(app = false) {
    const i = $('input');
    i.type = 'file';
    i.accept = '.json,application/json';
    i.onchange = async () => {
        try {
            const f = i.files?.[0];
            if (!f)
                return;
            if (f.size > 2 * 1024 * 1024)
                throw Error('Import exceeds 2 MiB');
            const value = JSON.parse(await f.text());
            if (app) {
                if (!confirm('Merge imported workflows and replace preferences?'))
                    return;
                await flush();
                prefs = await db.importData(value);
                workflows = await db.all();
                theme();
                render();
                toast('Backup imported');
            }
            else {
                const v = parseWorkflow(value);
                v.id = uid();
                openWorkflow(v);
                toast('Workflow imported');
            }
        }
        catch (e) {
            toast(e instanceof Error ? e.message : String(e));
        }
    };
    i.click();
}
function exportWorkflow(x = w) { download(new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' }), safeName(x.name) + '.flowkit.json'); }
function header() {
    const b = button('', () => void navigate('home'), 'brand');
    const img = $('img');
    img.src = 'logo.svg';
    img.alt = '';
    b.append(img, 'FlowKit');
    const nav = $('nav', 'navigation');
    nav.setAttribute('aria-label', 'Main navigation');
    for (const [id, title] of [['home', 'Home'], ['studio', 'Studio'], ['workflows', 'My workflows'], ['templates', 'Templates'], ['tools', 'Quick tools'], ['settings', 'Settings']])
        nav.append(button(title, () => id === 'studio' ? (w.nodes.length ? void navigate('studio') : startNew()) : void navigate(id), `ghost ${page === id ? 'active' : ''}`));
    const online = div('offline', div('dot'), navigator.onLine ? 'Local processing' : 'Offline · local processing');
    const h = div('header', b, nav, div('grow'), online);
    if (waitingWorker)
        h.append(button('Update available', () => waitingWorker?.postMessage('activate'), 'small update'));
    return h;
}
function render() {
    clearInputPreview();
    dispose();
    root.replaceChildren();
    const shell = div('shell', header());
    const main = $('main', 'main');
    main.id = 'main';
    shell.append(main);
    root.append(shell);
    if (page === 'studio')
        renderStudio();
    else if (page === 'home')
        home(main);
    else if (page === 'workflows')
        myWorkflows(main);
    else if (page === 'templates')
        templatePage(main);
    else if (page === 'tools')
        toolsPage(main);
    else
        settings(main);
}
function tile(title, desc, ic, fn, category) { const b = button('', fn, 'tile'); b.append(div('tile-top', div('tileicon', icon(ic)), $('span', 'tile-arrow', '↗')), $('h3', '', title), $('p', '', desc)); if (category)
    b.dataset.category = category; return b; }
function section(title, content, action) { return div('section', div('row between', $('h2', '', title), ...(action ? [action] : [])), content); }
function templateGrid(t = templates) { return div('grid template-grid', ...t.map(x => { const b = tile(x.name, x.description, categoryIcon(x.category), () => openTemplate(templates.indexOf(x)), x.category); b.append(div('template-meta', $('span', '', x.category), $('span', '', `${x.steps.length} steps`), ...(x.advanced ? [$('span', 'advanced-text', 'Advanced')] : []))); return b; })); }
function home(main) {
    const pg = div('page home-page');
    const demo = div('flow-demo', div('demo-heading', div('row', div('dot'), $('span', '', 'Example workflow')), $('span', 'muted tiny', '3 stages')), div('demo-canvas', div('demo-node', div('tileicon', icon('folder')), $('span', '', 'Import images')), div('demo-wire'), div('demo-branches', div('demo-node', div('tileicon', icon('image')), $('span', '', 'Resize & compress')), div('demo-node', div('tileicon', icon('image')), $('span', '', 'Create thumbnails'))), div('demo-wire'), div('demo-node', div('tileicon', icon('output')), $('span', '', 'Export ZIP'))), div('demo-footer', $('span', 'muted smalltext', 'One input. Multiple outputs.'), button('Open example', () => openTemplate(templates.findIndex(t => t.name === 'Website asset pipeline')), 'ghost small', 'arrow')));
    const hero = div('hero', div('hero-copy', div('eyebrow', icon('shield'), 'Local-first toolkit'), $('h1', '', 'Make anything flow.'), $('p', '', 'Your everyday tools, all in one place. Edit images, work with files and automate repetitive tasks — right in your browser.'), div('row wrap hero-actions', button('Browse tools', () => void navigate('tools'), 'primary', 'arrow'), button('Create workflow', startNew, '', 'plus'), button('Open workflow', () => importFile(), 'ghost', 'folder')), div('hero-note', icon('shield'), $('span', '', 'Private by design. No account needed.'))), demo);
    const categories = div('category-strip', ...['Image', 'Data', 'Text', 'File', 'PDF', 'Logic'].map(c => { return button('', () => { quickSearch = ''; void navigate('tools').then(() => { const filter = document.querySelector('#tool-category'); if (filter) {
        filter.value = c;
        filter.dispatchEvent(new Event('change'));
    } }); }, 'category-tile'); }).map((b, j) => { const c = ['Image', 'Data', 'Text', 'File', 'PDF', 'Logic'][j]; b.append(div('tileicon', icon(categoryIcon(c))), div('stack category-copy', $('strong', '', c), $('span', 'muted tiny', `${catalog.filter(d => d.category === c).length} tools`)), icon('chevron')); return b; }));
    pg.append(hero, div('home-summary', div('row', icon('logic'), $('span', '', `${templates.length} reusable templates`)), div('row', icon('layout'), $('span', '', `${catalog.filter(d => !['Input', 'Output'].includes(d.category)).length} processing tools`)), div('row', icon('shield'), $('span', '', 'On-device processing'))));
    if (workflows.length)
        pg.append(section('Continue working', div('grid', ...workflows.slice().sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)).slice(0, 4).map(x => tile(x.name, `${x.nodes.length} steps · ${new Date(x.modifiedAt).toLocaleDateString()}`, 'logic', () => openWorkflow(x)))), button('My workflows', () => void navigate('workflows'), 'ghost small', 'arrow')));
    const popular = div('grid popular-grid', ...['remove-background', 'resize', 'images-pdf', 'json-format'].map(id => { const d = registry.get(id); const descriptions = { 'remove-background': 'Make plain backgrounds transparent.', 'resize': 'Resize images without the guesswork.', 'images-pdf': 'Turn images into a single PDF.', 'json-format': 'Clean up and format JSON.' }; const b = tile(d.label, descriptions[id], categoryIcon(d.category), () => quickTool(id), d.category); if (id === 'remove-background')
        b.classList.add('featured-tool'); return b; }));
    const search = inp('', 'Search all tools…', () => { });
    const searchForm = $('form', 'home-search');
    searchForm.append(icon('search'), search, button('Search', () => { quickSearch = search.value; void navigate('tools'); }, 'small'));
    searchForm.onsubmit = e => { e.preventDefault(); quickSearch = search.value; void navigate('tools'); };
    pg.append(section('Popular tools', popular, button('All tools', () => void navigate('tools'), 'ghost small', 'arrow')), searchForm, section('Explore tools', categories), section('Featured workflows', templateGrid(['Image optimizer', 'Transparent product image pack', 'Dataset audit and cleanup', 'Verified file archive'].map(n => templates.find(t => t.name === n))), button('All templates', () => void navigate('templates'), 'ghost small', 'arrow')));
    pg.append(div('privacy', icon('shield'), $('span', '', 'Files stay in your browser. Workflows are saved on this device. No file uploads. Cookie-free website analytics.')));
    main.append(pg);
}
function templatePage(main) {
    const results = div('stack'), search = inp('', 'Search templates', () => { }), count = $('p', 'muted smalltext');
    const category = select([['all', 'All categories'], ...[...new Set(templates.map(t => t.category))].map(c => [c, c])], 'all', () => refresh());
    const level = select([['all', 'All levels'], ['basic', 'Essentials'], ['advanced', 'Advanced']], 'all', () => refresh());
    category.setAttribute('aria-label', 'Template category');
    level.setAttribute('aria-label', 'Template difficulty');
    const refresh = () => { const q = search.value.toLowerCase(); const matches = templates.filter(t => (category.value === 'all' || category.value === t.category) && (level.value === 'all' || (level.value === 'advanced') === !!t.advanced) && (t.name + ' ' + t.description + ' ' + t.category).toLowerCase().includes(q)); count.textContent = `${matches.length} templates`; results.replaceChildren(); for (const [title, group] of [['Advanced workflows', matches.filter(t => t.advanced)], ['Essentials', matches.filter(t => !t.advanced)]]) {
        if (group.length)
            results.append(section(title, templateGrid(group)));
    } if (!matches.length)
        results.append(div('notice', 'No matching templates. Try another search or filter.')); };
    search.oninput = refresh;
    refresh();
    main.append(div('page', div('page-intro', $('div', 'eyebrow', 'Workflow library'), $('h1', '', 'Templates'), $('p', 'muted', 'Start with a ready-made workflow, from everyday utilities to multi-branch automation.')), div('filter-bar', div('search-field', icon('search'), search), category, level, count), results));
}
function toolsPage(main) {
    const list = div('stack'), search = inp(quickSearch, 'Search tools', () => { }), count = $('p', 'muted smalltext');
    const cats = [...new Set(catalog.map(d => d.category))].filter(c => !['Input', 'Output'].includes(c));
    const category = select([['all', 'All categories'], ...cats.map(c => [c, c])], 'all', () => refresh());
    category.id = 'tool-category';
    category.setAttribute('aria-label', 'Tool category');
    const refresh = () => { quickSearch = search.value; list.replaceChildren(); let total = 0; for (const c of cats.filter(c => category.value === 'all' || category.value === c)) {
        const ds = catalog.filter(d => d.category === c && (d.label + ' ' + d.description).toLowerCase().includes(quickSearch.toLowerCase()));
        total += ds.length;
        if (ds.length)
            list.append(section(c, div('grid', ...ds.map(d => tile(d.label, d.description, categoryIcon(c), () => quickTool(d.id), c)))));
    } count.textContent = `${total} tools`; if (!total)
        list.append(div('notice', 'No matching tools. Try another search.')); };
    search.oninput = refresh;
    refresh();
    main.append(div('page', div('page-intro', $('div', 'eyebrow', 'Utility library'), $('h1', '', 'Quick tools'), $('p', 'muted', 'Run a single utility locally, without building a workflow.')), div('filter-bar', div('search-field', icon('search'), search), category, count), list));
}
function myWorkflows(main) {
    const list = div('stack'), search = inp(workflowSearch, 'Search workflows', () => { });
    const refresh = () => {
        workflowSearch = search.value;
        list.replaceChildren();
        const ws = workflows.filter(x => x.name.toLowerCase().includes(workflowSearch.toLowerCase())).sort((a, b) => workflowSort === 'name' ? a.name.localeCompare(b.name) : workflowSort === 'favorite' ? Number(b.favorite) - Number(a.favorite) || b.modifiedAt.localeCompare(a.modifiedAt) : b.modifiedAt.localeCompare(a.modifiedAt));
        if (!ws.length)
            list.append(div('notice', 'No matching workflows. Create or import one to get started.'));
        for (const x of ws) {
            const rename = () => {
                const n = prompt('Workflow name', x.name)?.trim();
                if (!n || n.length > 256)
                    return;
                x.name = n;
                x.modifiedAt = new Date().toISOString();
                void db.save(x);
                if (w.id === x.id)
                    w = clone(x);
                refresh();
            };
            list.append(div('listrow', icon('logic'), div('grow stack', $('h3', 'truncate', x.name), $('span', 'muted tiny', `${x.nodes.length} steps · ${new Date(x.modifiedAt).toLocaleString()}`)), ib('star', x.favorite ? 'Remove favorite' : 'Favorite workflow', () => {
                x.favorite = !x.favorite;
                void db.save(x);
                if (w.id === x.id)
                    w.favorite = x.favorite;
                refresh();
            }), button('Open', () => openWorkflow(x), 'small'), button('Rename', rename, 'small'), ib('copy', 'Duplicate workflow', () => { const y = { ...clone(x), id: uid(), name: x.name.slice(0, 250) + ' copy', createdAt: new Date().toISOString(), modifiedAt: new Date().toISOString() }; workflows.push(y); void db.save(y); refresh(); }), ib('output', 'Export workflow', () => exportWorkflow(x)), ib('trash', 'Delete workflow', () => {
                if (!confirm(`Delete “${x.name}”?`))
                    return;
                workflows = workflows.filter(y => y.id !== x.id);
                void db.remove(x.id);
                if (w.id === x.id)
                    w = newWorkflow();
                refresh();
            })));
        }
    };
    search.oninput = refresh;
    refresh();
    main.append(div('page', div('row between wrap', $('h1', '', 'My workflows'), div('row', button('Import', () => importFile()), button('New workflow', startNew, 'primary', 'plus'))), div('row', search, div('', select([['recent', 'Recently modified'], ['name', 'Name'], ['favorite', 'Favorites first']], workflowSort, v => { workflowSort = v; refresh(); }))), list));
}
function settings(main) {
    const storage = $('p', 'muted smalltext', 'Calculating browser storage…');
    void navigator.storage?.estimate().then(s => storage.textContent = `Origin usage: ${Math.round((s.usage || 0) / 1024)} KiB · browser quota ${Math.round((s.quota || 0) / 1024 / 1024)} MiB`).catch(() => storage.textContent = 'Storage estimate unavailable');
    const count = $('p', 'muted smalltext', '');
    void db.getHistory().then(h => count.textContent = `${h.length} execution summaries stored (metadata only).`).catch(() => count.textContent = 'Run history unavailable');
    const cards = div('settings-grid', div('settings-card', $('h2', '', 'Appearance'), label('Theme', select([['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], prefs.theme, v => { prefs.theme = v; pref(); })), label('Show minimap', check(prefs.minimap, v => { prefs.minimap = v; pref(); }), 'field check')), div('settings-card', $('h2', '', 'Processing'), label('Concurrent nodes', select([1, 2, 3, 4].map(x => [String(x), String(x)]), String(prefs.concurrency), v => { prefs.concurrency = Number(v); pref(); })), label('Stop on first error', check(prefs.stopOnError, v => { prefs.stopOnError = v; pref(); }), 'field check'), label('Automatically download results ZIP', check(prefs.autoDownload, v => { prefs.autoDownload = v; pref(); }), 'field check')), div('settings-card', $('h2', '', 'Local data'), storage, count, div('row wrap', button('Export backup', async () => { await flush(); download(new Blob([JSON.stringify({ schemaVersion: 1, workflows: await db.all(), preferences: prefs }, null, 2)], { type: 'application/json' }), 'flowkit-backup.json'); }), button('Import backup', () => importFile(true)), button('Clear local data', async () => {
        if (!confirm('Delete all saved workflows, preferences and run history?'))
            return;
        await flush();
        await db.clearAll();
        try {
            localStorage.removeItem('flowkit.active');
        }
        catch { }
        workflows = [];
        w = newWorkflow();
        prefs = clone(db.defaultPrefs);
        runtimeFiles = [];
        runtimeText = '';
        outputs = [];
        theme();
        render();
        toast('Local data cleared');
    }, 'danger'))), div('settings-card', $('h2', '', 'Privacy & shortcuts'), $('p', 'muted smalltext', 'Files and runtime text are kept in memory. Saved node parameters and workflow names are local, and included in exports. Vercel Web Analytics collects cookie-free website traffic statistics. File and workflow contents are not sent to analytics.'), $('p', 'smalltext', 'Ctrl/⌘ Z: undo · Ctrl/⌘ Shift Z: redo · Delete: remove selected · Ctrl/⌘ D: duplicate · Ctrl/⌘ Enter: run · Ctrl/⌘ S: save'), $('p', 'muted tiny', 'FlowKit 0.3.0 · MIT · Chromium recommended. No existing-PDF editing or media transcoding.')));
    main.append(div('page', $('h1', '', 'Settings'), cards));
}
function addNode(type, x, y) {
    if (w.nodes.length >= 100) {
        toast('Workflow limit: 100 nodes');
        return;
    }
    const last = w.nodes.at(-1);
    const n = makeNode(type, x ?? (last ? last.x + 250 : 55), y ?? (last ? last.y : 85));
    mutate(() => {
        w.nodes.push(n);
        selected = n.id;
        selection = new Set([n.id]);
        if (last && registry.get(type).inputs.length === 1 && registry.get(last.type).outputs.length === 1) {
            try {
                w.edges.push(connect(w, last.id, registry.get(last.type).outputs[0].id, n.id));
            }
            catch { /* incompatible nodes remain disconnected */ }
        }
    });
    if (x === undefined)
        requestAnimationFrame(() => {
            const c = document.querySelector('.canvas');
            if (c && (n.x * view.z + view.x + 192 * view.z > c.clientWidth || n.y * view.z + view.y > c.clientHeight))
                fit();
        });
}
function delNodes() {
    const ids = selection.size ? selection : new Set([selected]);
    if (!ids.size || !selected)
        return;
    mutate(() => { w.nodes = w.nodes.filter(n => !ids.has(n.id)); w.edges = w.edges.filter(e => !ids.has(e.from) && !ids.has(e.to)); selected = ''; selection.clear(); pending = null; });
}
function duplicate() {
    if (w.nodes.length >= 100) {
        toast('Workflow limit: 100 nodes');
        return;
    }
    const n = w.nodes.find(n => n.id === selected);
    if (!n)
        return;
    mutate(() => { const x = { ...clone(n), id: uid(), x: n.x + 45, y: n.y + 110 }; w.nodes.push(x); selected = x.id; selection = new Set([x.id]); });
}
function selectNode(id, multi = false) {
    selected = id;
    if (multi) {
        if (selection.has(id))
            selection.delete(id);
        else
            selection.add(id);
    }
    else
        selection = new Set([id]);
    for (const el of document.querySelectorAll('[data-node]'))
        el.classList.toggle('selected', selection.has(el.dataset.node));
    const insp = document.querySelector('.inspector');
    if (insp)
        insp.replaceChildren(...inspectorContent());
}
function library() {
    const search = inp(librarySearch, 'Search nodes', () => { });
    const list = div('library');
    const refresh = () => {
        librarySearch = search.value;
        list.replaceChildren();
        const groups = [...new Set(catalog.map(x => x.category))];
        const addGroup = (name, ds) => {
            if (!ds.length)
                return;
            list.append($('div', 'category', name));
            for (const d of ds) {
                const b = button(d.label, () => addNode(d.id), '', categoryIcon(d.category));
                b.draggable = true;
                b.ondragstart = e => e.dataTransfer?.setData('application/x-flowkit-node', d.id);
                const star = ib('star', prefs.favorites.includes(d.id) ? 'Unfavorite tool' : 'Favorite tool', () => { prefs.favorites = prefs.favorites.includes(d.id) ? prefs.favorites.filter(x => x !== d.id) : [...prefs.favorites, d.id]; pref(); refresh(); });
                star.classList.toggle('active', prefs.favorites.includes(d.id));
                list.append(div('toolrow', b, star));
            }
        };
        const found = catalog.filter(d => (d.label + ' ' + d.category).toLowerCase().includes(librarySearch.toLowerCase()));
        addGroup('Favorites', found.filter(x => prefs.favorites.includes(x.id)));
        for (const g of groups)
            addGroup(g, found.filter(x => x.category === g));
    };
    search.oninput = refresh;
    refresh();
    return div('panel', div('panel-head stack', div('row between', $('h3', '', 'Tools'), button('Templates', () => void navigate('templates'), 'small ghost')), search), div('panel-body', list));
}
function fieldControl(n, f, simple = false) {
    const v = n.config[f.key];
    const change = (value) => {
        if (running || n.config[f.key] === value)
            return;
        if (simple) {
            n.config[f.key] = value;
            outputs = [];
            summary = '';
            err = '';
            updates.clear();
            logs = [];
            if (!quickMode)
                schedule();
            refreshExecution();
        }
        else {
            mutate(() => { n.config[f.key] = value; });
        }
    };
    if (f.type === 'boolean')
        return label(f.label, check(Boolean(v), change), 'field check');
    if (f.type === 'select')
        return label(f.label, select(f.options.map(x => [x, x.replace('image/', '').toUpperCase()]), String(v), change));
    const el = inp(String(v), f.label, s => change(f.type === 'number' ? Number(s) : s));
    if (f.type === 'number') {
        el.type = 'number';
        el.min = String(f.min ?? 0);
        el.max = String(f.max ?? 100000);
        el.step = '1';
        el.onchange = () => {
            if (!el.value || !el.checkValidity()) {
                toast('Enter a valid value within the allowed range');
                el.value = String(n.config[f.key]);
                return;
            }
            change(Number(el.value));
        };
    }
    return label(f.label, el);
}
function inspectorContent() {
    const n = w.nodes.find(n => n.id === selected);
    const head = div('panel-head', div('row between', $('h3', '', 'Inspector'), ib('close', 'Hide inspector', () => { right = false; renderStudio(); })));
    if (!n)
        return [head, div('panel-body', div('notice', 'Select a node to configure its settings and connections.'))];
    const d = registry.get(n.type);
    const body = div('panel-body', div('row', div('tileicon', icon(categoryIcon(d.category))), div('stack', $('h3', '', d.label), $('span', 'muted tiny', d.category))), $('p', 'muted smalltext', d.description));
    if (d.fields.length)
        body.append($('hr', 'divider'), $('h3', '', 'Parameters'), ...d.fields.map(f => fieldControl(n, f)));
    if (d.inputs.length) {
        body.append($('hr', 'divider'), $('h3', '', 'Connections'));
        for (const port of d.inputs) {
            const edges = w.edges.filter(e => e.to === n.id && e.in === port.id);
            body.append($('span', 'muted tiny', `${port.id} · ${port.kind}`));
            for (const e of edges) {
                const source = w.nodes.find(x => x.id === e.from);
                body.append(div('row between', $('span', 'smalltext truncate', `${registry.get(source.type).label} · ${e.out}`), ib('close', 'Remove connection', () => mutate(() => { w.edges = w.edges.filter(x => x.id !== e.id); }))));
            }
            const options = [['', 'Add connection…']];
            for (const candidate of w.nodes.filter(x => x.id !== n.id))
                for (const op of registry.get(candidate.type).outputs) {
                    try {
                        connect(w, candidate.id, op.id, n.id, port.id);
                        options.push([JSON.stringify([candidate.id, op.id]), `${registry.get(candidate.type).label} · ${op.id}`]);
                    }
                    catch { }
                }
            body.append(select(options, '', v => {
                if (v) {
                    const [id, p] = JSON.parse(v);
                    try {
                        const e = connect(w, id, p, n.id, port.id);
                        mutate(() => w.edges.push(e));
                    }
                    catch (e) {
                        toast(String(e));
                    }
                }
            }));
        }
    }
    if (d.outputs.length)
        body.append($('hr', 'divider'), $('h3', '', 'Outputs'), ...d.outputs.map(p => $('span', 'muted smalltext', `${p.id} · ${p.kind}`)));
    body.append($('hr', 'divider'), div('row wrap', button('Duplicate', duplicate, 'small', 'copy'), button('Delete', delNodes, 'small danger', 'trash')));
    return [head, body];
}
function applyView() {
    const world = document.querySelector('.world');
    if (world)
        world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
    const z = document.querySelector('#zoom-label');
    if (z)
        z.textContent = Math.round(view.z * 100) + '%';
}
function fit() {
    const c = document.querySelector('.canvas');
    if (!c || !c.clientWidth || !w.nodes.length)
        return;
    const minX = Math.min(...w.nodes.map(n => n.x)), minY = Math.min(...w.nodes.map(n => n.y)), maxX = Math.max(...w.nodes.map(n => n.x + 192)), maxY = Math.max(...w.nodes.map(n => n.y + 100));
    view.z = Math.min(1.15, Math.max(.15, Math.min((c.clientWidth - 65) / (maxX - minX), (c.clientHeight - 75) / (maxY - minY))));
    view.x = (c.clientWidth - (maxX - minX) * view.z) / 2 - minX * view.z;
    view.y = Math.max(15, (c.clientHeight - (maxY - minY) * view.z) / 2 - minY * view.z);
    applyView();
}
function edgeSVG() {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', 'edges');
    for (const e of w.edges) {
        const a = w.nodes.find(x => x.id === e.from), b = w.nodes.find(x => x.id === e.to);
        if (!a || !b)
            continue;
        const p = document.createElementNS(s.namespaceURI, 'path');
        const x1 = a.x + 192, y1 = a.y + 78, x2 = b.x, y2 = b.y + 78, dx = Math.max(45, Math.abs(x2 - x1) * .45);
        p.setAttribute('d', `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`);
        p.setAttribute('class', 'edge-path');
        s.append(p);
    }
    return s;
}
function canvas() {
    const c = div('canvas');
    c.setAttribute('aria-label', 'Visual workflow canvas');
    const world = div('world');
    world.append(edgeSVG());
    c.append(world);
    for (const n of w.nodes) {
        const d = registry.get(n.type), el = div(`node ${selection.has(n.id) ? 'selected' : ''} ${updates.get(n.id)?.status || ''}`);
        el.dataset.node = n.id;
        el.style.left = n.x + 'px';
        el.style.top = n.y + 'px';
        el.tabIndex = 0;
        el.setAttribute('aria-label', d.label);
        el.onclick = e => {
            if (!e.target.closest('button'))
                selectNode(n.id, e.shiftKey);
        };
        el.onkeydown = e => {
            if (e.key === 'Enter')
                selectNode(n.id, e.shiftKey);
        };
        const h = div('node-header', div('tileicon', icon(categoryIcon(d.category))), $('h3', 'truncate', d.label));
        h.onpointerdown = e => {
            if (running || e.button !== 0)
                return;
            e.stopPropagation();
            const start = { x: e.clientX, y: e.clientY }, orig = { x: n.x, y: n.y };
            let moving = false;
            const move = (ev) => {
                const dx = (ev.clientX - start.x) / view.z, dy = (ev.clientY - start.y) / view.z;
                if (!moving && Math.abs(dx) + Math.abs(dy) < 4)
                    return;
                moving = true;
                n.x = orig.x + dx;
                n.y = orig.y + dy;
                el.style.left = n.x + 'px';
                el.style.top = n.y + 'px';
                world.querySelector('.edges')?.replaceWith(edgeSVG());
            };
            const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                if (moving) {
                    const final = { x: n.x, y: n.y };
                    n.x = orig.x;
                    n.y = orig.y;
                    mutate(() => Object.assign(n, final));
                }
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up, { once: true });
        };
        const status = $('span', 'node-status', updates.get(n.id)?.status || 'Ready');
        const ps = div('ports');
        const ins = div('row'), outs = div('row');
        for (const p of d.inputs)
            ins.append(button(p.id + ' · ' + p.kind, () => {
                if (!pending) {
                    selectNode(n.id);
                    toast('Select an output port first.');
                    return;
                }
                try {
                    const e = connect(w, pending.id, pending.port, n.id, p.id);
                    mutate(() => { w.edges.push(e); pending = null; });
                }
                catch (e) {
                    toast(String(e));
                }
            }, 'port'));
        for (const p of d.outputs)
            outs.append(button(p.id + ' · ' + p.kind, () => { pending = { id: n.id, port: p.id }; renderStudio(); toast('Choose a compatible input port.'); }, `port ${pending?.id === n.id && pending.port === p.id ? 'selected-port' : ''}`));
        ps.append(ins, outs);
        el.append(h, div('node-meta', $('span', '', d.category), status), ps);
        world.append(el);
    }
    if (!w.nodes.length)
        c.append(div('empty', icon('logic'), $('h3', '', 'Your workflow starts here'), $('p', 'smalltext', 'Add tools from the library or drop them onto the canvas.'), button('Add file input', () => addNode('files'), '', 'plus')));
    c.ondragover = e => e.preventDefault();
    c.ondrop = e => {
        e.preventDefault();
        const type = e.dataTransfer?.getData('application/x-flowkit-node');
        if (type && registry.has(type)) {
            const r = c.getBoundingClientRect();
            addNode(type, (e.clientX - r.left - view.x) / view.z, (e.clientY - r.top - view.y) / view.z);
        }
    };
    c.onwheel = e => { e.preventDefault(); const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; const z = Math.min(2, Math.max(.15, view.z * Math.exp(-e.deltaY * .001))); view.x = x - (x - view.x) * z / view.z; view.y = y - (y - view.y) * z / view.z; view.z = z; applyView(); };
    c.onpointerdown = e => {
        if (e.target.closest('.node,.canvas-controls,.minimap,.empty'))
            return;
        const x = e.clientX - view.x, y = e.clientY - view.y;
        c.setPointerCapture(e.pointerId);
        c.onpointermove = ev => { view.x = ev.clientX - x; view.y = ev.clientY - y; applyView(); };
        c.onpointerup = () => { c.onpointermove = null; c.onpointerup = null; };
    };
    const z = $('span', 'tiny', Math.round(view.z * 100) + '%');
    z.id = 'zoom-label';
    c.append(div('canvas-controls', ib('minus', 'Zoom out', () => { view.z = Math.max(.15, view.z / 1.2); applyView(); }), z, ib('plus', 'Zoom in', () => { view.z = Math.min(2, view.z * 1.2); applyView(); }), ib('fit', 'Fit workflow', fit)));
    if (prefs.minimap && w.nodes.length) {
        const map = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        map.setAttribute('class', 'minimap');
        map.setAttribute('aria-label', 'Workflow minimap');
        const minX = Math.min(...w.nodes.map(n => n.x)) - 20, minY = Math.min(...w.nodes.map(n => n.y)) - 20, maxX = Math.max(...w.nodes.map(n => n.x + 192)) + 20, maxY = Math.max(...w.nodes.map(n => n.y + 100)) + 20;
        map.setAttribute('viewBox', `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);
        for (const n of w.nodes) {
            const r = document.createElementNS(map.namespaceURI, 'rect');
            for (const [k, v] of Object.entries({ x: n.x, y: n.y, width: 192, height: 90, rx: 8, fill: 'var(--soft)', stroke: 'var(--accent)' }))
                r.setAttribute(k, String(v));
            map.append(r);
        }
        c.append(map);
    }
    return c;
}
function autoLayout() {
    try {
        const ns = order(w, false);
        mutate(() => {
            const depths = new Map(), used = new Map();
            for (const n of ns) {
                const depth = Math.max(0, ...w.edges.filter(e => e.to === n.id).map(e => (depths.get(e.from) || 0) + 1));
                depths.set(n.id, depth);
                const row = used.get(depth) || 0;
                used.set(depth, row + 1);
                n.x = 50 + depth * 250;
                n.y = 65 + row * 140;
            }
        });
        requestAnimationFrame(fit);
    }
    catch (e) {
        toast(String(e));
    }
}
function steps() {
    const e = div('step-editor', $('h3', '', 'Workflow steps'));
    let nodes = w.nodes;
    try {
        nodes = order(w, false);
    }
    catch { }
    for (const [i, n] of nodes.entries()) {
        const d = registry.get(n.type);
        const b = button(`${i + 1}. ${d.label}`, () => { selectNode(n.id); right = true; renderStudio(); document.querySelector('.inspector')?.scrollIntoView({ block: 'nearest' }); }, 'ghost', categoryIcon(d.category));
        const x = div(`step-row ${selected === n.id ? 'selected' : ''}`, b, $('span', 'muted tiny', w.edges.filter(e => e.to === n.id).map(e => registry.get(w.nodes.find(x => x.id === e.from).type).label + ' · ' + e.out).join(', ') || 'No incoming connections'));
        x.dataset.node = n.id;
        e.append(x);
    }
    return e;
}
function fileSummary() { return runtimeFiles.length ? `${runtimeFiles.length} selected: ${runtimeFiles.slice(0, 3).map(f => f.name).join(', ')}${runtimeFiles.length > 3 ? '…' : ''}` : 'No files selected'; }
function changedInput() { inputPreview(); outputs = []; summary = ''; err = ''; updates.clear(); logs = []; const picked = document.querySelector('#picked-files'); if (picked)
    picked.textContent = fileSummary(); if (simpleMode)
    refreshExecution();
else {
    const result = document.querySelector('.result-area');
    if (result)
        result.replaceChildren(resultsContent());
    const status = document.querySelector('.status-area');
    if (status)
        status.replaceChildren(statusContent());
} }
function runtimeControls() {
    const content = div('stack');
    if (w.nodes.some(n => ['files', 'images'].includes(n.type))) {
        const file = $('input');
        file.type = 'file';
        file.multiple = true;
        if (w.nodes.some(n => n.type === 'images'))
            file.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif';
        file.disabled = running;
        file.setAttribute('aria-label', 'Choose input files');
        file.onchange = () => { runtimeFiles = Array.from(file.files || []); changedInput(); };
        const folder = $('input');
        folder.type = 'file';
        folder.multiple = true;
        folder.disabled = running;
        folder.setAttribute('webkitdirectory', '');
        folder.setAttribute('aria-label', 'Choose input folder');
        folder.onchange = () => { runtimeFiles = Array.from(folder.files || []); changedInput(); };
        const f = label('Input files', file);
        if (simpleMode) {
            f.classList.add('upload-zone');
            f.prepend(icon('folder'));
            f.addEventListener('dragover', e => { e.preventDefault(); if (!running)
                f.classList.add('drag-over'); });
            f.addEventListener('dragleave', () => f.classList.remove('drag-over'));
            f.addEventListener('drop', e => { e.preventDefault(); f.classList.remove('drag-over'); if (!running && e.dataTransfer?.files.length) {
                runtimeFiles = Array.from(e.dataTransfer.files);
                file.value = '';
                changedInput();
            } });
            f.append($('span', 'upload-hint', 'or drop files here'));
        }
        const details = $('details');
        details.append($('summary', 'muted smalltext', 'Import folder'), label('Choose folder', folder));
        const picked = $('span', 'smalltext muted', fileSummary());
        picked.id = 'picked-files';
        content.append(f, details, picked);
        if (simpleMode && w.nodes.some(n => n.type === 'images')) {
            const host = div('input-preview');
            host.id = 'input-preview';
            content.append(host);
        }
    }
    if (w.nodes.some(n => ['text', 'csv', 'json'].includes(n.type))) {
        const t = $('textarea');
        t.value = runtimeText;
        t.disabled = running;
        t.placeholder = 'Paste your text, CSV or JSON here…';
        t.setAttribute('aria-label', 'Runtime text');
        t.oninput = () => { runtimeText = t.value; if (outputs.length || summary || err)
            changedInput(); };
        content.append(label('Input text', t));
    }
    return content;
}
function preview(i) {
    const d = $('dialog', 'modal');
    d.setAttribute('aria-label', 'Preview ' + i.name);
    d.append(div('row between', $('h2', 'truncate', i.name), ib('close', 'Close preview', () => d.close())));
    let objectUrl;
    if (i.kind === 'image') {
        const img = $('img', 'preview-image');
        objectUrl = URL.createObjectURL(i.blob);
        img.src = objectUrl;
        img.alt = i.name;
        d.append(img);
    }
    else if (i.kind === 'text' || i.kind === 'table' || (i.kind === 'file' && /^text\//.test(i.blob.type))) {
        const p = $('pre', '', 'Loading…');
        d.append(p);
        void (i.kind === 'table' ? Promise.resolve(stringifyCSV(i.rows)) : asText(i)).then(s => p.textContent = s.slice(0, 100000));
    }
    else
        d.append($('p', 'muted', `${itemBlob(i).type || 'Binary file'} · ${itemBlob(i).size} bytes. Download to open in a compatible application.`));
    d.append(div('row wrap', button('Download', () => itemDownload(i), 'primary', 'output'), ...(i.kind === 'text' || i.kind === 'table' ? [button('Copy text', async () => {
            try {
                await navigator.clipboard.writeText(i.kind === 'table' ? stringifyCSV(i.rows) : await asText(i));
                toast('Copied');
            }
            catch (e) {
                toast(String(e));
            }
        })] : [])));
    d.onclose = () => {
        if (objectUrl)
            URL.revokeObjectURL(objectUrl);
        d.remove();
    };
    document.body.append(d);
    d.showModal();
}
function resultsContent() {
    const r = div('stack results-content', div('row between wrap', $('h3', '', 'Results'), ...(outputs.length ? [button('Download ZIP', () => void bulk(), 'small', 'output')] : [])));
    if (!outputs.length)
        r.append(div('result-empty', div('empty-symbol', icon(running ? 'logic' : 'output')), $('strong', '', running ? 'Processing locally' : summary ? 'No items produced' : 'Ready when you are'), $('p', 'muted smalltext', running ? 'Processing your input…' : summary ? 'Check your input and settings, or the execution details.' : 'Run the tool to see and download your results.')));
    for (const i of outputs) {
        const img = i.kind === 'image' ? $('img', 'inline-image') : null;
        if (img) {
            img.src = url(asBlob(i));
            img.alt = i.name;
        }
        const actions = div('row wrap', button('Download', () => itemDownload(i), 'primary small', 'output'));
        const downloadButton = actions.querySelector('button');
        downloadButton.setAttribute('aria-label', 'Download ' + i.name);
        const block = div('result-card', div('row between wrap', div('grow stack', $('strong', '', i.name), $('span', 'muted tiny', `${itemBlob(i).size} bytes`)), actions));
        if (img)
            block.append(div('image-stage', img));
        if (i.kind === 'text' || i.kind === 'table') {
            const value = i.kind === 'table' ? stringifyCSV(i.rows) : i.text;
            const pre = $('pre', 'inline-result', value.length ? value.slice(0, 100000) : '(Empty text output)');
            block.append(pre);
            if (value.length > 100000)
                block.append($('p', 'muted tiny', 'Preview limited to 100,000 characters. Download or copy the full output.'));
            actions.prepend(button('Copy', async () => { try {
                await navigator.clipboard.writeText(value);
                toast('Copied');
            }
            catch {
                toast('Clipboard unavailable. Download the result instead.');
            } }, 'small'));
        }
        else if (!img && /^text\/|^application\/json/.test(i.blob.type)) {
            const pre = $('pre', 'inline-result', 'Loading preview…');
            block.append(pre);
            void i.blob.slice(0, 100000).text().then(value => pre.textContent = value || '(Empty text output)').catch(() => pre.textContent = 'Preview unavailable. Download to inspect.');
        }
        else if (!img)
            block.append($('p', 'muted smalltext', `${itemBlob(i).type || 'Binary file'} · Ready to download.`));
        actions.append(button('Preview', () => preview(i), 'small ghost'));
        r.append(block);
    }
    return r;
}
function statusContent() {
    const r = div('stack');
    if (running) {
        const live = $('p', 'muted tiny', logs.at(-1) || 'Processing…');
        live.id = 'live-log';
        live.setAttribute('aria-live', 'polite');
        r.append(live);
    }
    if (err) {
        const e = $('p', 'error', err);
        e.setAttribute('role', 'alert');
        r.append(e);
    }
    if (summary) {
        const message = $('p', 'smalltext run-summary', summary);
        message.setAttribute('role', 'status');
        r.append(message);
    }
    for (const n of w.nodes) {
        const u = updates.get(n.id);
        if (u)
            r.append(div('status-row', $('span', `status ${u.status}`, u.status), $('span', 'grow truncate', registry.get(n.type).label), $('span', 'muted tiny', u.ms ? `${Math.round(u.ms)} ms` : ''), ...(u.message ? [$('span', 'error', u.message)] : [])));
    }
    if (logs.length) {
        const d = $('details');
        d.append($('summary', 'muted tiny', `${logs.length} log entries`), ...logs.slice(-100).map(s => $('p', 'tiny muted', s)));
        r.append(d);
    }
    return r;
}
function refreshExecution() {
    dispose();
    if (simpleMode) {
        document.querySelector('.simple-status')?.replaceChildren(statusContent());
        document.querySelector('.simple-results')?.replaceChildren(resultsContent());
        const run = document.querySelector('#run'), stop = document.querySelector('#stop');
        if (run)
            run.disabled = running;
        if (stop)
            stop.disabled = !running;
        return;
    }
    const exec = document.querySelector('.execution');
    if (!exec)
        return;
    exec.replaceChildren(...executionContent());
    for (const el of document.querySelectorAll('.node')) {
        const status = updates.get(el.dataset.node)?.status;
        el.classList.remove('running', 'failed', 'completed', 'skipped', 'cancelled', 'pending');
        if (status)
            el.classList.add(status);
        const s = el.querySelector('.node-status');
        if (s)
            s.textContent = status || 'Ready';
    }
    const run = document.querySelector('#run'), stop = document.querySelector('#stop');
    if (run)
        run.disabled = running;
    if (stop)
        stop.disabled = !running;
}
function executionContent() { const completed = [...updates.values()].filter(u => ['completed', 'failed', 'skipped', 'cancelled'].includes(u.status)).length; const title = div('row', $('h3', '', 'Execution'), $('span', 'muted tiny', running ? `${completed}/${w.nodes.length} nodes resolved` : summary ? 'Last run' : 'Ready')); const head = div('exec-head', title, button(bottom ? 'Collapse' : 'Expand', () => { bottom = !bottom; renderStudio(); }, 'small ghost')); const body = div('exec-body', div('stack', runtimeControls(), div('status-area', statusContent())), div('result-area', resultsContent())); return [head, body]; }
async function run() {
    if (running)
        return;
    try {
        order(w);
        if (!w.nodes.length)
            throw Error('Add at least one node');
        if (w.nodes.some(n => ['files', 'images'].includes(n.type)) && !runtimeFiles.length)
            throw Error('Choose input files before running.');
        if (w.nodes.some(n => ['text', 'csv', 'json'].includes(n.type)) && !runtimeText.length)
            throw Error('Enter some input text before running.');
    }
    catch (e) {
        outputs = [];
        summary = '';
        updates.clear();
        logs = [];
        err = e instanceof Error ? e.message : String(e);
        bottom = true;
        renderStudio();
        return;
    }
    controller = new AbortController();
    running = true;
    bottom = true;
    err = '';
    summary = '';
    outputs = [];
    updates.clear();
    logs = [];
    renderStudio();
    const at = performance.now();
    try {
        const r = await execute(clone(w), { files: runtimeFiles, text: runtimeText, signal: controller.signal, log: m => {
                logs.push(m);
                if (logs.length > 1000)
                    logs.shift();
                if (running) {
                    const live = document.querySelector('#live-log');
                    if (live)
                        live.textContent = m;
                }
            } }, { concurrency: prefs.concurrency, stopOnError: prefs.stopOnError, runner: workerRunner, update: u => { updates.set(u.id, u); refreshExecution(); } });
        outputs = r.outputs;
        const duration = performance.now() - at;
        summary = `${controller.signal.aborted ? 'Cancelled' : r.failed ? 'Finished with errors' : outputs.length ? 'Completed' : 'Completed (no matching items)'} · ${outputs.length} outputs · ${(duration / 1000).toFixed(2)} s`;
        if (r.failed)
            err = [...updates.values()].filter(u => u.status === 'failed').map(u => `${registry.get(w.nodes.find(n => n.id === u.id).type).label}: ${u.message || 'Processing failed'}`).join(' • ');
        // Display the result even if browser storage is slow or unavailable.
        void db.history({ id: uid(), workflowId: w.id, date: new Date().toISOString(), duration, count: outputs.length, failed: r.failed }).catch(e => console.warn('Could not save run metadata', e));
        if (prefs.autoDownload && outputs.length && !r.failed && !controller.signal.aborted)
            await bulk();
    }
    catch (e) {
        err = e instanceof Error ? e.message : String(e);
    }
    finally {
        running = false;
        if (simpleMode) {
            renderStudio();
            document.querySelector('.simple-results')?.scrollIntoView({ block: 'nearest' });
        }
        else {
            refreshExecution();
            document.querySelector('.result-area')?.scrollIntoView({ block: 'nearest' });
        }
    }
}
function renderSimple(main) {
    clearInputPreview();
    dispose();
    main.replaceChildren();
    const back = button(quickMode ? 'All tools' : 'Templates', () => void navigate(quickMode ? 'tools' : 'templates'), 'ghost small');
    const edit = button('Edit workflow', () => { simpleMode = false; renderStudio(); requestAnimationFrame(fit); }, 'small', 'layout');
    edit.disabled = running;
    const save = button('Save workflow', () => { quickMode = false; try {
        localStorage.setItem('flowkit.active', w.id);
    }
    catch { } renderStudio(); schedule(); }, 'small');
    save.disabled = running;
    const runB = button(quickMode ? 'Run tool' : 'Run workflow', () => void run(), 'primary', 'play');
    runB.id = 'run';
    runB.disabled = running;
    const stop = button('Stop', () => controller?.abort(), 'small', 'stop');
    stop.id = 'stop';
    stop.disabled = !running;
    const controls = div('stack simple-card', div('row between', $('h2', '', 'Input'), $('span', 'step-index', '01')), runtimeControls());
    for (const n of w.nodes) {
        const d = registry.get(n.type);
        if (!d.fields.length)
            continue;
        const group = div('stack simple-parameters', $('h3', '', d.label), ...d.fields.map(f => fieldControl(n, f, true)));
        for (const el of group.querySelectorAll('input,select'))
            el.disabled = running;
        controls.append(group);
    }
    controls.append(div('row wrap', runB, stop), div('simple-status', statusContent()));
    const result = div('simple-card simple-results', resultsContent());
    const saveStatusEl = $('span', 'muted tiny', quickMode ? 'Not saved' : saveStatus);
    saveStatusEl.id = 'save-status';
    const heading = div('simple-heading', div('tool-heading-icon', icon(categoryIcon(registry.get(w.nodes[1]?.type || w.nodes[0]?.type)?.category || 'Logic'))), div('stack', $('p', 'eyebrow', quickMode ? 'Quick tool' : 'Workflow template'), $('h1', '', w.name), $('p', 'muted', w.description)));
    if (w.nodes.some(n => n.type === 'remove-background'))
        controls.append(div('tip', icon('image'), $('p', 'smalltext', 'Tip: use auto for plain backgrounds, or enter a hex color. Increase tolerance gradually; complex scenes may need a dedicated AI segmentation tool.')));
    const top = div('row between wrap', back, div('row wrap', saveStatusEl, ...(quickMode ? [save] : []), edit));
    main.append(div('page simple-page', top, heading, div('simple-grid', controls, result), div('privacy', icon('shield'), 'Processing stays on your device.')));
    inputPreview();
}
function renderStudio() {
    const main = document.querySelector('#main');
    if (!main)
        return;
    if (simpleMode) {
        renderSimple(main);
        return;
    }
    clearInputPreview();
    dispose();
    main.replaceChildren();
    const name = inp(w.name, 'Workflow name', s => {
        if (!s.trim())
            return;
        mutate(() => w.name = s.trim().slice(0, 256));
    });
    name.className = 'workflow-name';
    const saved = $('span', 'muted tiny', quickMode ? 'Quick tool · not saved' : saveStatus);
    saved.id = 'save-status';
    const u = ib('undo', 'Undo', () => undoAction()), r = ib('redo', 'Redo', () => undoAction(false));
    u.disabled = !undo.length || running;
    r.disabled = !redo.length || running;
    const runB = button('Run workflow', () => void run(), 'primary', 'play');
    runB.id = 'run';
    runB.disabled = running;
    const stop = button('Stop', () => controller?.abort(), '', 'stop');
    stop.id = 'stop';
    stop.disabled = !running;
    const toolbar = div('toolbar', name, saved, div('grow'), ib('panel', 'Toggle library', () => { left = !left; renderStudio(); }), ib('panel', 'Toggle inspector', () => { right = !right; renderStudio(); }), ib('layout', 'Auto layout', autoLayout), ib('fit', 'Fit canvas', fit), button('Simple view', () => { simpleMode = true; renderStudio(); }, 'small'), button(stepMode ? 'Canvas' : 'Steps', () => { stepMode = !stepMode; renderStudio(); }, 'small mobile-hide'), u, r, button('New', startNew, 'small'), button('Import', () => importFile(), 'small'), button('Export', () => exportWorkflow(), 'small', 'output'), ...(quickMode ? [button('Save workflow', () => {
            quickMode = false;
            try {
                localStorage.setItem('flowkit.active', w.id);
            }
            catch { }
            renderStudio();
            schedule();
        }, 'small')] : []), runB, stop);
    const work = div(`workspace ${left ? '' : 'no-left'} ${right ? '' : 'no-right'} ${stepMode ? 'step-mode' : ''}`);
    work.append(left ? library() : div('panel hidden'), canvas(), steps(), right ? div('panel inspector', ...inspectorContent()) : div('inspector hidden'));
    const execution = div(`execution ${bottom ? '' : 'collapsed'}`, ...executionContent());
    main.append(div('studio', toolbar, work, execution));
    applyView();
}
window.addEventListener('keydown', e => {
    if (page !== 'studio' || e.target.matches('input,textarea,select'))
        return;
    const mod = e.metaKey || e.ctrlKey;
    if (simpleMode) {
        if (mod && e.key === 'Enter') {
            e.preventDefault();
            void run();
        }
        return;
    }
    if (e.key === 'Delete') {
        e.preventDefault();
        delNodes();
    }
    if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoAction(!e.shiftKey);
    }
    if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicate();
    }
    if (mod && e.key === 'Enter') {
        e.preventDefault();
        void run();
    }
    if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (quickMode) {
            toast('Use Save workflow to keep this quick tool.');
            return;
        }
        void flush().then(() => toast('Local save requested'));
    }
});
window.addEventListener('online', () => {
    if (!running)
        render();
});
window.addEventListener('offline', () => {
    if (!running)
        render();
});
window.addEventListener('hashchange', () => {
    const p = location.hash.slice(1);
    if (p !== page && ['home', 'studio', 'workflows', 'templates', 'tools', 'settings'].includes(p) && !running) {
        page = p;
        render();
    }
});
async function init() {
    try {
        prefs = await db.getPrefs();
        workflows = await db.all();
        const p = location.hash.slice(1);
        if (['home', 'studio', 'workflows', 'templates', 'tools', 'settings'].includes(p))
            page = p;
        if (page === 'studio' && workflows.length) {
            let active = '';
            try {
                active = localStorage.getItem('flowkit.active') || '';
            }
            catch { }
            w = clone(workflows.find(x => x.id === active) || workflows.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))[0]);
        }
    }
    catch (e) {
        toast('Local storage unavailable: ' + String(e));
    }
    theme();
    render();
    if (page === 'studio')
        requestAnimationFrame(fit);
    if ('serviceWorker' in navigator) {
        try {
            const reg = await navigator.serviceWorker.register('./sw.js');
            waitingWorker = reg.waiting;
            if (waitingWorker)
                render();
            reg.addEventListener('updatefound', () => {
                const worker = reg.installing;
                worker?.addEventListener('statechange', () => {
                    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                        waitingWorker = worker;
                        if (!running)
                            render();
                    }
                });
            });
            let controlled = !!navigator.serviceWorker.controller;
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (controlled) {
                    void flush().then(() => location.reload());
                }
                controlled = true;
            });
        }
        catch (e) {
            console.warn('Offline cache unavailable', e);
        }
    }
}
void init().catch(e => { root.replaceChildren(div('page', $('h1', '', 'FlowKit could not start'), $('p', 'error', e instanceof Error ? e.message : String(e)), $('p', 'muted', 'Open the app through npm run preview at http://localhost:4173.'))); });
