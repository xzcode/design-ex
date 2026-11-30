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
