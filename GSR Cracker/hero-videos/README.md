# GSR Fireworks: homepage hero videos (HyperFrames)

Four 10-second fireworks loops for the homepage hero of gsrfireworks.in, made with
[HyperFrames](https://hyperframes.heygen.com) (HTML + GSAP rendered to MP4).

| # | Theme | File |
| --- | --- | --- |
| 1 | Golden Peony: gold bursts over a town skyline | `public_html/assets/video/hero-1.mp4` |
| 2 | Royal Red & Gold: red and gold chrysanthemums on a maroon sky | `hero-2.mp4` |
| 3 | Diwali Diyas: a row of diyas, flower-pot fountains and soft bursts | `hero-3.mp4` |
| 4 | Grand Finale: fast multicolour bursts, willows and crackling stars | `hero-4.mp4` |

Each video has a still poster (`hero-N.jpg`) for slow connections, data-saver mode and
visitors who prefer reduced motion. Choose which one plays in **Admin → Website content →
Homepage → Hero background video** (rotate all four, pick one, or turn off).

## How it works

- One composition, `index.html`, with a `variant` variable (1-4) picks the theme.
- Fireworks are drawn on a canvas by a small deterministic engine: every particle is a pure
  function of time, so HyperFrames can render any frame in any order.
- Every effect repeats with a 10-second period, so the last frame flows into the first and the
  video loops seamlessly on the website.
- No text in the videos: the website puts the headline and buttons on top.
- GSAP is vendored in `assets/` so renders do not depend on a CDN.

## Re-render

Needs Node.js and FFmpeg.

```bash
sh render-all.sh
```

Preview a single theme while editing (opens the HyperFrames studio):

```bash
npm run dev
```
