# Architecture

## Components

```text
DOM / SVG Studio + step editor (main.ts)
        | graph definition, runtime file handles
        v
engine.ts: validation -> topological ordering -> scheduler
        | per-node typed inputs / configuration
        v
runner.ts -> dedicated module Worker (worker.ts)
        | registry execution in nodes.ts
        v
Blob / text / table items -> output panel and local downloads

storage.ts -> IndexedDB (definitions, preferences, run summaries)
public/sw.js + scripts/build.mjs -> versioned static cache
```

Graph definitions and runtime outputs are separate. `types.ts` defines a discriminated item union and typed ports. `nodes.ts` contains the registry; each definition supplies fields, port contracts, version and a real execution function. `engine.ts` validates endpoint identities, schemas, types, duplicate edges, DAG structure and required inputs. `any` is a dynamic port whose runtime items are verified against a downstream specific type. Nodes may fan out and multiple edges may feed the same port. Conditional routing uses two output ports. An empty branch skips downstream transforms; a failed/cancelled dependency skips its consumers. Stop-on-error prevents further scheduling after a failure but already running siblings may complete.

The scheduler releases consumed nonterminal output ports when their last dependent starts, and imposes a retained-output budget. Workers isolate expensive operations and are terminated on cancellation or timeout. Browser structured clone transports Blob data; ArrayBuffer transfer optimizations are not implemented. Output/inspect nodes and unconnected terminal ports are collected as results. No imported code executes.

`storage.ts` uses three IndexedDB object stores: `workflows`, `settings`, `history`. A small `localStorage` key remembers the active workflow ID for refresh recovery. No input/output bytes are persisted automatically. Autosave is debounced; a sudden refresh in the debounce window can lose the last edit. Imports validate first; application backup merging is not fully transactional across all records.

`public/index.html` supplies a restrictive meta CSP. The custom build compiles ES modules, copies assets and creates a service-worker cache key based on the content hashes. Service-worker updates wait for explicit activation when an existing controller is present. The same-origin static HTTP server is development-only; production uses a static host.

## Source map

- `main.ts`: page layout, canvas, inspector, runtime UI, workflow navigation, theme, PWA updates.
- `types.ts`: workflow/node/item/config definitions, conversion utilities.
- `engine.ts`: graph validation, connection construction, scheduling and import normalization.
- `nodes.ts`: processing registry and native image/PDF operations.
- `csv.ts`, `zip.ts`: data formats and safe archive parsing.
- `runner.ts`, `worker.ts`: dedicated browser worker lifecycle.
- `templates.ts`: reusable template declarations.
- `storage.ts`: IndexedDB operations and preferences.

The project is intentionally dependency-light because the package registry was unavailable during delivery. UI and graph interaction are implemented using DOM and SVG rather than React or React Flow. This trades some advanced graph ergonomics for a buildable static app. Future refactoring can preserve the independent engine and replace the UI layer.
