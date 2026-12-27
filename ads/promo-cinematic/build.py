#!/usr/bin/env python3
"""Build the cinematic SOVAMART promo (HyperFrames composition) from promo.json.

Usage: python3 build.py [promo.json] [index.html]
"""
import html, json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CFG = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else HERE / "promo.json").read_text())
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else HERE / "index.html")
W, H = 1080, 1920
NAVY, NAVY_D, CORAL, CREAM, GOLD = "#2b3a67", "#141b34", "#ff7a59", "#fffdf8", "#ffd24d"
HOOK_D = 2.6  # opening title length (seconds)
XF = 0.3  # cross-dissolve between shots (seconds)


def fmt(x):
    return f"{x:.3f}".rstrip("0").rstrip(".") or "0"


def esc(s):
    return html.escape(s or "")


src = CFG["source"]
shots = CFG["shots"]
has_audio = "true" if CFG.get("source_has_audio", True) else "false"

# Shot layout: each shot overlaps the previous one by XF for a dissolve.
starts, t = [], 0.0
for i, s in enumerate(shots):
    d = s["out"] - s["in"]
    starts.append(t)
    t += d - (XF if i < len(shots) - 1 else 0)
SHOTS_END = t
END_S = CFG["endcard"]["seconds"]
TOTAL = round(SHOTS_END + END_S, 3)

MOVES = {  # GSAP from -> to for a slow camera move on each shot
    "push": ("scale: 1.0, x: 0", "scale: 1.12, x: 0"),
    "pull": ("scale: 1.14, x: 0", "scale: 1.02, x: 0"),
    "drift": ("scale: 1.08, x: -30", "scale: 1.08, x: 30"),
}

vids, js = [], []
for i, s in enumerate(shots):
    d = s["out"] - s["in"]
    st = starts[i]
    fin = 0 if i == 0 else XF
    fout = 0 if i == len(shots) - 1 else XF
    vids.append(
        f'<video id="v{i}" class="shot" src="{esc(src)}" playsinline data-start="{fmt(st)}" data-duration="{fmt(d)}" '
        f'data-media-start="{fmt(s["in"])}" data-track-index="{i % 2}" data-has-audio="{has_audio}" '
        f'data-fade-in="{fmt(fin)}" data-fade-out="{fmt(fout)}" data-layout-allow-overflow></video>'
    )
    a, b = MOVES.get(s.get("move", "push"), MOVES["push"])
    js.append(f'tl.fromTo("#v{i}", {{{a}}}, {{{b}, duration: {fmt(d)}, ease: "none"}}, {fmt(st)});')
    if i > 0:
        js.append(f'tl.from("#v{i}", {{opacity: 0, duration: {fmt(XF)}, ease: "none"}}, {fmt(st)});')
        # soft light-leak flash on each cut
        js.append(f'tl.fromTo("#leak", {{opacity: 0, x: -200}}, {{opacity: 0.55, x: 0, duration: {fmt(XF * 0.6)}, ease: "sine.out", immediateRender: false}}, {fmt(st - 0.05)});')
        js.append(f'tl.to("#leak", {{opacity: 0, x: 200, duration: {fmt(XF)}, ease: "sine.in"}}, {fmt(st + XF * 0.55)});')

# Feature titles and captions follow their shot.
feats, caps = [], []
for i, s in enumerate(shots):
    st = starts[i] + (0 if i == 0 else XF * 0.5)
    en = starts[i] + (s["out"] - s["in"]) - (XF if i < len(shots) - 1 else 0.1)
    if i == 0:
        st = max(st, HOOK_D)
    dur = max(0.6, en - st)
    if s.get("feature"):
        feats.append(
            f'<div id="f{i}" class="clip feat" data-start="{fmt(st + 0.15)}" data-duration="{fmt(dur - 0.15)}" data-track-index="3">'
            f'<div class="ft"><i></i><span>{esc(s["feature"])}</span><i></i></div></div>'
        )
        js.append(f'tl.from("#f{i} .ft span", {{scale: 1.25, opacity: 0, filter: "blur(10px)", duration: 0.7, ease: "power3.out"}}, {fmt(st + 0.15)});')
        js.append(f'tl.from("#f{i} .ft i", {{scaleX: 0, duration: 0.6, ease: "power3.out"}}, {fmt(st + 0.3)});')
        js.append(f'tl.to("#f{i} .ft", {{opacity: 0, y: -16, duration: 0.3, ease: "power2.in"}}, {fmt(st + dur - 0.3)});')
    if s.get("caption"):
        cdur = dur
        if i == len(shots) - 1 and CFG["offer"].get("show"):
            cdur = max(0.6, dur - CFG["offer_seconds"])
        caps.append(
            f'<div id="c{i}" class="clip cap" data-start="{fmt(st)}" data-duration="{fmt(cdur)}" data-track-index="4">'
            f'<span>{esc(s["caption"])}</span></div>'
        )
        js.append(f'tl.from("#c{i} span", {{y: 24, opacity: 0, duration: 0.4, ease: "power3.out"}}, {fmt(st)});')
        js.append(f'tl.to("#c{i} span", {{opacity: 0, duration: 0.2}}, {fmt(st + cdur - 0.2)});')

hook = CFG["hook"]
offer = CFG["offer"]
OFF_S = SHOTS_END - CFG["offer_seconds"]
end = CFG["endcard"]

music = ""
if CFG.get("music"):
    music = (f'<audio id="music" src="{esc(CFG["music"])}" data-start="0" data-duration="{fmt(TOTAL)}" '
             f'data-track-index="9" data-volume="{CFG.get("music_volume", 0.35)}" data-fade-out="1.2"></audio>')

offer_html = ""
if offer.get("show"):
    offer_html = f"""
      <div id="offer" class="clip" data-start="{fmt(OFF_S)}" data-duration="{fmt(CFG['offer_seconds'])}" data-track-index="5">
        <div class="ofr"><div class="ol">{esc(offer['label'])}</div><div class="op">{esc(offer['price'])}</div><div class="on">{esc(offer.get('note'))}</div></div>
      </div>"""
    js.append(f'tl.from("#offer .ofr", {{y: 120, opacity: 0, duration: 0.55, ease: "back.out(1.6)"}}, {fmt(OFF_S)});')
    js.append(f'tl.from("#offer .op", {{scale: 0.5, opacity: 0, duration: 0.5, ease: "back.out(2.5)"}}, {fmt(OFF_S + 0.3)});')
    js.append(f'tl.to("#offer .ofr", {{opacity: 0, scale: 0.94, duration: 0.3, ease: "power2.in"}}, {fmt(SHOTS_END - 0.3)});')

last = shots[-1]
end_bg_media = max(0.0, last["out"] - END_S)

doc = f"""<!doctype html>
<html lang="bn">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={W}, height={H}" />
    <script src="gsap.min.js"></script>
    <style>
      @font-face {{ font-family: "Hind Siliguri"; font-weight: 700; src: url(fonts/hind-bn-700.woff2) format("woff2"); unicode-range: U+0951-0952, U+0964-0965, U+0980-09FE, U+200C-200D, U+20B9, U+25CC; }}
      @font-face {{ font-family: "Hind Siliguri"; font-weight: 700; src: url(fonts/hind-latin-700.woff2) format("woff2"); unicode-range: U+0000-00FF, U+2000-206F; }}
      @font-face {{ font-family: "Poppins"; font-weight: 600; src: url(fonts/poppins-600.woff2) format("woff2"); }}
      @font-face {{ font-family: "Poppins"; font-weight: 800; src: url(fonts/poppins-800.woff2) format("woff2"); }}
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: {W}px; height: {H}px; overflow: hidden; background: #000; }}
      body {{ font-family: "Poppins", "Hind Siliguri", sans-serif; color: #fff; }}
      .clip {{ position: absolute; inset: 0; overflow: hidden; }}
      /* Cinematic grade: a touch more contrast, warmth and saturation */
      .shot {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
        filter: contrast(1.08) saturate(1.12) brightness(0.98) sepia(0.06); transform-origin: 50% 45%; }}

      /* Overlays: teal/orange split tone, vignette, grain, letterbox, light leak */
      #grade {{ z-index: 10; background: linear-gradient(180deg, rgba(20,40,70,0.22), rgba(0,0,0,0) 35%, rgba(0,0,0,0) 60%, rgba(255,122,89,0.10)); mix-blend-mode: soft-light; }}
      #vig {{ z-index: 11; background: radial-gradient(ellipse 75% 60% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.62) 100%); }}
      #grain {{ z-index: 12; opacity: 0.09; mix-blend-mode: overlay;
        background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"); }}
      #leak {{ z-index: 13; opacity: 0; mix-blend-mode: screen;
        background: radial-gradient(ellipse 60% 45% at 85% 30%, rgba(255,170,110,0.9), rgba(255,122,89,0.35) 45%, rgba(0,0,0,0) 75%); }}
      .bar {{ position: absolute; left: 0; right: 0; height: 230px; background: #000; z-index: 40; }}
      .bar.t {{ top: 0; }} .bar.b {{ bottom: 0; }}

      /* Hook */
      #hook {{ z-index: 30; }}
      .hk {{ position: absolute; left: 120px; right: 120px; top: 600px; text-align: center; }}
      .hkbg {{ position: absolute; inset: 0; background: radial-gradient(ellipse 80% 45% at 50% 42%, rgba(10,14,30,0.72), rgba(10,14,30,0.25) 70%, rgba(0,0,0,0)); }}
      .hk .k {{ display: inline-block; font-weight: 600; font-size: 30px; letter-spacing: 12px; color: {GOLD};
        padding: 10px 0 10px 12px; border-top: 2px solid rgba(255,210,77,0.7); border-bottom: 2px solid rgba(255,210,77,0.7); }}
      .hk .l1 {{ margin-top: 40px; font-weight: 800; font-size: 64px; letter-spacing: 14px; color: {CREAM}; }}
      .hk .l2 {{ font-weight: 800; font-size: 138px; line-height: 0.95; letter-spacing: 2px; color: #fff;
        text-shadow: 0 20px 60px rgba(0,0,0,0.55); }}
      .hk .bn {{ margin-top: 30px; font-family: "Hind Siliguri", sans-serif; font-weight: 700; font-size: 50px; color: {CREAM}; }}
      .hk .sweep {{ position: absolute; inset: -40px -200px; background: linear-gradient(100deg, rgba(255,255,255,0) 40%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0) 60%); mix-blend-mode: overlay; }}

      /* Brand bug (top-right, inside the Reels safe zone) */
      #bug {{ z-index: 31; }}
      .bg {{ position: absolute; top: 300px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 14px;
        font-weight: 800; font-size: 30px; letter-spacing: 6px; color: rgba(255,255,255,0.92); }}
      .bg img {{ width: 54px; height: 54px; border-radius: 14px; }}

      /* Feature titles */
      .feat {{ z-index: 32; }}
      .ft {{ position: absolute; left: 0; right: 0; top: 820px; display: flex; align-items: center; justify-content: center; gap: 26px; }}
      .ft span {{ font-weight: 800; font-size: 52px; letter-spacing: 6px; color: #fff; text-shadow: 0 2px 4px rgba(0,0,0,0.8), 0 8px 30px rgba(0,0,0,0.7); white-space: nowrap; }}
      .ft i {{ display: block; width: 44px; height: 4px; background: {CORAL}; }}

      /* Captions */
      .cap {{ z-index: 33; }}
      .cap span {{ position: absolute; left: 140px; right: 140px; top: 1020px; text-align: center; padding: 10px 26px; border-radius: 20px; background: rgba(10,14,30,0.55);
        font-family: "Hind Siliguri", sans-serif; font-weight: 700; font-size: 56px; line-height: 1.3; color: #fff;
        text-shadow: 0 3px 0 rgba(0,0,0,0.5), 0 8px 26px rgba(0,0,0,0.75); }}

      /* Offer */
      #offer {{ z-index: 34; }}
      .ofr {{ position: absolute; left: 170px; right: 170px; top: 1040px; padding: 34px 30px 38px; text-align: center;
        background: rgba(20,27,52,0.82); border: 2px solid rgba(255,210,77,0.55); border-radius: 30px; box-shadow: 0 30px 70px rgba(0,0,0,0.5); }}
      .ofr .ol {{ font-weight: 600; font-size: 30px; letter-spacing: 10px; color: {GOLD}; }}
      .ofr .op {{ font-weight: 800; font-size: 120px; line-height: 1.05; color: #fff; }}
      .ofr .on {{ font-family: "Hind Siliguri", sans-serif; font-weight: 700; font-size: 40px; color: {CORAL}; }}

      /* End card */
      #endcard {{ z-index: 35; }}
      #vend {{ z-index: 34;  filter: blur(26px) brightness(0.55) saturate(1.2); transform: scale(1.2); }}
      .escrim {{ position: absolute; inset: 0; background: linear-gradient(180deg, rgba(43,58,103,0.55), rgba(20,27,52,0.94)); }}
      .card {{ position: absolute; left: 140px; right: 140px; top: 430px; text-align: center; }}
      .card img {{ width: 170px; height: 170px; border-radius: 40px; box-shadow: 0 20px 50px rgba(0,0,0,0.5); }}
      .card .nm {{ margin-top: 34px; font-weight: 800; font-size: 92px; letter-spacing: 8px; line-height: 1; }}
      .card .rule {{ width: 120px; height: 4px; background: {CORAL}; margin: 30px auto 0; }}
      .card .tg {{ margin-top: 26px; font-weight: 600; font-size: 28px; letter-spacing: 1px; color: rgba(255,253,248,0.8); }}
      .card .bn {{ margin-top: 40px; font-family: "Hind Siliguri", sans-serif; font-weight: 700; font-size: 60px; color: {CREAM}; }}
      .card .wa {{ display: inline-flex; align-items: center; gap: 18px; margin-top: 40px; padding: 24px 50px;
        background: #128c4a; color: #fff; border-radius: 999px; font-weight: 800; font-size: 50px; box-shadow: 0 14px 34px rgba(18,140,74,0.5); }}
      .card .wa svg {{ width: 58px; height: 58px; }}
      .card .ft2 {{ margin-top: 28px; font-weight: 600; font-size: 30px; color: rgba(255,253,248,0.7); }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{fmt(TOTAL)}" data-width="{W}" data-height="{H}">
      {chr(10).join('      ' + v for v in vids).strip()}

      <div id="grade" class="clip" data-start="0" data-duration="{fmt(TOTAL)}" data-track-index="10"></div>
      <div id="vig" class="clip" data-start="0" data-duration="{fmt(TOTAL)}" data-track-index="11"></div>
      <div id="grain" class="clip" data-start="0" data-duration="{fmt(TOTAL)}" data-track-index="12"></div>
      <div id="leak" class="clip" data-start="0" data-duration="{fmt(TOTAL)}" data-track-index="13"></div>
      <div id="bars" class="clip" data-layout-allow-overflow data-start="0" data-duration="{fmt(TOTAL)}" data-track-index="14"><div class="bar t"></div><div class="bar b"></div></div>

      <div id="hook" class="clip" data-start="0" data-duration="{fmt(HOOK_D)}" data-track-index="2">
        <div class="hkbg"></div><div class="hk"><div class="k">{esc(hook['kicker'])}</div><div class="l1">{esc(hook['line1'])}</div><div class="l2">{esc(hook['line2'])}</div><div class="bn">{esc(hook.get('bn'))}</div><div class="sweep" data-layout-allow-overflow></div></div>
      </div>

      <div id="bug" class="clip" data-start="{fmt(HOOK_D)}" data-duration="{fmt(SHOTS_END - HOOK_D)}" data-track-index="6">
        <div class="bg"><img src="logo.svg" alt="" />SOVAMART</div>
      </div>

      {chr(10).join('      ' + f for f in feats).strip()}

      {chr(10).join('      ' + c for c in caps).strip()}
      {offer_html}

      <video id="vend" class="shot eb" src="{esc(src)}" playsinline muted data-start="{fmt(SHOTS_END)}" data-duration="{fmt(END_S)}" data-media-start="{fmt(end_bg_media)}" data-track-index="8" data-has-audio="false" data-layout-allow-overflow></video>
      <div id="endcard" class="clip" data-start="{fmt(SHOTS_END)}" data-duration="{fmt(END_S)}" data-track-index="7">
        <div class="escrim"></div>
        <div class="card">
          <img src="logo.svg" alt="" />
          <div class="nm">{esc(end['name'])}</div>
          <div class="rule"></div>
          <div class="tg">{esc(end['tag'])}</div>
          <div class="bn">{esc(end['bn'])}</div>
          <div class="wa"><svg viewBox="0 0 24 24" fill="#fff"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z"/></svg>{esc(end['whatsapp'])}</div>
          <div class="ft2">{esc(end['foot'])}</div>
        </div>
      </div>
      {music}
    </div>

    <script>
      const tl = gsap.timeline({{ paused: true }});
      // Letterbox opens after the hook, closes again for the end card
      tl.fromTo(".bar.t", {{y: 0}}, {{y: -230, duration: 0.9, ease: "power3.inOut"}}, {fmt(HOOK_D - 0.4)});
      tl.fromTo(".bar.b", {{y: 0}}, {{y: 230, duration: 0.9, ease: "power3.inOut"}}, {fmt(HOOK_D - 0.4)});
      tl.to(".bar.t", {{y: -120, duration: 0.8, ease: "power3.inOut"}}, {fmt(SHOTS_END - 0.2)});
      tl.to(".bar.b", {{y: 120, duration: 0.8, ease: "power3.inOut"}}, {fmt(SHOTS_END - 0.2)});
      // Grain shimmer (deterministic)
      tl.to("#grain", {{backgroundPosition: "300px 900px", duration: {fmt(TOTAL)}, ease: "steps({int(TOTAL * 12)})"}}, 0);
      // Hook
      tl.from("#hook .k", {{opacity: 0, scale: 1.2, duration: 0.6, ease: "power3.out"}}, 0.1);
      tl.from("#hook .l1", {{opacity: 0, y: 30, filter: "blur(8px)", duration: 0.6, ease: "power3.out"}}, 0.3);
      tl.from("#hook .l2", {{opacity: 0, scale: 1.35, filter: "blur(18px)", duration: 0.8, ease: "expo.out"}}, 0.45);
      tl.from("#hook .bn", {{opacity: 0, y: 24, duration: 0.5, ease: "power3.out"}}, 0.9);
      tl.fromTo("#hook .sweep", {{x: -900}}, {{x: 900, duration: 1.0, ease: "power2.inOut"}}, 0.9);
      tl.to("#hook .hk", {{opacity: 0, scale: 1.06, filter: "blur(10px)", duration: 0.4, ease: "power2.in"}}, {fmt(HOOK_D - 0.4)});
      // Brand bug
      tl.from("#bug .bg", {{opacity: 0, x: 40, duration: 0.6, ease: "power3.out"}}, {fmt(HOOK_D)});
      // Shots, features, captions, offer
      {chr(10).join('      ' + j for j in js).strip()}
      // End card
      tl.from("#endcard, #vend", {{opacity: 0, duration: 0.5, ease: "none"}}, {fmt(SHOTS_END)});
      tl.from("#endcard .card img", {{scale: 0.6, opacity: 0, duration: 0.6, ease: "back.out(2)"}}, {fmt(SHOTS_END + 0.2)});
      tl.from("#endcard .nm", {{opacity: 0, scale: 1.2, filter: "blur(10px)", duration: 0.8, ease: "power3.out"}}, {fmt(SHOTS_END + 0.35)});
      tl.from("#endcard .rule", {{scaleX: 0, duration: 0.5, ease: "power3.out"}}, {fmt(SHOTS_END + 0.7)});
      tl.from("#endcard .tg, #endcard .bn", {{opacity: 0, y: 24, duration: 0.5, stagger: 0.12, ease: "power3.out"}}, {fmt(SHOTS_END + 0.8)});
      tl.from("#endcard .wa", {{scale: 0.6, opacity: 0, duration: 0.45, ease: "back.out(3)"}}, {fmt(SHOTS_END + 1.15)});
      tl.from("#endcard .ft2", {{opacity: 0, duration: 0.4}}, {fmt(SHOTS_END + 1.4)});
      tl.to("#endcard .wa", {{scale: 1.06, duration: 0.4, yoyo: true, repeat: 3, ease: "sine.inOut"}}, {fmt(SHOTS_END + 1.7)});
      window.__timelines = window.__timelines || {{}};
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
"""
OUT.write_text(doc)
print(f"shots end {SHOTS_END:.2f}s, total {TOTAL}s -> {OUT.name}")
