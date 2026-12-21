#!/usr/bin/env python3
"""Generate the HyperFrames composition (index.html) for the SOVAMART Facebook ad."""
import html, sys

OUT = sys.argv[1]
W, H = 1080, 1920

# Source cuts (seconds in source.mp4) and a punch-in scale per cut for jump-cut energy.
CUTS = [
    (1.05, 1.75, 1.00),   # Namaskar
    (3.15, 9.50, 1.06),   # I'm Rupak, welcome to Sova Mart, beautiful item arrived
    (20.55, 25.50, 1.00), # Bluetooth speaker, play your own songs, pink device
    (30.35, 36.35, 1.08), # lights demo
    (39.30, 41.35, 1.00), # press these two -> hello
    (43.00, 51.55, 1.05), # any song / anything, inbuilt recording
    (52.00, 57.00, 1.00), # new in our shop, gift for kids
    (68.55, 91.70, 1.00), # designs, camera-speaker, pairing, CTA, namaskar
]

# Captions in source time.
CAPS = [
    (1.10, 1.75, "নমস্কার!"),
    (3.15, 5.85, "আমি রূপক, সোভা মার্টে আপনাকে স্বাগত"),
    (5.85, 9.50, "আজ আমাদের স্টোরে এসেছে একটা বিউটিফুল আইটেম"),
    (20.55, 22.45, "ব্লুটুথ স্পিকার — নিজের গান চালান"),
    (22.45, 25.50, "এই দেখুন, পিংক কালারের ডিভাইস"),
    (30.35, 36.35, "খুব সুন্দর! দেখুন কেমন লাইট জ্বলে"),
    (39.30, 41.35, "এই দুটো চেপে ধরলে — হ্যালো!"),
    (43.00, 49.30, "যেকোনো গান, যেকোনো কথা এখানে বলতে পারবেন"),
    (49.30, 51.55, "স্পিকারে ইনবিল্ট রেকর্ডিং"),
    (52.00, 54.45, "আমাদের দোকানে নতুন এসেছে"),
    (54.45, 57.00, "বাচ্চাদের গিফটও দিতে পারবেন"),
    (68.55, 70.50, "কী সুন্দর প্রোডাক্ট দেখুন!"),
    (70.50, 72.50, "কত ডিজাইনের দেখুন"),
    (72.50, 76.45, "টয়েস ডিজাইন, ক্যামেরা ডিজাইন"),
    (76.45, 78.05, "মনে হচ্ছে ক্যামেরা?"),
    (78.05, 80.75, "এটা ক্যামেরা না — এটা স্পিকার!"),
    (80.75, 84.70, "পেয়ারিং হয়ে যাবে, কথাও বলা যাবে"),
]

# Feature chips (source time start/end, label).
CHIPS = [
    (20.6, 25.4, "BLUETOOTH SPEAKER"),
    (30.4, 36.3, "LED PARTY LIGHTS"),
    (39.3, 48.5, "WIRELESS MIC"),
    (48.5, 51.5, "INBUILT RECORDING"),
    (52.0, 57.0, "PERFECT GIFT FOR KIDS"),
    (70.5, 80.7, "MANY DESIGNS"),
    (80.8, 84.7, "PAIR & TALK"),
]

END_SRC = 85.0  # end card appears as he says "come to Sova Mart today"


def src_to_out(t):
    """Map a source time to output time (None if the source time was cut)."""
    acc = 0.0
    for a, b, _ in CUTS:
        if a <= t <= b:
            return acc + (t - a)
        acc += b - a
    return None


TOTAL = round(sum(b - a for a, b, _ in CUTS), 3)


def fmt(x):
    return f"{x:.3f}".rstrip("0").rstrip(".")


parts = []
acc = 0.0
for i, (a, b, z) in enumerate(CUTS):
    d = b - a
    parts.append(
        f'<video id="v{i}" class="clip shot" src="source.mp4" playsinline '
        f'data-start="{fmt(acc)}" data-duration="{fmt(d)}" data-media-start="{fmt(a)}" '
        f'data-track-index="0" data-has-audio="true" data-fade-in="0.03" data-fade-out="0.03" '
        f'style="transform: scale({z});"></video>'
    )
    acc += d

caps_html, caps_js = [], []
for i, (a, b, text) in enumerate(CAPS):
    s, e = src_to_out(a), src_to_out(b)
    assert s is not None and e is not None, (a, b)
    caps_html.append(
        f'<div id="cap{i}" class="clip cap" data-start="{fmt(s)}" data-duration="{fmt(e - s)}" '
        f'data-track-index="3"><span>{html.escape(text)}</span></div>'
    )
    caps_js.append(f'tl.from("#cap{i} span", {{y: 26, scale: 0.92, opacity: 0, duration: 0.22, ease: "back.out(2)"}}, {fmt(s)});')

chips_html, chips_js = [], []
for i, (a, b, text) in enumerate(CHIPS):
    s, e = src_to_out(a), src_to_out(b)
    assert s is not None and e is not None, (a, b)
    chips_html.append(
        f'<div id="chip{i}" class="clip chip-wrap" data-start="{fmt(s)}" data-duration="{fmt(e - s)}" '
        f'data-track-index="2"><div class="chip"><i></i>{html.escape(text)}</div></div>'
    )
    chips_js.append(f'tl.from("#chip{i} .chip", {{x: -380, opacity: 0, duration: 0.35, ease: "power3.out"}}, {fmt(s)});')
    chips_js.append(f'tl.to("#chip{i} .chip", {{x: -380, opacity: 0, duration: 0.25, ease: "power2.in"}}, {fmt(e - 0.25)});')

end_s = src_to_out(END_SRC)
end_d = TOTAL - end_s
hook_d = 3.2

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
      .clip {{ position: absolute; inset: 0; }}
      .shot {{ width: 100%; height: 100%; object-fit: cover; transform-origin: 50% 40%; }}

      /* Top brand bar (below the Reels header safe zone) */
      #brand {{ z-index: 20; }}
      .brand {{ position: absolute; top: 250px; left: 50%; transform: translateX(-50%);
        display: flex; align-items: center; gap: 18px; padding: 14px 34px 14px 16px;
        background: rgba(31, 42, 77, 0.88); border: 3px solid rgba(255,255,255,0.18);
        border-radius: 999px; box-shadow: 0 10px 30px rgba(0,0,0,0.35); white-space: nowrap; }}
      .brand img {{ width: 72px; height: 72px; border-radius: 18px; }}
      .brand b {{ font-weight: 800; font-size: 44px; letter-spacing: 3px; }}
      .brand small {{ display: block; font-weight: 600; font-size: 28px; color: #ffd24d; letter-spacing: 1px; margin-top: -6px; }}

      /* Hook */
      #hook {{ z-index: 25; }}
      .hook {{ position: absolute; top: 300px; left: 60px; right: 60px; text-align: center; }}
      .badge {{ display: inline-block; background: #ffd24d; color: #1f2a4d; font-weight: 800;
        font-size: 38px; padding: 8px 28px; border-radius: 14px; letter-spacing: 2px; transform: rotate(-3deg); }}
      .h1 {{ margin-top: 22px; font-weight: 800; font-size: 104px; line-height: 1.0;
        text-shadow: 0 6px 0 #c2410c, 0 14px 30px rgba(0,0,0,0.55); }}
      .h1 em {{ font-style: normal; color: #ff977d; text-shadow: 0 6px 0 #7c2d12, 0 14px 30px rgba(0,0,0,0.55); }}
      .h2 {{ margin-top: 26px; display: inline-block; font-weight: 700; font-size: 46px;
        font-family: "Hind Siliguri", sans-serif; background: rgba(0,0,0,0.6); padding: 10px 30px; border-radius: 16px; }}

      /* Feature chips */
      .chip-wrap {{ z-index: 22; }}
      .chip {{ position: absolute; top: 400px; left: 0; display: flex; align-items: center; gap: 18px;
        padding: 20px 40px 20px 60px; background: linear-gradient(90deg, #c2410c, #e0532f);
        font-weight: 800; font-size: 46px; letter-spacing: 1px; border-radius: 0 999px 999px 0;
        box-shadow: 0 10px 30px rgba(0,0,0,0.35); text-shadow: 0 2px 6px rgba(0,0,0,0.25); white-space: nowrap; }}
      .chip i {{ width: 22px; height: 22px; border-radius: 50%; background: #ffd24d; box-shadow: 0 0 0 6px rgba(255,210,77,0.35); }}

      /* Captions (above the bottom UI safe zone) */
      .cap {{ z-index: 24; }}
      .cap span {{ position: absolute; left: 130px; right: 130px; top: 1060px; text-align: center;
        font-family: "Hind Siliguri", sans-serif; font-weight: 700; font-size: 58px; line-height: 1.3;
        color: #fff; padding: 14px 30px; background: rgba(0,0,0,0.68); border-radius: 22px;
        -webkit-box-decoration-break: clone; box-decoration-break: clone; }}

      /* End card */
      #endcard {{ z-index: 30; }}
      .scrim {{ position: absolute; inset: 0; background: linear-gradient(180deg, rgba(31,42,77,0) 0%, rgba(31,42,77,0.55) 30%, rgba(20,27,52,0.92) 100%); }}
      .card {{ position: absolute; left: 110px; right: 130px; top: 560px; padding: 56px 50px 60px;
        background: #ffffff; color: #1f2a4d; border-radius: 44px; text-align: center;
        box-shadow: 0 30px 80px rgba(0,0,0,0.5); }}
      .card img {{ width: 150px; height: 150px; border-radius: 36px; margin-top: -130px; box-shadow: 0 14px 30px rgba(0,0,0,0.35); }}
      .card .name {{ font-weight: 800; font-size: 84px; letter-spacing: 5px; line-height: 1; margin-top: 18px; }}
      .card .tag {{ font-weight: 600; font-size: 34px; color: #64748b; margin-top: 10px; }}
      .card .bn {{ font-family: "Hind Siliguri", sans-serif; font-weight: 700; font-size: 52px; color: #c2410c; margin-top: 26px; line-height: 1.25; }}
      .card .wa {{ display: inline-flex; align-items: center; gap: 18px; margin-top: 34px; padding: 22px 44px;
        background: #128c4a; color: #fff; border-radius: 999px; font-weight: 800; font-size: 46px; box-shadow: 0 10px 24px rgba(37,211,102,0.45); }}
      .card .wa svg {{ width: 54px; height: 54px; }}
      .card .addr {{ font-weight: 600; font-size: 30px; color: #475569; margin-top: 26px; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{fmt(TOTAL)}" data-width="{W}" data-height="{H}">
      {chr(10).join('      ' + p for p in parts).strip()}

      <div id="brand" class="clip" data-start="{fmt(hook_d - 0.2)}" data-duration="{fmt(end_s - hook_d + 0.2)}" data-track-index="1">
        <div class="brand"><img src="logo.svg" alt="" /><div><b>SOVAMART</b><small>GIFT &amp; TOY SHOP · DHUPGURI</small></div></div>
      </div>

      <div id="hook" class="clip" data-start="0" data-duration="{fmt(hook_d)}" data-track-index="2">
        <div class="hook">
          <div class="badge">NEW ARRIVAL</div>
          <div class="h1">KARAOKE<br /><em>SPEAKER</em></div>
          <div class="h2">ওয়্যারলেস মাইক সহ 🎤</div>
        </div>
      </div>

      {chr(10).join('      ' + c for c in chips_html).strip()}

      {chr(10).join('      ' + c for c in caps_html).strip()}

      <div id="endcard" class="clip" data-start="{fmt(end_s)}" data-duration="{fmt(end_d)}" data-track-index="4">
        <div class="scrim"></div>
        <div class="card">
          <img src="logo.svg" alt="" />
          <div class="name">SOVAMART</div>
          <div class="tag">Gift &amp; Toy Shop · Dhupguri, Jalpaiguri</div>
          <div class="bn">আজই চলে আসুন সোভা মার্টে!</div>
          <div class="wa"><svg viewBox="0 0 24 24" fill="#fff"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z"/></svg>93325 00230</div>
          <div class="addr">Order on WhatsApp · Visit our store</div>
        </div>
      </div>
    </div>

    <script>
      const tl = gsap.timeline({{ paused: true }});
      // Brand bar
      tl.from("#brand .brand", {{ y: -60, opacity: 0, duration: 0.5, ease: "power3.out" }}, {fmt(hook_d - 0.2)});
      // Hook
      tl.from("#hook .badge", {{ scale: 0, opacity: 0, duration: 0.35, ease: "back.out(3)" }}, 0.05);
      tl.from("#hook .h1", {{ scale: 1.6, opacity: 0, duration: 0.45, ease: "power4.out" }}, 0.15);
      tl.from("#hook .h2", {{ y: 40, opacity: 0, duration: 0.4, ease: "power3.out" }}, 0.5);
      tl.to("#hook .h1 em", {{ scale: 1.08, duration: 0.3, yoyo: true, repeat: 3, ease: "sine.inOut", transformOrigin: "50% 50%" }}, 0.9);
      tl.to("#hook .hook", {{ y: -40, opacity: 0, duration: 0.3, ease: "power2.in" }}, {fmt(hook_d - 0.3)});
      // Feature chips
      {chr(10).join('      ' + c for c in chips_js).strip()}
      // Captions
      {chr(10).join('      ' + c for c in caps_js).strip()}
      // End card
      tl.from("#endcard .scrim", {{ opacity: 0, duration: 0.5 }}, {fmt(end_s)});
      tl.from("#endcard .card", {{ y: 400, opacity: 0, duration: 0.6, ease: "back.out(1.4)" }}, {fmt(end_s + 0.1)});
      tl.from("#endcard .wa", {{ scale: 0.6, opacity: 0, duration: 0.4, ease: "back.out(3)" }}, {fmt(end_s + 0.6)});
      tl.to("#endcard .wa", {{ scale: 1.07, duration: 0.35, yoyo: true, repeat: 7, ease: "sine.inOut" }}, {fmt(end_s + 1.1)});
      window.__timelines = window.__timelines || {{}};
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
"""
open(OUT, "w").write(doc)
print("total", TOTAL, "endcard at", end_s)
