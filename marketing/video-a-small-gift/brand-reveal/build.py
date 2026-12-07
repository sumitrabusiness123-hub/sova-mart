"""Build the 9:16 and 16:9 HyperFrames workspaces for the SOVA MART brand reveal.

Usage: python3 build.py <out_dir> <assets_dir>
  assets_dir must contain gsap.min.js and fonts/poppins-{500,600,800}.woff2
Then render each workspace with:
  npx hyperframes render --quality high --output <file>.mp4   (run inside the workspace)
"""
import random
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).parent
VARIANTS = {"9x16": (1080, 1920), "16x9": (1920, 1080)}


def bokeh(w, h, seed=7, n=18):
    rnd = random.Random(seed)  # fixed seed: same layout every render
    out = []
    for _ in range(n):
        size = rnd.randint(int(min(w, h) * 0.03), int(min(w, h) * 0.14))
        x, y = rnd.randint(-size // 2, w - size // 2), rnd.randint(-size // 2, h - size // 2)
        out.append(f'<div class="bokeh" style="left:{x}px;top:{y}px;width:{size}px;height:{size}px"></div>')
    return "\n        ".join(out)


def main(out_dir, assets_dir):
    tpl = (HERE / "template.html").read_text(encoding="utf-8")
    for name, (w, h) in VARIANTS.items():
        ws = Path(out_dir) / f"brand-reveal-{name}"
        if ws.exists():
            shutil.rmtree(ws)
        shutil.copytree(assets_dir, ws / "assets")
        html = (tpl.replace("__W__", str(w)).replace("__H__", str(h))
                   .replace("__U__", f"{min(w, h) / 100:.2f}").replace("__BOKEH__", bokeh(w, h)))
        (ws / "index.html").write_text(html, encoding="utf-8")
        print(ws)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
