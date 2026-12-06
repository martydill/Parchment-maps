# Rendering performance and WebGL

Findings from profiling `render()` and from a WebGL prototype of the
exploration fog, to answer: would converting the game to WebGL make it faster?

## How to profile

```sh
npm run profile:render                                   # all default configs
npm run profile:render -- --configs high,high+glfog      # Canvas vs WebGL fog
npm run profile:render -- --headed --channel chrome      # use a real GPU
```

The script loads a seeded automation voyage (`?automation=step`), sails it for
40 simulation seconds, then times a fixed run of frames and records a V8 CPU
profile. It writes `report.json`, one `.cpuprofile` per configuration (open it
in Chrome DevTools → Performance), and a screenshot to
`.context/render-profile/`.

- **record**: main-thread time of `render()`, which covers JavaScript plus
  Canvas 2D work done synchronously.
- **flush**: record time plus reading back one pixel, which waits for
  rasterization to finish.

A configuration is a tier (`low`, `medium`, `high`), optionally with `+webgl`
(the existing WebGL compositor) and/or `+glfog` (the WebGL fog prototype).

## Baseline (headless Chromium, software rendering)

1440 × 900 at device pixel ratio 1, 120 frames, seed `baseline`. In the cloud
container Chromium has no GPU: `chrome://gpu` reports _"Canvas: Software only"_,
and WebGL runs on SwiftShader, which emulates a GPU on the CPU. So these numbers
show the **software Canvas** case. Players get that case when their GPU is
blocklisted, in some VMs and remote desktops, and on older Linux drivers. Read
the numbers as relative costs, not as frame rates on a player's machine.

| Config     | render() mean | JavaScript | Native Canvas calls |    of which `drawImage` |
| ---------- | ------------: | ---------: | ------------------: | ----------------------: |
| low        |         46 ms |      11 ms |               44 ms |                   21 ms |
| medium     |        106 ms |      15 ms |              108 ms |                   98 ms |
| high       |        135 ms |      15 ms |              140 ms |                  127 ms |
| high+webgl |        224 ms |      17 ms |              238 ms | 126 ms (+100 ms upload) |

(JavaScript and native time come from the CPU profile, which also includes the
`step()` that advances the voyage. They add up to slightly more than
`render()`.)

On `high`, the `drawImage` time breaks down by caller as follows. Each caller
blits a full-viewport or soft layer:

| Caller                                  | ms / frame |
| --------------------------------------- | ---------: |
| depth wash (`depth-rendering.js` paint) |         34 |
| exploration fog (`renderFog`)           |         18 |
| underwater layer                        |         18 |
| sea surface buffer                      |         16 |
| weather (clouds, fog banks, rain)       |         16 |
| shallow caustics                        |         10 |
| sea light bands                         |          5 |

JavaScript is spread over many small functions. No single function costs more
than about 0.6 ms per frame (ship face painting, caustic contours, the
visibility polygon).

### What this means

1. **Where Canvas is software, the cost is compositing full-screen layers, not
   JavaScript.** More than 90% of a high-tier frame goes to alpha blending layers
   the size of the viewport. Shaders do exactly this kind of work cheaply. This
   is the only case where WebGL could bring large gains.
2. **On a hardware-accelerated Canvas, which is what most desktops and phones
   have, those `drawImage` calls already run on the GPU.** A straight port to
   WebGL would issue the same GPU work. The remaining main-thread cost, about
   11–16 ms of JavaScript per frame in this container, would not change.
   WebGL would not reduce it.
3. **Mixing WebGL with a software Canvas is expensive.** Each time pixels move
   between the two, the browser has to read the GL context back into CPU
   memory. The existing compositor's `texImage2D(canvas)` costs about 100 ms per frame
   here for that reason.

## Prototype: WebGL exploration fog

`src/webgl-fog.js` reimplements `renderFog` (wash gradient, paper grain, mist
banks, a 14 px Gaussian-feathered horizon cut-out, and ship clarity) as one
separable blur and one composite shader. The horizon mask is still drawn with
Canvas 2D and uploaded as a texture. The result is drawn into the frame where
the 2D fog canvas went, so the rest of the pipeline is unchanged.

Enable it with `?webglfog=1`. On a software WebGL renderer (SwiftShader,
llvmpipe, Microsoft Basic Render Driver), the game logs a message and keeps the
Canvas 2D fog. `?webglfog=force` skips that check for profiling. Any WebGL
failure, including a lost context, falls back to Canvas 2D.

Shared pure logic lives in `src/core/`:

- `fog-wash.js`: haze colour stops, now also used by the Canvas path.
- `blur-kernel.js`: Gaussian taps that use linear sampling.
- `webgl-fog-mode.js`: flag parsing and the software-renderer check.

**Visual parity.** On a `high` frame at 1280 × 800, the WebGL fog differs from
the Canvas fog by a mean of 0.4/255 per pixel and at most 7/255. The only
visible difference is a faint band at the top edge: the GPU blur clamps at the
screen edge, while the Canvas `blur()` filter fades to transparent there.

**Speed in this container (forced on):**

| Config | `renderFog` per frame (Canvas) | `renderFog` per frame (WebGL) |
| ------ | -----------------------------: | ----------------------------: |
| low    |                           7 ms |                         54 ms |
| high   |                          20 ms |                        141 ms |

Almost all of the WebGL time is the final `drawImage(webglCanvas)` into the
software 2D canvas. That call runs the emulated shaders and then reads back the
pixels (Chrome logs _"GPU stall due to ReadPixels"_). This is the worst case
for mixing WebGL and Canvas, which is why the software-renderer check exists.
On a GPU-accelerated Canvas, the upload and the `drawImage` are copies that
stay on the GPU, and the shaders themselves cost well under a millisecond, but
**this has not been measured here**. To measure it, run the profiler on a
machine with a GPU:

```sh
npm run profile:render -- --headed --channel chrome --configs high,high+glfog
```

## Recommendation

- **Don't rewrite the renderer in WebGL.** Most of the code (ships, ports,
  cities, terrain detail, labels, about 28,000 lines) is vector drawing, which
  Canvas 2D handles well, and on GPU-accelerated Canvas a port would not change
  the main-thread cost.
- **Software-Canvas players** gain most from cutting full-screen layers. The
  existing `low` tier already cuts compositing time by about a factor of 3. The
  biggest remaining single layer is the depth wash. Re-rendering it less often,
  or drawing it into the baked chart, would help everyone. Moving it to WebGL
  would not help these players, because of the readback.
- **GPU-accelerated players**: if a hardware profile shows the fog, depth wash,
  underwater and caustics layers costing a lot of GPU time, the prototype's
  approach can be extended to them. The largest win would come from rendering
  all of those soft layers in one WebGL pass under the 2D vector layer, rather
  than mixing per layer. Check JavaScript time first: at 11–16 ms per frame on
  this CPU, it is close to a 60 FPS budget on its own.
