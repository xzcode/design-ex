# Renderer benchmark

Run `node scripts/prepare-assets.mjs` once, then:

```sh
pnpm exec playwright install chromium
pnpm benchmark
```

A custom Chromium executable can be selected with `DESIGN_EX_CHROMIUM_PATH` (`CHROMIUM_PATH` is also accepted). On a machine
without a hardware GPU, `BENCHMARK_SOFTWARE_WEBGL=1` explicitly asks Chromium for
ANGLE SwiftShader and records that fact. The default run uses the browser's default
adapter; the result's WebGL renderer string must be inspected before drawing any
hardware performance conclusions.

The script starts Vite and Chromium in the same process tree, renders through the
production renderer and uses no production UI hooks. It measures 1,000 and 10,000
fully visible alternating rectangles/ellipses, all 7×7 logical pixels arranged on a
100-column grid, at zoom 0.7 in a 1,000×700 CSS-pixel viewport with DPR 1. Each backend
gets 20 warmup frames and 60 measured pan frames. Canvas grid is disabled. The document
contains no text, effects or images; results cannot be extrapolated to heavy mixed
production documents. CanvasKit's decoded-image and path/text caches do not contribute
to these simple-geometry cases.

The report includes arithmetic-mean and p95 renderer call time, observed request-
animation-frame loop FPS, exact visible count, WebGL adapter, WASM heap capacity and
browser UA. Renderer call time is not a synchronized GPU fence or end-to-end input
latency measurement. The script does not assert an FPS target. More complex effects,
DPR 2, native WebViews and physical hardware are separate benchmarks.

Default output: `benchmarks/results/renderer-latest.json`. Override with
`BENCHMARK_OUTPUT=/absolute/path.json` and `BENCHMARK_PORT=1422` if needed.
The first M0 result is preserved at `docs/milestones/M0_RENDERER_BENCHMARK.json`.

## Stability run

```sh
DESIGN_EX_CHROMIUM_PATH=/path/to/chromium node benchmarks/soak.mjs
```

The default run lasts **30 real minutes**. `SOAK_MINUTES` changes the duration for
smaller development checks; a shorter run does not satisfy the M0 30-minute gate.
The process writes a checkpoint every minute to
`docs/milestones/M0_BROWSER_SOAK.json` (`SOAK_OUTPUT` overrides the path), so a running
or interrupted job is never confused with a passed report. It starts its own Vite
server on port 1423 (`SOAK_PORT` overrides this).

The scene contains 800 rectangles/ellipses, 100 paths, 99 text nodes and one bitmap.
Continuous pan/zoom runs at a target cadence of 10 Hz. Text changes every 10 seconds,
path geometry every 30 seconds, and the canvas/renderer is disposed and recreated
every five minutes while switching between Skia software and WebGL/SwiftShader.
The browser exposes explicit GC for minute JS heap samples; WASM heap size reports
capacity, not active allocations. Cache counts and DOM canvas lifecycle are recorded
and checked against the actual scene population.

Source SHA-256 values are recorded at start and end. A source change, uncaught browser
error or leftover canvas changes the final status to `needs-review`. A passed browser
soak validates this workload and adapter only; it is not native-platform testing or
a general proof that every workload is free of memory leaks.
