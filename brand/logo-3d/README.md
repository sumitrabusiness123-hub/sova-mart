# Sova Mart 3D logo

A 3D version of the Sova Mart owl logo: a gold, extruded **SOVA** with **MART**, the swoosh and the sparkle, and the owl in gold glasses. Built and rendered with three.js.

| File | Use |
| --- | --- |
| `sovamart-logo-3d-header.png` | Website header logo (transparent, wide). Upload in Admin → Website design → Logo |
| `sovamart-logo-3d.png` | Main logo, transparent (posters, social media, packaging) |
| `sovamart-logo-3d-dark.jpg` | Main logo on the navy brand background |
| `sovamart-icon-3d.png` | Owl mascot alone, transparent |
| `sovamart-app-icon.png`, `icon-512.png`, `apple-touch-icon.png` | App / home-screen icons |
| `favicon.ico`, `favicon.png` | Browser tab icon. Upload in Admin → Website design → Favicon |
| `preview.png` | All versions on white and dark backgrounds |

## Re-rendering

`source/logo.html` is the 3D scene (`?layout=stacked|horizontal|icon`, `&bg=0f1424` for a solid background, `&spin=1` to animate it).
From `source/`: `npm i three@0.160.0`, serve the folder (`python3 -m http.server 8901`), then `node render.js '[["stacked","layout=stacked",2400,2000]]'` and `python3 export.py`.
