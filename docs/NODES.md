# Adding a node

Every node lives in `src/nodes.ts` and is registered in `catalog` / `registry`.

Use `simple(id, label, category, description, inputKind, outputKind, fields, fn)` for a standard single-input/output transform. Example:

```ts
simple('example-reverse', 'Reverse text', 'Text',
  'Reverse Unicode code points.', 'text', 'text', [],
  async (items, _config, ctx) => map(items, ctx, async item =>
    textItem([...await asText(item)].reverse().join(''), item.name)));
```

Use `add` for explicit input and output port arrays. IDs are permanent and must be unique. A port kind is `file`, `image`, `text`, `table`, or `any`; image items are compatible with a generic file port. Use the `f` helper to declare parameter types, defaults, bounds and select options. Fields are used to generate the inspector and validate imports. Never place runtime user data in a config field when it belongs in the runtime input panel.

Processors receive typed item arrays, validated parameters, a cancellation signal, and a log function. Use `checkAbort` in loops, close decoded image bitmaps, avoid network requests, and return actual data. Workers are terminated on timeout or Stop. Do not execute imported JavaScript, evaluate expressions as code, create unsafe previews, or silently convert unsupported formats.

Add tests using `makeNode`, `direct` and `execute`; inspect the actual output content, not just successful status. If a browser API is needed, include a real browser test. Add a template to `src/templates.ts` if useful. Increment schema version only when a future migration is implemented; current imports deliberately reject unknown versions.
