# M0 benchmark protocol

Targets are hypotheses to validate, not delivered performance claims.

| Scene | Measurement | Initial goal |
|---|---|---|
| 1,000 basic vector objects | Pan/zoom frame intervals and input delay | Smooth interaction near 60 Hz on named reference hardware |
| 10,000 basic vector objects | Visible/culled count, frame p50/p95/p99 | Record scaling and next bottleneck |
| 4K and 8K images + vectors | Decode time, render time, WASM/JS memory | Correct composition and bounded resource use |
| Complex hierarchy/text | Transform, clipping, text consistency | Correct same-document render/export |
| Repeated document open/close | Heap/resource plateau | No retained per-document resources after disposal |
| 30-minute editing cycle | Memory trend, crashes, GPU context events | Stable resource behavior on real target OS |

Record commit, OS/build, CPU, RAM, display resolution/DPR, browser or WebView
version, actual renderer/backend and driver string. A WebGL context may be
SwiftShader/llvmpipe: report software GPU emulation explicitly. CPU CanvasKit
fallback is a different condition and must be exercised separately.

Warm font/WASM loading before steady-state rendering measurements. Report cold
startup separately. Distinguish render function elapsed time, full animation
frame interval and input-to-visible latency. Rendering 60 calls per second is not
proof of 60 displayed frames. Include raw machine-readable results and scene
seed in `benchmarks/results/` when collected.

The benchmark harness must not change editor correctness or bypass normal scene
traversal solely to improve scores. Headless results are useful regression data;
they do not establish physical GPU or native desktop performance.
