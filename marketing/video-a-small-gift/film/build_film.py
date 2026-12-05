"""Builds the 60 s illustrated film "A Small Gift, A Thousand Smiles" as HyperFrames workspaces.

Usage: python3 build_film.py <out_dir> <assets_dir>
  assets_dir: gsap.min.js + fonts/ (poppins-{500,600,800}.woff2, noto-sans-bengali-bengali-{500,700}-normal.woff2)
Creates <out_dir>/film-9x16 and <out_dir>/film-16x9; render each with
  npx hyperframes render --quality high --output <file>.mp4
All art is vector (SVG) drawn here; every random layout uses a fixed seed so renders are repeatable.
The stage is a 1600x1600 viewBox cropped with "slice": the central 900x900 is safe in both aspect ratios.
"""
import random
import shutil
import sys
from pathlib import Path

VARIANTS = {"9x16": (1080, 1920), "16x9": (1920, 1080)}

PALETTE = ["#ff7a59", "#2b3a67", "#f2c14e", "#4cb5ae", "#e85d75", "#7d6bd6", "#5cb85c", "#3d9be9", "#ff9f43"]

SUBS = [  # start, end, Bengali, English
    (0.5, 5.8, "প্রতিটি শিশুর চোখে লুকিয়ে থাকে হাজারো স্বপ্ন।", "In every child's eyes hide a thousand dreams."),
    (9.4, 12.1, "মা, এই গাড়িটা আমার খুব পছন্দ!", "Maa, I really love this car!"),
    (18.7, 21.9, "দেখি সোনা, চেষ্টা করব।", "Let's see, sweetheart. I'll try."),
    (30.0, 33.8, "তোমার জন্য একটা ছোট্ট সারপ্রাইজ!", "A little surprise, just for you!"),
    (43.4, 46.0, "আপনাকে অনেক ধন্যবাদ!", "Thank you so much!"),
    (46.4, 49.6, "উপহার শুধু জিনিস নয়,", "A gift isn't just a thing."),
    (49.7, 53.0, "উপহার হলো ভালোবাসা, অনুভূতি আর হাজারো হাসির গল্প।", "It is love, feeling, and a story of a thousand smiles."),
]


# ---------------------------------------------------------------- generated decor
def toys(seed, shelf_ys, x0, x1, scale=1.0, bright=False):
    rnd = random.Random(seed)
    out = []
    for sy in shelf_ys:
        x = x0 + rnd.randint(0, 30)
        while x < x1 - 60:
            kind = rnd.choice(["ball", "blocks", "teddy", "gift", "train", "ball", "gift", "doll"])
            c, c2 = rnd.choice(PALETTE), rnd.choice(PALETTE)
            s = scale * rnd.uniform(0.8, 1.15)
            if kind == "ball":
                r = 34 * s
                out.append(f'<circle cx="{x+r:.0f}" cy="{sy-r:.0f}" r="{r:.0f}" fill="{c}"/>'
                           f'<path d="M{x:.0f} {sy-r:.0f} Q{x+r:.0f} {sy-r-18*s:.0f} {x+2*r:.0f} {sy-r:.0f}" stroke="#fff" stroke-opacity=".5" stroke-width="5" fill="none"/>'
                           f'<circle cx="{x+r*0.65:.0f}" cy="{sy-r*1.35:.0f}" r="{r*0.22:.0f}" fill="#fff" opacity=".45"/>')
                x += 2 * r + rnd.randint(14, 34)
            elif kind == "blocks":
                b = 40 * s
                for i in range(rnd.randint(2, 3)):
                    out.append(f'<rect x="{x+(i%2)*6:.0f}" y="{sy-b*(i+1):.0f}" width="{b:.0f}" height="{b:.0f}" rx="5" fill="{rnd.choice(PALETTE)}"/>')
                x += b + rnd.randint(18, 36)
            elif kind == "teddy":
                t = s
                cx = x + 46 * t
                out.append(f'<g fill="#b9844f"><ellipse cx="{cx:.0f}" cy="{sy-42*t:.0f}" rx="{40*t:.0f}" ry="{44*t:.0f}"/>'
                           f'<circle cx="{cx:.0f}" cy="{sy-104*t:.0f}" r="{30*t:.0f}"/><circle cx="{cx-26*t:.0f}" cy="{sy-128*t:.0f}" r="{12*t:.0f}"/>'
                           f'<circle cx="{cx+26*t:.0f}" cy="{sy-128*t:.0f}" r="{12*t:.0f}"/></g>'
                           f'<ellipse cx="{cx:.0f}" cy="{sy-96*t:.0f}" rx="{13*t:.0f}" ry="{9*t:.0f}" fill="#e7c9a2"/>'
                           f'<circle cx="{cx-10*t:.0f}" cy="{sy-110*t:.0f}" r="{3.5*t:.0f}" fill="#2a1a10"/><circle cx="{cx+10*t:.0f}" cy="{sy-110*t:.0f}" r="{3.5*t:.0f}" fill="#2a1a10"/>'
                           f'<path d="M{cx-14*t:.0f} {sy-70*t:.0f} h{28*t:.0f}" stroke="{c}" stroke-width="{7*t:.0f}"/>')
                x += 92 * t + rnd.randint(16, 30)
            elif kind == "gift":
                w, h = 70 * s, 56 * s
                rc = "#ff7a59" if c != "#ff7a59" else "#f2c14e"
                out.append(f'<rect x="{x:.0f}" y="{sy-h:.0f}" width="{w:.0f}" height="{h:.0f}" rx="4" fill="{c}"/>'
                           f'<rect x="{x+w/2-5:.0f}" y="{sy-h:.0f}" width="10" height="{h:.0f}" fill="{rc}"/>'
                           f'<ellipse cx="{x+w/2-11:.0f}" cy="{sy-h-7:.0f}" rx="12" ry="7" fill="{rc}"/><ellipse cx="{x+w/2+11:.0f}" cy="{sy-h-7:.0f}" rx="12" ry="7" fill="{rc}"/>')
                x += w + rnd.randint(14, 30)
            elif kind == "train":
                u = s
                out.append(f'<rect x="{x:.0f}" y="{sy-56*u:.0f}" width="{60*u:.0f}" height="{40*u:.0f}" rx="5" fill="{c}"/>'
                           f'<rect x="{x+34*u:.0f}" y="{sy-86*u:.0f}" width="{26*u:.0f}" height="{32*u:.0f}" rx="3" fill="{c2}"/>'
                           f'<rect x="{x+66*u:.0f}" y="{sy-50*u:.0f}" width="{52*u:.0f}" height="{34*u:.0f}" rx="5" fill="{rnd.choice(PALETTE)}"/>'
                           f'<circle cx="{x+14*u:.0f}" cy="{sy-12*u:.0f}" r="{11*u:.0f}" fill="#222"/><circle cx="{x+46*u:.0f}" cy="{sy-12*u:.0f}" r="{11*u:.0f}" fill="#222"/>'
                           f'<circle cx="{x+92*u:.0f}" cy="{sy-12*u:.0f}" r="{11*u:.0f}" fill="#222"/>')
                x += 124 * u + rnd.randint(14, 30)
            else:  # doll
                d = s
                cx = x + 26 * d
                out.append(f'<path d="M{cx-26*d:.0f} {sy:.0f} L{cx:.0f} {sy-74*d:.0f} L{cx+26*d:.0f} {sy:.0f} Z" fill="{c}"/>'
                           f'<circle cx="{cx:.0f}" cy="{sy-86*d:.0f}" r="{17*d:.0f}" fill="#e2b48c"/>'
                           f'<path d="M{cx-18*d:.0f} {sy-88*d:.0f} Q{cx:.0f} {sy-116*d:.0f} {cx+18*d:.0f} {sy-88*d:.0f}" fill="#3a2418"/>')
                x += 52 * d + rnd.randint(14, 30)
    if bright:
        return "".join(out)
    return "".join(out)


def bokeh(seed, n, w, h, rmin, rmax, color="255,207,138"):
    rnd = random.Random(seed)
    out = []
    for _ in range(n):
        r = rnd.randint(rmin, rmax)
        out.append(f'<circle cx="{rnd.randint(0, w)}" cy="{rnd.randint(0, h)}" r="{r}" fill="url(#gBokeh)" opacity="{rnd.uniform(.3, .8):.2f}"/>')
    return "".join(out)


def confetti(seed, n=26):
    rnd = random.Random(seed)
    out = []
    for i in range(n):
        out.append(f'<rect class="cf" x="-9" y="-5" width="18" height="10" rx="2" fill="{PALETTE[i % len(PALETTE)]}" '
                   f'data-dx="{rnd.uniform(-560, 560):.0f}" data-dy="{rnd.uniform(-620, -80):.0f}" data-r="{rnd.uniform(-540, 540):.0f}"/>')
    return "".join(out)


# ---------------------------------------------------------------- shared SVG library
LIB = r"""
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
 <defs>
  <linearGradient id="gSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f08a4b"/><stop offset=".42" stop-color="#ffbe7a"/><stop offset=".62" stop-color="#ffe2b0"/></linearGradient>
  <linearGradient id="gGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9a56b"/><stop offset="1" stop-color="#a86f3f"/></linearGradient>
  <linearGradient id="gWarm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0c8"/><stop offset="1" stop-color="#ffb65c"/></linearGradient>
  <linearGradient id="gWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3cf95"/><stop offset="1" stop-color="#e0a866"/></linearGradient>
  <linearGradient id="gWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6238"/><stop offset="1" stop-color="#6d3f20"/></linearGradient>
  <linearGradient id="gFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8c79c"/><stop offset="1" stop-color="#c79a66"/></linearGradient>
  <linearGradient id="gBeam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d8" stop-opacity=".55"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></linearGradient>
  <radialGradient id="gBokeh"><stop offset="0" stop-color="#ffe7b8" stop-opacity=".9"/><stop offset="1" stop-color="#ffe7b8" stop-opacity="0"/></radialGradient>
  <radialGradient id="gGlow"><stop offset="0" stop-color="#fff2c4" stop-opacity=".95"/><stop offset=".45" stop-color="#ffcf7a" stop-opacity=".45"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
  <radialGradient id="gSpot"><stop offset="0" stop-color="#fffbe9" stop-opacity=".9"/><stop offset="1" stop-color="#fffbe9" stop-opacity="0"/></radialGradient>
  <radialGradient id="gVig" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
  <radialGradient id="gNight"><stop offset="0" stop-color="#ffd48a" stop-opacity=".9"/><stop offset=".35" stop-color="#ffb85c" stop-opacity=".35"/><stop offset="1" stop-color="#ffb85c" stop-opacity="0"/></radialGradient>
  <filter id="fBlur8"><feGaussianBlur stdDeviation="8"/></filter>
  <filter id="fBlur3"><feGaussianBlur stdDeviation="3"/></filter>

  <!-- ===== CHAR-01 Tuku (body / head, shared 200x400 frame) ===== -->
  <symbol id="kidBody" viewBox="0 0 200 400" overflow="visible">
   <rect x="70" y="266" width="24" height="98" rx="11" fill="#8d5a3b"/><rect x="106" y="266" width="24" height="98" rx="11" fill="#8d5a3b"/>
   <rect x="62" y="354" width="38" height="15" rx="7" fill="#9b6a3c"/><rect x="100" y="354" width="38" height="15" rx="7" fill="#9b6a3c"/>
   <path d="M58 222 H142 L148 292 H106 L100 264 L94 292 H52 Z" fill="#24305e"/>
   <rect x="36" y="128" width="24" height="106" rx="12" fill="#8d5a3b"/><rect x="140" y="128" width="24" height="106" rx="12" fill="#8d5a3b"/>
   <rect x="140" y="212" width="24" height="5" fill="#111"/>
   <path d="M58 118 Q100 104 142 118 L166 134 L156 178 L142 172 V232 H58 V172 L44 178 L34 134 Z" fill="var(--shirt,#e3a92b)"/>
   <path d="M86 112 L100 130 L114 112" stroke="#9c6a12" stroke-width="4" fill="none"/>
   <circle cx="100" cy="150" r="3.4" fill="#7a4a1e"/><circle cx="100" cy="174" r="3.4" fill="#7a4a1e"/><circle cx="100" cy="198" r="3.4" fill="#7a4a1e"/>
   <rect x="90" y="98" width="20" height="24" fill="#7a4a30"/>
  </symbol>
  <symbol id="kidHead" viewBox="0 0 200 400" overflow="visible">
   <circle cx="55" cy="72" r="10" fill="#7f4f33"/><circle cx="145" cy="72" r="10" fill="#7f4f33"/>
   <circle cx="100" cy="66" r="46" fill="#8d5a3b"/>
   <path d="M54 66 C48 22 80 14 100 14 C130 14 154 26 146 66 C140 48 132 40 120 38 C108 52 84 56 62 52 C58 56 56 60 54 66 Z" fill="#17110e"/>
   <path d="M60 54 C76 62 94 58 106 44 C98 66 78 72 58 64 Z" fill="#17110e"/>
   <ellipse cx="84" cy="74" rx="6" ry="8" fill="#1b130f"/><ellipse cx="116" cy="74" rx="6" ry="8" fill="#1b130f"/>
   <circle cx="86" cy="71" r="2.2" fill="#fff"/><circle cx="118" cy="71" r="2.2" fill="#fff"/>
   <circle cx="72" cy="88" r="8" fill="#e07a6a" opacity=".28"/><circle cx="128" cy="88" r="8" fill="#e07a6a" opacity=".28"/>
   <path d="M98 80 Q101 86 104 82" stroke="#6b3e27" stroke-width="2.5" fill="none" stroke-linecap="round"/>
   <path d="M87 93 Q100 104 113 93" stroke="#4a2617" stroke-width="3.2" fill="none" stroke-linecap="round"/>
  </symbol>

  <!-- ===== CHAR-02 Mala (body / head / mouths, shared 240x600 frame) ===== -->
  <symbol id="momBody" viewBox="0 0 240 600" overflow="visible">
   <ellipse cx="100" cy="590" rx="20" ry="8" fill="#6b4632"/><ellipse cx="142" cy="590" rx="20" ry="8" fill="#6b4632"/>
   <path d="M78 258 L162 258 L206 588 L34 588 Z" fill="#2f8f8a"/>
   <path d="M110 270 L96 586 M126 270 L128 586 M140 270 L160 586" stroke="#3aa39d" stroke-width="5"/>
   <path d="M38 556 L202 556 L206 588 L34 588 Z" fill="#c0392b"/>
   <rect x="54" y="154" width="24" height="152" rx="12" fill="#9a6646"/><rect x="162" y="154" width="24" height="152" rx="12" fill="#9a6646"/>
   <rect x="54" y="284" width="24" height="7" fill="#f7f3ea"/><rect x="54" y="292" width="24" height="7" fill="#c0392b"/>
   <rect x="162" y="284" width="24" height="7" fill="#f7f3ea"/><rect x="162" y="292" width="24" height="7" fill="#c0392b"/>
   <path d="M78 150 Q120 136 162 150 L170 262 L70 262 Z" fill="#b23a3a"/>
   <path d="M146 146 L172 158 L124 304 L80 262 Z" fill="#2f8f8a"/>
   <path d="M150 148 L162 153 L114 300 L102 292 Z" fill="#c0392b"/>
   <path d="M170 160 L150 300" stroke="#d8c7a4" stroke-width="5"/>
   <rect x="138" y="292" width="62" height="70" rx="10" fill="#efe3c8"/>
   <path d="M146 294 q8 -30 16 0 q8 -34 18 0 q6 -24 14 0" fill="#5aa35a"/>
   <rect x="110" y="116" width="20" height="36" fill="#86563a"/>
  </symbol>
  <symbol id="momHead" viewBox="0 0 240 600" overflow="visible">
   <circle cx="164" cy="70" r="22" fill="#17110e"/>
   <ellipse cx="120" cy="98" rx="50" ry="56" fill="#17110e"/>
   <ellipse cx="120" cy="106" rx="40" ry="46" fill="#9a6646"/>
   <path d="M80 98 C76 62 98 52 120 52 C142 52 164 62 160 98 C152 76 138 66 120 64 C102 66 88 76 80 98 Z" fill="#17110e"/>
   <path d="M120 52 L120 66" stroke="#d0342c" stroke-width="3.5"/>
   <circle cx="120" cy="90" r="4.2" fill="#d0342c"/>
   <path d="M98 94 Q105 90 112 94 M128 94 Q135 90 142 94" stroke="#2a1a12" stroke-width="2.5" fill="none"/>
   <ellipse cx="105" cy="106" rx="5" ry="6" fill="#1b130f"/><ellipse cx="135" cy="106" rx="5" ry="6" fill="#1b130f"/>
   <circle cx="106.5" cy="104" r="1.8" fill="#fff"/><circle cx="136.5" cy="104" r="1.8" fill="#fff"/>
   <path d="M118 112 Q121 120 124 116" stroke="#6b3e27" stroke-width="2.5" fill="none" stroke-linecap="round"/>
   <circle cx="81" cy="120" r="4" fill="#e7b84a"/><circle cx="159" cy="120" r="4" fill="#e7b84a"/>
  </symbol>
  <symbol id="momMouthFlat" viewBox="0 0 240 600" overflow="visible"><path d="M109 130 Q120 128 131 130" stroke="#5a2a1e" stroke-width="3.2" fill="none" stroke-linecap="round"/></symbol>
  <symbol id="momMouthSmile" viewBox="0 0 240 600" overflow="visible"><path d="M106 127 Q120 140 134 127" stroke="#5a2a1e" stroke-width="3.4" fill="none" stroke-linecap="round"/></symbol>

  <!-- ===== CHAR-03 Haren-da (body / head / glasses, shared 240x520 frame) ===== -->
  <symbol id="shopBody" viewBox="0 0 240 520" overflow="visible">
   <path d="M60 150 Q120 132 180 150 L192 430 L48 430 Z" fill="#f3ead8"/>
   <rect x="36" y="156" width="26" height="170" rx="13" fill="#f3ead8"/><rect x="178" y="156" width="26" height="170" rx="13" fill="#f3ead8"/>
   <circle cx="49" cy="332" r="14" fill="#b07d57"/><circle cx="191" cy="332" r="14" fill="#b07d57"/>
   <rect x="36" y="310" width="26" height="8" fill="#6b4226"/>
   <path d="M76 152 L104 146 L120 226 L136 146 L164 152 L172 334 L68 334 Z" fill="#7b4a2a"/>
   <path d="M120 226 L120 334" stroke="#5e3720" stroke-width="3"/>
   <rect x="110" y="120" width="20" height="30" fill="#9c6c48"/>
  </symbol>
  <symbol id="shopHead" viewBox="0 0 240 520" overflow="visible">
   <circle cx="74" cy="100" r="10" fill="#a8744e"/><circle cx="166" cy="100" r="10" fill="#a8744e"/>
   <circle cx="120" cy="96" r="46" fill="#b07d57"/>
   <path d="M74 92 C70 50 100 42 120 42 C146 42 170 54 166 94 C160 72 150 66 120 64 C96 64 82 72 74 92 Z" fill="#cfcac2"/>
   <path d="M96 86 Q103 82 110 86 M130 86 Q137 82 144 86" stroke="#8d877e" stroke-width="3" fill="none"/>
   <path d="M95 100 Q102 94 109 100 M131 100 Q138 94 145 100" stroke="#2a1a12" stroke-width="3" fill="none" stroke-linecap="round"/>
   <path d="M117 104 Q120 114 124 110" stroke="#7e5236" stroke-width="2.5" fill="none"/>
   <path d="M98 120 Q120 108 142 120 Q131 128 120 122 Q109 128 98 120 Z" fill="#dcd7cf"/>
   <path d="M106 128 Q120 138 134 128" stroke="#5a2a1e" stroke-width="3" fill="none" stroke-linecap="round"/>
  </symbol>
  <symbol id="shopGlasses" viewBox="0 0 240 520" overflow="visible">
   <circle cx="102" cy="100" r="15" fill="#fff" fill-opacity=".15" stroke="#3b2a1e" stroke-width="3"/>
   <circle cx="138" cy="100" r="15" fill="#fff" fill-opacity=".15" stroke="#3b2a1e" stroke-width="3"/>
   <path d="M117 99 Q120 96 123 99" stroke="#3b2a1e" stroke-width="3" fill="none"/>
  </symbol>

  <!-- ===== PROP-01 car, PROP-02 gift box ===== -->
  <symbol id="car" viewBox="0 0 320 170" overflow="visible">
   <ellipse cx="164" cy="158" rx="148" ry="10" fill="#000" opacity=".22"/>
   <path d="M150 34 L160 8 L232 8 L240 34" stroke="#151515" stroke-width="9" fill="none" stroke-linejoin="round"/>
   <path d="M28 100 Q32 70 68 66 L118 62 L150 34 L232 34 L264 62 L294 70 Q310 76 308 100 L302 120 L24 120 Z" fill="#d62d3a"/>
   <path d="M44 84 Q60 72 120 70 L150 44 L224 44" stroke="#ff8f8f" stroke-width="6" fill="none" stroke-linecap="round" opacity=".8"/>
   <path d="M158 42 L226 42 L250 62 L140 62 Z" fill="#2a2f3a"/>
   <rect x="22" y="108" width="290" height="12" rx="6" fill="#9e1f2a"/>
   <circle cx="300" cy="88" r="8" fill="#fffbe6"/>
   <circle cx="84" cy="122" r="36" fill="#151515"/><circle cx="84" cy="122" r="15" fill="#cfcfcf"/>
   <circle cx="248" cy="122" r="36" fill="#151515"/><circle cx="248" cy="122" r="15" fill="#cfcfcf"/>
  </symbol>
  <symbol id="giftBox" viewBox="0 0 300 300" overflow="visible">
   <rect x="30" y="112" width="240" height="172" rx="4" fill="#2b3a67"/><rect x="200" y="112" width="70" height="172" fill="#24315a"/>
   <rect x="138" y="112" width="24" height="172" fill="#ff7a59"/>
  </symbol>
  <symbol id="giftLid" viewBox="0 0 300 300" overflow="visible">
   <rect x="18" y="80" width="264" height="44" rx="5" fill="#33467a"/><rect x="138" y="80" width="24" height="44" fill="#ff7a59"/>
  </symbol>
  <symbol id="giftBow" viewBox="0 0 300 300" overflow="visible">
   <path d="M144 80 L118 116 L128 118 Z M156 80 L182 116 L172 118 Z" fill="#e5623f"/>
   <ellipse cx="120" cy="62" rx="34" ry="19" transform="rotate(-25 120 62)" fill="#ff7a59"/>
   <ellipse cx="180" cy="62" rx="34" ry="19" transform="rotate(25 180 62)" fill="#ff7a59"/>
   <circle cx="150" cy="72" r="13" fill="#e5623f"/>
  </symbol>
  <symbol id="spark" viewBox="-20 -20 40 40" overflow="visible"><path d="M0 -20 Q3 -3 20 0 Q3 3 0 20 Q-3 3 -20 0 Q-3 -3 0 -20 Z" fill="#fff6d6"/></symbol>
  <symbol id="heart" viewBox="-20 -20 40 40" overflow="visible"><path d="M0 14 C-22 -2 -14 -20 0 -8 C14 -20 22 -2 0 14 Z" fill="#ff7a59"/></symbol>

  <!-- ===== LOC-01 the lane at golden hour ===== -->
  <symbol id="street" viewBox="0 0 1600 1600">
   <rect width="1600" height="1600" fill="url(#gSky)"/>
   <circle cx="820" cy="760" r="300" fill="url(#gGlow)"/>
   <circle cx="820" cy="760" r="104" fill="#fff4d2"/>
   <path d="M0 760 h120 v-90 h90 v60 h140 v-130 h110 v100 h160 v-70 h120 v110 h150 v-140 h130 v80 h170 v-60 h140 v120 h70 V1120 H0 Z" fill="#d48e6e" opacity=".55"/>
   <g fill="#5e4a3a" opacity=".75"><rect x="214" y="560" width="10" height="520"/><path d="M219 560 q-90 -10 -140 40 q70 -30 140 -36 q-60 10 -110 70 q80 -60 110 -70 q40 -40 150 -30 q-90 0 -150 30 q120 -20 170 30 q-80 -40 -170 -30 Z"/>
    <rect x="1424" y="520" width="10" height="560"/><path d="M1429 520 q-90 -10 -140 40 q70 -30 140 -36 q-60 10 -110 70 q80 -60 110 -70 q40 -40 150 -30 q-90 0 -150 30 q120 -20 170 30 q-80 -40 -170 -30 Z"/></g>
   <path d="M0 560 Q400 650 800 600 T1600 630" stroke="#4a3a33" stroke-width="4" fill="none" opacity=".55"/>
   <path d="M0 610 Q420 690 820 640 T1600 680" stroke="#4a3a33" stroke-width="3" fill="none" opacity=".45"/>
   <!-- shop row -->
   <rect x="0" y="720" width="300" height="400" fill="#e3b48a"/><path d="M-10 720 L310 720 L290 680 L10 680 Z" fill="#8b8f99"/>
   <rect x="40" y="820" width="90" height="120" fill="#c48b62"/><rect x="170" y="800" width="100" height="320" fill="#a26b48"/>
   <rect x="300" y="700" width="320" height="420" fill="#d9a3a0"/><path d="M290 700 L630 700 L610 656 L310 656 Z" fill="#7f8590"/>
   <path d="M300 860 L620 860 L600 910 L320 910 Z" fill="#4cb5ae" opacity=".85"/>
   <rect x="330" y="910" width="260" height="210" fill="#b57f6c"/>
   <rect x="620" y="740" width="340" height="380" fill="#e8cf9a"/><path d="M612 740 L968 740 L952 700 L628 700 Z" fill="#8b8f99"/>
   <g stroke="#cdb27d" stroke-width="4"><path d="M660 860 H920 M660 890 H920 M660 920 H920 M660 950 H920 M660 980 H920 M660 1010 H920 M660 1040 H920 M660 1070 H920 M660 1100 H920"/></g>
   <rect x="660" y="840" width="260" height="280" fill="none" stroke="#b89a64" stroke-width="6"/>
   <!-- the toy shop -->
   <rect x="960" y="620" width="380" height="500" fill="#6b3f24"/>
   <rect x="980" y="640" width="340" height="64" rx="6" fill="#2b3a67"/><circle cx="1150" cy="672" r="16" fill="#ff7a59"/>
   <path d="M960 704 L1340 704 L1360 760 L940 760 Z" fill="#ff7a59"/><path d="M1000 704 L990 760 M1060 704 L1056 760 M1120 704 L1122 760 M1180 704 L1186 760 M1240 704 L1250 760 M1300 704 L1316 760" stroke="#fff" stroke-width="14" opacity=".55"/>
   <rect x="984" y="780" width="236" height="270" fill="url(#gWarm)"/>
   <g opacity=".9">__WINDOW_TOYS__</g>
   <ellipse cx="1102" cy="1030" rx="58" ry="10" fill="#c98b3c"/>
   <use href="#car" x="1052" y="972" width="100" height="54"/>
   <rect x="984" y="780" width="236" height="270" fill="none" stroke="#4e2c17" stroke-width="10"/>
   <path d="M1000 800 L1060 800 L990 900 Z" fill="#fff" opacity=".25"/>
   <rect x="1236" y="790" width="88" height="330" fill="url(#gWarm)"/><rect x="1236" y="790" width="88" height="330" fill="none" stroke="#4e2c17" stroke-width="8"/>
   <circle cx="1310" cy="808" r="9" fill="#d4a63b"/>
   <rect x="1340" y="730" width="260" height="390" fill="#cfd6c4"/><path d="M1332 730 L1610 730 L1600 690 L1342 690 Z" fill="#8b8f99"/>
   <!-- ground -->
   <rect x="0" y="1110" width="1600" height="490" fill="url(#gGround)"/>
   <path d="M0 1160 H1600" stroke="#c48e58" stroke-width="6" opacity=".6"/>
   <g fill="#b07a46" opacity=".5"><ellipse cx="300" cy="1300" rx="80" ry="8"/><ellipse cx="900" cy="1380" rx="120" ry="9"/><ellipse cx="1300" cy="1260" rx="70" ry="7"/></g>
   <!-- tea stall -->
   <rect x="420" y="1000" width="150" height="110" rx="6" fill="#7b4a2a"/><rect x="410" y="988" width="170" height="16" fill="#5e3720"/>
   <circle cx="470" cy="975" r="18" fill="#b8b8b8"/><rect x="458" y="955" width="24" height="10" fill="#8a8a8a"/>
   <circle cx="450" cy="1120" r="20" fill="#2d2d2d"/><circle cx="540" cy="1120" r="20" fill="#2d2d2d"/>
  </symbol>

  <!-- ===== LOC-02 shop interior (shelves) ===== -->
  <symbol id="interior" viewBox="0 0 1600 1600">
   <rect width="1600" height="1600" fill="url(#gWall)"/>
   <g>__SHELF_TOYS__</g>
   <g fill="url(#gWood)"><rect x="0" y="500" width="1600" height="26"/><rect x="0" y="800" width="1600" height="26"/><rect x="0" y="1100" width="1600" height="26"/></g>
   <circle cx="400" cy="200" r="220" fill="url(#gGlow)" opacity=".7"/><circle cx="1200" cy="220" r="220" fill="url(#gGlow)" opacity=".7"/>
  </symbol>

  <!-- ===== LOC-03 SOVA MART showroom ===== -->
  <symbol id="showroom" viewBox="0 0 1600 1600">
   <rect width="1600" height="1600" fill="#fffdf8"/>
   <rect x="0" y="0" width="1600" height="1600" fill="url(#gGlow)" opacity=".25"/>
   <g fill="#2b3a67"><rect x="80" y="260" width="420" height="900" rx="10"/><rect x="590" y="200" width="420" height="960" rx="10"/><rect x="1100" y="260" width="420" height="900" rx="10"/></g>
   <g fill="#fff7ea"><rect x="100" y="280" width="380" height="860"/><rect x="610" y="220" width="380" height="920"/><rect x="1120" y="280" width="380" height="860"/></g>
   <g>__SHOWROOM_TOYS__</g>
   <g fill="#2b3a67"><rect x="100" y="500" width="380" height="16"/><rect x="100" y="760" width="380" height="16"/><rect x="100" y="1020" width="380" height="16"/>
    <rect x="610" y="470" width="380" height="16"/><rect x="610" y="740" width="380" height="16"/><rect x="610" y="1010" width="380" height="16"/>
    <rect x="1120" y="500" width="380" height="16"/><rect x="1120" y="760" width="380" height="16"/><rect x="1120" y="1020" width="380" height="16"/></g>
   <g class="strip" fill="#ff7a59"><rect x="80" y="236" width="420" height="10" rx="5"/><rect x="590" y="176" width="420" height="10" rx="5"/><rect x="1100" y="236" width="420" height="10" rx="5"/></g>
   <rect x="0" y="1160" width="1600" height="440" fill="url(#gFloor)"/>
   <g opacity=".25" fill="#fff"><rect x="80" y="1170" width="420" height="40"/><rect x="590" y="1170" width="420" height="40"/><rect x="1100" y="1170" width="420" height="40"/></g>
  </symbol>
 </defs>
</svg>
"""

TEMPLATE = r"""<!doctype html>
<html lang="bn">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=__W__, height=__H__" />
<title>A Small Gift, A Thousand Smiles — SOVA MART (__W__x__H__)</title>
<script src="assets/gsap.min.js"></script>
<style>
 @font-face { font-family: "Poppins"; font-weight: 500; src: url("assets/fonts/poppins-500.woff2") format("woff2"); }
 @font-face { font-family: "Poppins"; font-weight: 600; src: url("assets/fonts/poppins-600.woff2") format("woff2"); }
 @font-face { font-family: "Poppins"; font-weight: 800; src: url("assets/fonts/poppins-800.woff2") format("woff2"); }
 @font-face { font-family: "Noto Sans Bengali"; font-weight: 500; src: url("assets/fonts/noto-sans-bengali-bengali-500-normal.woff2") format("woff2"); }
 @font-face { font-family: "Noto Sans Bengali"; font-weight: 700; src: url("assets/fonts/noto-sans-bengali-bengali-700-normal.woff2") format("woff2"); }
 :root { --u: __U__px; --navy:#2b3a67; --navy-deep:#141b33; --coral:#ff7a59; --cream:#fffdf8; --gold:#ffcf8a; }
 body { margin:0; background:#000; font-family:"Poppins","Noto Sans Bengali",system-ui,sans-serif; }
 #root { position:relative; width:__W__px; height:__H__px; overflow:hidden; }
 .clip { position:absolute; inset:0; overflow:hidden; }
 .stage { position:absolute; inset:0; width:100%; height:100%; }
 .fill { position:absolute; inset:0; }
 /* next-day card */
 #card-bg { background:radial-gradient(circle at 50% 45%, #fffaf0, #f6dfb7); }
 #card-txt { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; color:#6b3f24; }
 #card-bn { font-family:"Noto Sans Bengali"; font-weight:700; font-size:calc(var(--u)*7); }
 #card-en { font-weight:500; font-size:calc(var(--u)*3); letter-spacing:.3em; margin-top:calc(var(--u)*1.5); color:#a0714a; }
 #fb-label { position:absolute; left:6%; top:__FBTOP__; font-family:"Noto Sans Bengali","Poppins"; font-weight:500; font-size:calc(var(--u)*2.8); color:#cfe0ff; letter-spacing:.05em; opacity:.9; }
 /* subtitles */
 #subs { position:absolute; left:0; right:0; bottom:__SUBBOTTOM__; display:flex; justify-content:center; }
 .sub { position:absolute; bottom:0; left:50%; width:88%; margin-left:-44%; text-align:center; }
 .sub .box { display:inline-block; background:rgba(20,27,51,.62); border-radius:calc(var(--u)*1.4); padding:calc(var(--u)*1.1) calc(var(--u)*2.4); }
 .sub .bn { font-family:"Noto Sans Bengali"; font-weight:700; font-size:calc(var(--u)*4.1); line-height:1.35; color:#fffdf8; }
 .sub .en { font-weight:500; font-size:calc(var(--u)*2.9); line-height:1.3; color:#ffd9a8; margin-top:calc(var(--u)*.5); }
 /* brand reveal */
 #br-bg { background:radial-gradient(ellipse 70% 55% at 50% 42%, #3a4d86 0%, var(--navy) 38%, var(--navy-deep) 100%); }
 #br-lockup { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; }
 #br-dot { width:calc(var(--u)*9); height:calc(var(--u)*9); border-radius:50%; background:var(--coral); box-shadow:0 0 calc(var(--u)*6) rgba(255,122,89,.55); margin-bottom:calc(var(--u)*5); }
 #br-word { position:relative; display:flex; gap:calc(var(--u)*.9); overflow:hidden; padding:calc(var(--u)*1) calc(var(--u)*2); }
 .ch { display:block; font-weight:800; font-size:calc(var(--u)*10.5); line-height:1; color:var(--cream); letter-spacing:.02em; }
 .sp { width:calc(var(--u)*3); }
 #br-shine { position:absolute; top:0; bottom:0; left:0; width:35%; background:radial-gradient(ellipse 50% 50% at 50% 50%, rgba(255,240,215,.45) 0%, rgba(255,240,215,0) 70%); mix-blend-mode:screen; }
 #br-rule { width:calc(var(--u)*22); height:calc(var(--u)*.35); background:var(--coral); margin:calc(var(--u)*3.6) 0 calc(var(--u)*3.2); }
 #br-tag { font-weight:600; font-size:calc(var(--u)*3.5); letter-spacing:.18em; color:var(--cream); text-align:center; }
 #br-cats { margin-top:calc(var(--u)*3); font-weight:500; font-size:calc(var(--u)*2.9); letter-spacing:.12em; color:var(--gold); text-align:center; }
 #br-cats span { color:var(--coral); padding:0 calc(var(--u)*1.2); }
 #flash { background:#fff8e8; }
 #blackout { background:#000; }
</style>
</head>
<body>
__LIB__
<div id="root" data-composition-id="sova-film" data-width="__W__" data-height="__H__" data-duration="60">

 <!-- SCENE 1 · THE HOOK -->
 <section id="s1" class="clip" data-start="0" data-duration="6.5" data-track-index="1" style="z-index:1">
  <svg class="stage" viewBox="0 0 1600 1600" preserveAspectRatio="xMidYMid slice">
   <g id="s1-world">
    <use href="#street" width="1600" height="1600"/>
    <circle id="s1-glow" cx="1102" cy="915" r="240" fill="url(#gGlow)" opacity=".5"/>
    <g id="s1-steam" fill="#fff" opacity=".0"><circle class="stm" cx="470" cy="940" r="16"/><circle class="stm" cx="478" cy="940" r="20"/><circle class="stm" cx="462" cy="940" r="14"/></g>
    <g id="s1-walkers">
     <g transform="translate(560 700) scale(.8)"><g id="s1-mom"><g id="s1-mom-bob"><use href="#momBody" width="240" height="600"/><use href="#momHead" width="240" height="600"/><use href="#momMouthSmile" width="240" height="600"/></g></g></g>
     <g transform="translate(770 882) scale(.75)"><g id="s1-kid"><g id="s1-kid-bob"><use href="#kidBody" width="200" height="400"/><g id="s1-kid-head"><use href="#kidHead" width="200" height="400"/></g></g></g></g>
    </g>
    <use id="s1-spark" href="#spark" x="880" y="840" width="60" height="60" opacity="0"/>
   </g>
   <rect width="1600" height="1600" fill="url(#gVig)"/>
  </svg>
 </section>

 <!-- SCENE 2 · THE DREAM -->
 <section id="s2" class="clip" data-start="6" data-duration="8.5" data-track-index="2" style="z-index:2">
  <svg class="stage" viewBox="0 0 1600 1600" preserveAspectRatio="xMidYMid slice">
   <g id="s2-a">
    <use href="#interior" width="1600" height="1600" filter="url(#fBlur8)" opacity=".85"/>
    <rect width="1600" height="1600" fill="#ffcf8a" opacity=".25"/>
    <path d="M700 0 L900 0 L1180 1100 L420 1100 Z" fill="url(#gBeam)" opacity=".9"/>
    <ellipse cx="800" cy="1080" rx="380" ry="54" fill="#b8742f"/><ellipse cx="800" cy="1064" rx="380" ry="54" fill="#d79a4e"/>
    <circle cx="800" cy="900" r="420" fill="url(#gSpot)" opacity=".55"/>
    <g id="s2-car"><use href="#car" x="500" y="880" width="600" height="320"/></g>
    <g id="s2-twinkles"><use class="tw" href="#spark" x="1040" y="930" width="50" height="50"/><use class="tw" href="#spark" x="560" y="900" width="36" height="36"/><use class="tw" href="#spark" x="905" y="845" width="30" height="30"/></g>
    <path id="s2-refl" d="M300 0 L420 0 L120 1600 L0 1600 Z" fill="#fff" opacity=".18"/>
    <g opacity=".22"><g transform="translate(560 640) scale(1.6)"><use href="#kidHead" width="200" height="400"/></g></g>
   </g>
   <g id="s2-b" opacity="0">
    <rect width="1600" height="1600" fill="#f6c27c"/>
    <use href="#interior" width="1600" height="1600" filter="url(#fBlur8)" opacity=".55"/>
    <g id="s2-face">
     <rect x="560" y="1180" width="480" height="520" rx="120" fill="#e3a92b"/>
     <circle cx="470" cy="830" r="62" fill="#7f4f33"/><circle cx="1130" cy="830" r="62" fill="#7f4f33"/>
     <circle cx="800" cy="800" r="340" fill="#8d5a3b"/>
     <path d="M462 780 C420 400 640 330 800 330 C990 330 1200 420 1140 780 C1100 600 1030 560 960 540 C880 640 700 670 560 640 C520 680 490 720 462 780 Z" fill="#17110e"/>
     <path d="M520 640 C640 700 760 680 860 560 C800 760 640 800 500 730 Z" fill="#17110e"/>
     <g id="s2-eyes">
      <ellipse cx="680" cy="830" rx="56" ry="68" fill="#fff"/><ellipse cx="920" cy="830" rx="56" ry="68" fill="#fff"/>
      <circle cx="690" cy="836" r="44" fill="#3b2416"/><circle cx="930" cy="836" r="44" fill="#3b2416"/>
      <circle cx="690" cy="836" r="22" fill="#120b07"/><circle cx="930" cy="836" r="22" fill="#120b07"/>
      <rect x="668" y="840" width="40" height="16" rx="6" fill="#e33a46"/><rect x="908" y="840" width="40" height="16" rx="6" fill="#e33a46"/>
      <circle cx="708" cy="812" r="12" fill="#fff"/><circle cx="948" cy="812" r="12" fill="#fff"/>
      <circle cx="676" cy="852" r="5" fill="#fff"/><circle cx="916" cy="852" r="5" fill="#fff"/>
     </g>
     <path d="M620 730 Q680 700 740 728 M860 728 Q920 700 980 730" stroke="#17110e" stroke-width="16" fill="none" stroke-linecap="round"/>
     <circle cx="600" cy="960" r="56" fill="#e07a6a" opacity=".3"/><circle cx="1000" cy="960" r="56" fill="#e07a6a" opacity=".3"/>
     <path d="M786 900 Q800 940 820 916" stroke="#6b3e27" stroke-width="9" fill="none" stroke-linecap="round"/>
     <path id="s2-smile1" d="M720 1000 Q800 1050 880 1000" stroke="#4a2617" stroke-width="12" fill="none" stroke-linecap="round"/>
     <g id="s2-smile2" opacity="0"><path d="M690 980 Q800 1120 910 980 Z" fill="#5a2318"/><path d="M712 986 H888 L880 1010 H720 Z" fill="#fff"/><rect x="794" y="986" width="12" height="26" fill="#5a2318"/></g>
    </g>
    <g fill="#8d5a3b" opacity=".95"><rect x="260" y="1100" width="200" height="260" rx="90"/><rect x="1140" y="1100" width="200" height="260" rx="90"/></g>
    <path d="M0 260 L1600 0 L1600 140 L0 400 Z" fill="#fff" opacity=".10"/>
    <path id="s2-fog" d="M720 1060 Q800 1120 880 1060" stroke="#fff" stroke-width="40" opacity="0" fill="none" filter="url(#fBlur8)"/>
   </g>
   <g id="s2-c" opacity="0">
    <use href="#interior" width="1600" height="1600"/>
    <rect x="340" y="420" width="560" height="600" fill="url(#gSky)"/>
    <g opacity=".55"><g transform="translate(460 520) scale(.8)"><use href="#momBody" width="240" height="600"/><use href="#momHead" width="240" height="600"/></g>
     <g transform="translate(640 700) scale(.75)"><use href="#kidBody" width="200" height="400"/><use href="#kidHead" width="200" height="400"/></g></g>
    <rect x="340" y="420" width="560" height="600" fill="#fff" opacity=".12"/><rect x="340" y="420" width="560" height="600" fill="none" stroke="#4e2c17" stroke-width="18"/>
    <g transform="translate(900 640) scale(1.5)"><g id="s2-shop"><use href="#shopBody" width="240" height="520"/><g id="s2-shop-head"><use href="#shopHead" width="240" height="520"/><g id="s2-glasses"><use href="#shopGlasses" width="240" height="520"/></g></g></g></g>
    <rect x="0" y="1180" width="1600" height="420" fill="#7b4a2a"/><rect x="0" y="1160" width="1600" height="30" fill="#cfe7ef" opacity=".7"/>
   </g>
   <rect width="1600" height="1600" fill="url(#gVig)"/>
  </svg>
 </section>

 <!-- SCENE 3 · THE EMOTIONAL MOMENT -->
 <section id="s3" class="clip" data-start="14" data-duration="8.5" data-track-index="1" style="z-index:3">
  <svg class="stage" viewBox="0 0 1600 1600" preserveAspectRatio="xMidYMid slice">
   <g id="s3-world">
    <use href="#street" x="-900" y="-520" width="2600" height="2600"/>
    <rect width="1600" height="1600" fill="#ffb86b" opacity=".12"/>
    <g id="s3-tag"><path d="M1060 760 L1150 740 L1166 790 L1076 810 Z" fill="#fff8e6"/><circle cx="1072" cy="770" r="6" fill="#c9a36a"/><path d="M1090 774 h50 M1094 790 h40" stroke="#b9a98a" stroke-width="5"/></g>
    <g transform="translate(640 380) scale(1.45)"><g id="s3-mom"><use href="#momBody" width="240" height="600"/>
     <g id="s3-mom-head"><use href="#momHead" width="240" height="600"/><use id="s3-mflat" href="#momMouthFlat" width="240" height="600"/><use id="s3-msmile" href="#momMouthSmile" width="240" height="600" opacity="0"/></g></g></g>
    <g transform="translate(330 930) scale(1.25)"><g id="s3-kid"><use href="#kidBody" width="200" height="400"/><g id="s3-kid-head"><use href="#kidHead" width="200" height="400"/></g></g></g>
   </g>
   <rect width="1600" height="1600" fill="url(#gVig)"/>
  </svg>
 </section>

 <!-- SCENE 4 · THE SURPRISE -->
 <section id="s4" class="clip" data-start="22" data-duration="12.5" data-track-index="2" style="z-index:4">
  <svg class="stage" viewBox="0 0 1600 1600" preserveAspectRatio="xMidYMid slice">
   <g id="s4-street"><g transform="translate(-260 -150) scale(1.17)">
    <use href="#street" width="1600" height="1600"/>
    <rect width="1600" height="1600" fill="#fff3d6" opacity=".18"/>
    <rect id="s4-door" x="1236" y="790" width="88" height="330" fill="#6b3f24"/>
    <g transform="translate(1180 640) scale(1)"><g id="s4-shop" opacity="0"><use href="#shopBody" width="240" height="520"/><use href="#shopHead" width="240" height="520"/><use href="#shopGlasses" width="240" height="520"/>
     <g id="s4-arm"><rect x="168" y="70" width="26" height="110" rx="13" fill="#f3ead8"/><circle cx="181" cy="66" r="15" fill="#b07d57"/></g></g></g>
    <g transform="translate(0 760) scale(.85)"><g id="s4-kid"><g id="s4-kid-bob"><use href="#kidBody" width="200" height="400"/><g id="s4-kid-head"><use href="#kidHead" width="200" height="400"/></g></g></g></g>
   </g></g>
   <g id="s4-int" opacity="0">
    <use href="#interior" width="1600" height="1600" filter="url(#fBlur3)"/>
    <g transform="translate(560 380) scale(1.9)"><g id="s4-shop2"><use href="#shopBody" width="240" height="520"/><g id="s4-shop2-head"><use href="#shopHead" width="240" height="520"/><use href="#shopGlasses" width="240" height="520"/></g></g></g>
    <rect x="0" y="1120" width="1600" height="480" fill="#7b4a2a"/><rect x="0" y="1090" width="1600" height="40" fill="#d9eef3" opacity=".75"/>
    <path d="M200 0 L520 0 L1400 1600 L900 1600 Z" fill="url(#gBeam)" opacity=".7"/>
    <g id="s4-motes" fill="#fff8dc"><circle cx="760" cy="600" r="5"/><circle cx="860" cy="760" r="4"/><circle cx="700" cy="900" r="6"/><circle cx="960" cy="520" r="4"/><circle cx="1010" cy="860" r="5"/></g>
    <g id="s4-box"><use href="#giftBox" x="560" y="760" width="480" height="480"/><use href="#giftLid" x="560" y="760" width="480" height="480"/><use href="#giftBow" x="560" y="760" width="480" height="480"/></g>
    <g fill="#8d5a3b"><rect id="s4-hand1" x="520" y="1400" width="110" height="260" rx="50"/><rect id="s4-hand2" x="970" y="1400" width="110" height="260" rx="50"/></g>
   </g>
   <g id="s4-card"><rect id="card-bg-r" width="1600" height="1600" fill="#fbeed6"/></g>
   <rect width="1600" height="1600" fill="url(#gVig)"/>
  </svg>
  <div id="card-txt"><div id="card-bn">পরের দিন</div><div id="card-en">THE NEXT DAY</div></div>
 </section>

 <!-- SCENE 5 · HAPPINESS + TWIST -->
 <section id="s5" class="clip" data-start="34" data-duration="12.5" data-track-index="1" style="z-index:5">
  <svg class="stage" viewBox="0 0 1600 1600" preserveAspectRatio="xMidYMid slice">
   <g id="s5-a">
    <use href="#interior" width="1600" height="1600" filter="url(#fBlur8)"/>
    <rect width="1600" height="1600" fill="#ffd28a" opacity=".2"/>
    <g id="s5-rays" opacity="0" fill="#fff4cc"><path d="M800 1000 L560 0 L700 0 Z"/><path d="M800 1000 L860 0 L1000 0 Z"/><path d="M800 1000 L1240 0 L1400 120 Z"/><path d="M800 1000 L160 120 L360 0 Z"/><path d="M800 1000 L1600 420 L1600 560 Z"/><path d="M800 1000 L0 420 L0 560 Z"/></g>
    <g id="s5-car" opacity="0"><use href="#car" x="470" y="660" width="660" height="350"/></g>
    <use href="#giftBox" x="500" y="760" width="600" height="600"/>
    <g id="s5-lid"><use href="#giftLid" x="500" y="760" width="600" height="600"/></g>
    <g id="s5-bow"><use href="#giftBow" x="500" y="760" width="600" height="600"/></g>
    <g id="s5-conf" transform="translate(800 980)">__CONFETTI__</g>
    <g fill="#8d5a3b"><rect x="380" y="1300" width="130" height="320" rx="60"/><rect x="1090" y="1300" width="130" height="320" rx="60"/></g>
   </g>
   <g id="s5-b" opacity="0">
    <rect width="1600" height="1600" fill="#f8c983"/>
    <use href="#interior" width="1600" height="1600" filter="url(#fBlur8)" opacity=".5"/>
    <g id="s5-joy">
     <rect x="560" y="1180" width="480" height="520" rx="120" fill="#e3a92b"/>
     <circle cx="470" cy="800" r="62" fill="#7f4f33"/><circle cx="1130" cy="800" r="62" fill="#7f4f33"/>
     <circle cx="800" cy="770" r="340" fill="#8d5a3b"/>
     <path d="M462 750 C420 370 640 300 800 300 C990 300 1200 390 1140 750 C1100 570 1030 530 960 510 C880 610 700 640 560 610 C520 650 490 690 462 750 Z" fill="#17110e"/>
     <path d="M520 610 C640 670 760 650 860 530 C800 730 640 770 500 700 Z" fill="#17110e"/>
     <path d="M620 800 Q680 750 740 800 M860 800 Q920 750 980 800" stroke="#17110e" stroke-width="16" fill="none" stroke-linecap="round"/>
     <circle cx="590" cy="900" r="60" fill="#e07a6a" opacity=".38"/><circle cx="1010" cy="900" r="60" fill="#e07a6a" opacity=".38"/>
     <path d="M660 930 Q800 1130 940 930 Z" fill="#5a2318"/><path d="M682 936 H918 L906 966 H694 Z" fill="#fff"/><rect x="794" y="936" width="12" height="28" fill="#5a2318"/>
     <path d="M740 1030 Q800 1060 860 1030 L850 1050 Q800 1080 750 1050 Z" fill="#e2706a"/>
    </g>
    <g id="s5-hold"><use href="#car" x="440" y="1180" width="720" height="380"/></g>
    <g fill="#8d5a3b"><rect x="340" y="1300" width="140" height="300" rx="64"/><rect x="1120" y="1300" width="140" height="300" rx="64"/></g>
    <g id="s5-sparks"><use class="tw2" href="#spark" x="330" y="520" width="70" height="70"/><use class="tw2" href="#spark" x="1200" y="460" width="90" height="90"/><use class="tw2" href="#spark" x="1180" y="1040" width="50" height="50"/></g>
   </g>
   <g id="s5-c" opacity="0">
    <use href="#interior" width="1600" height="1600"/>
    <rect x="880" y="300" width="720" height="1300" fill="url(#gWarm)"/>
    <circle cx="1100" cy="700" r="520" fill="url(#gGlow)" opacity=".8"/>
    <g id="s5-mom-door" opacity=".35" transform="translate(930 520) scale(1.35)"><use href="#momBody" width="240" height="600"/><use href="#momHead" width="240" height="600"/><use href="#momMouthSmile" width="240" height="600"/></g>
    <rect x="870" y="300" width="20" height="1300" fill="#4e2c17"/>
    <g transform="translate(360 600) scale(1.5)"><g id="s5-shop"><use href="#shopBody" width="240" height="520"/><g id="s5-shop-head"><use href="#shopHead" width="240" height="520"/><use href="#shopGlasses" width="240" height="520"/></g></g></g>
    <rect x="0" y="1250" width="880" height="350" fill="#7b4a2a"/>
   </g>
   <g id="s5-d" opacity="0">
    <use href="#interior" width="1600" height="1600"/>
    <rect width="1600" height="1600" fill="#14224d" opacity=".72"/>
    <circle id="s5-bulb-glow" cx="800" cy="420" r="560" fill="url(#gNight)" opacity=".85"/>
    <path d="M800 0 V360" stroke="#222" stroke-width="6"/><circle cx="800" cy="380" r="30" fill="#fff1c0"/>
    <g transform="translate(330 540) scale(1.3)"><use href="#momBody" width="240" height="600"/><use href="#momHead" width="240" height="600"/><use href="#momMouthFlat" width="240" height="600"/></g>
    <g transform="translate(960 580) scale(1.3)"><use href="#shopBody" width="240" height="520"/><use href="#shopHead" width="240" height="520"/><use href="#shopGlasses" width="240" height="520"/></g>
    <rect x="0" y="1180" width="1600" height="420" fill="#3b2a24"/><rect x="0" y="1160" width="1600" height="26" fill="#8fa6c9" opacity=".6"/>
    <g id="s5-box2"><use href="#giftBox" x="700" y="900" width="300" height="300"/><use href="#giftLid" x="700" y="900" width="300" height="300"/><g id="s5-ribbon2" opacity="0"><use href="#giftBow" x="700" y="900" width="300" height="300"/></g></g>
    <g id="s5-notes"><rect class="note" x="520" y="1110" width="150" height="66" rx="6" fill="#8fbf8a"/><rect class="note" x="545" y="1096" width="150" height="66" rx="6" fill="#a7cfa1"/><rect class="note" x="570" y="1084" width="150" height="66" rx="6" fill="#8fbf8a"/></g>
    <rect width="1600" height="1600" fill="url(#gVig)"/><rect width="1600" height="1600" fill="url(#gVig)"/>
   </g>
   <g id="s5-e" opacity="0">
    <rect width="1600" height="1600" fill="url(#gWarm)"/>
    <use href="#interior" width="1600" height="1600" filter="url(#fBlur8)" opacity=".5"/>
    <circle cx="800" cy="760" r="620" fill="url(#gGlow)" opacity=".7"/>
    <g id="s5-hug">
     <g transform="translate(560 560) scale(1.55)"><g id="s5-mom2"><use href="#momBody" width="240" height="600"/><g id="s5-mom2-head"><use href="#momHead" width="240" height="600"/><use href="#momMouthSmile" width="240" height="600"/></g></g></g>
     <g transform="translate(520 900) scale(1.3)"><g id="s5-kid2" style="--shirt:#e3a92b"><use href="#kidBody" width="200" height="400"/><use href="#kidHead" width="200" height="400"/><use href="#car" x="120" y="190" width="150" height="80"/></g></g>
    </g>
    <g id="s5-hearts"><use class="ht" href="#heart" x="560" y="560" width="70" height="70"/><use class="ht" href="#heart" x="980" y="620" width="54" height="54"/><use class="ht" href="#heart" x="780" y="480" width="60" height="60"/></g>
    <g transform="translate(1260 760) scale(1.3)" opacity=".9"><use href="#shopBody" width="240" height="520"/><use href="#shopHead" width="240" height="520"/><use href="#shopGlasses" width="240" height="520"/></g>
   </g>
   <rect width="1600" height="1600" fill="url(#gVig)"/>
  </svg>
  <div id="fb-label" style="opacity:0">আগের রাত · The night before</div>
 </section>

 <!-- SCENE 6 · BRAND MESSAGE -->
 <section id="s6" class="clip" data-start="46" data-duration="7.5" data-track-index="2" style="z-index:6">
  <svg class="stage" viewBox="0 0 1600 1600" preserveAspectRatio="xMidYMid slice">
   <g id="s6-a">
    <use href="#street" x="-300" y="-500" width="2200" height="2200"/>
    <g id="s6-dust" fill="#e9c79a">__DUST__</g>
    <g id="s6-kids">
     <g transform="translate(0 690) scale(.95)"><g class="kidrun"><use href="#kidBody" width="200" height="400"/><use href="#kidHead" width="200" height="400"/></g></g>
     <g transform="translate(-260 730) scale(.85)"><g class="kidrun" style="--shirt:#4cb5ae"><use href="#kidBody" width="200" height="400"/><use href="#kidHead" width="200" height="400"/></g></g>
     <g transform="translate(-480 750) scale(.8)"><g class="kidrun" style="--shirt:#e85d75"><use href="#kidBody" width="200" height="400"/><use href="#kidHead" width="200" height="400"/></g></g>
    </g>
    <g id="s6-car"><use href="#car" x="0" y="880" width="420" height="224"/></g>
   </g>
   <g id="s6-b" opacity="0">
    <g id="s6-room"><use href="#showroom" width="1600" height="1600"/></g>
    <g id="s6-car2"><use href="#car" x="560" y="960" width="480" height="256"/></g>
    <g id="s6-tw"><use class="tw3" href="#spark" x="300" y="420" width="44" height="44"/><use class="tw3" href="#spark" x="1260" y="380" width="54" height="54"/><use class="tw3" href="#spark" x="800" y="300" width="40" height="40"/></g>
   </g>
   <rect width="1600" height="1600" fill="url(#gVig)" opacity=".6"/>
  </svg>
 </section>

 <!-- SCENE 7 · BRAND REVEAL -->
 <section id="s7" class="clip" data-start="53" data-duration="7" data-track-index="1" style="z-index:7">
  <div id="br-bg" class="fill"></div>
  <svg class="stage" viewBox="0 0 __W__ __H__">__BRBOKEH__</svg>
  <div id="br-lockup">
   <div id="br-dot"></div>
   <div id="br-word"><span class="ch">S</span><span class="ch">O</span><span class="ch">V</span><span class="ch">A</span><span class="ch sp"></span><span class="ch">M</span><span class="ch">A</span><span class="ch">R</span><span class="ch">T</span><div id="br-shine" data-layout-allow-overflow></div></div>
   <div id="br-rule"></div>
   <div id="br-tag">WHERE EVERY GIFT BRINGS A SMILE.</div>
   <div id="br-cats">Toys<span>|</span>Gifts<span>|</span>Stationery<span>|</span>Novelty</div>
  </div>
 </section>

 <!-- overlays -->
 <section id="flash" class="clip" data-start="0" data-duration="60" data-track-index="8" style="z-index:20;opacity:0"></section>
 <section id="blackout" class="clip" data-start="0" data-duration="60" data-track-index="9" style="z-index:21"></section>
 <section id="subs-layer" class="clip" data-start="0" data-duration="60" data-track-index="10" style="z-index:30">
  <div id="subs">__SUBS__</div>
 </section>
</div>

<script>
 window.__timelines = window.__timelines || {};
 const tl = gsap.timeline({ paused: true });
 const fadeIn = (sel, t, d = 0.5) => tl.fromTo(sel, { opacity: 0 }, { opacity: 1, duration: d, ease: "power1.inOut" }, t);
 const cutIn = (sel, t) => tl.fromTo(sel, { opacity: 0 }, { opacity: 1, duration: 0.01 }, t);
 const cutOut = (sel, t) => tl.to(sel, { opacity: 0, duration: 0.01 }, t);

 // global: open from black
 tl.fromTo("#blackout", { opacity: 1 }, { opacity: 0, duration: 0.9, ease: "power2.out" }, 0);

 // ---------- S1 hook (0 - 6.5)
 tl.fromTo("#s1-walkers", { x: -760 }, { x: 0, duration: 3.1, ease: "sine.out" }, 0);
 tl.fromTo("#s1-kid-bob", { y: 0 }, { y: -9, duration: 0.26, ease: "sine.inOut", yoyo: true, repeat: 11 }, 0);
 tl.fromTo("#s1-mom-bob", { y: 0 }, { y: -7, duration: 0.3, ease: "sine.inOut", yoyo: true, repeat: 9 }, 0);
 tl.fromTo("#s1-mom", { x: 0 }, { x: 70, duration: 0.6, ease: "sine.out" }, 3.0);
 tl.fromTo("#s1-kid", { scaleY: 1 }, { scaleY: 0.94, duration: 0.12, yoyo: true, repeat: 1, transformOrigin: "50% 100%" }, 3.05);
 tl.fromTo("#s1-kid-head", { rotation: 0, x: 0 }, { rotation: 10, x: 6, duration: 0.35, ease: "back.out(2)", transformOrigin: "50% 95%" }, 3.1);
 tl.fromTo("#s1-spark", { opacity: 0, scale: 0 }, { opacity: 1, scale: 1.4, duration: 0.3, ease: "back.out(3)", transformOrigin: "50% 50%" }, 3.2);
 tl.to("#s1-spark", { opacity: 0, duration: 0.4 }, 3.8);
 tl.fromTo("#s1-glow", { opacity: 0.35 }, { opacity: 0.95, duration: 2.5, ease: "sine.inOut" }, 3.2);
 tl.fromTo(".stm", { y: 0, opacity: 0.55, scale: 0.6 }, { y: -150, opacity: 0, scale: 1.6, duration: 1.4, ease: "sine.out", repeat: 3, stagger: 0.45, transformOrigin: "50% 50%" }, 0);
 tl.fromTo("#s1-world", { scale: 1, x: 0 }, { scale: 1.9, duration: 2.7, ease: "power2.inOut", transformOrigin: "69% 57%" }, 3.8);

 // ---------- S2 dream (6 - 14.5)
 fadeIn("#s2", 6, 0.5);
 tl.fromTo("#s2-a", { scale: 1 }, { scale: 1.12, duration: 3.5, ease: "sine.out", transformOrigin: "50% 62%" }, 6);
 tl.fromTo("#s2-refl", { x: -300 }, { x: 1800, duration: 2.4, ease: "power1.inOut" }, 6.6);
 tl.fromTo(".tw", { scale: 0.2, opacity: 0.2 }, { scale: 1.2, opacity: 1, duration: 0.5, yoyo: true, repeat: 5, stagger: 0.3, ease: "sine.inOut", transformOrigin: "50% 50%" }, 6.3);
 cutIn("#s2-b", 9.3);
 tl.fromTo("#s2-face", { scale: 1 }, { scale: 1.07, duration: 2.9, ease: "sine.out", transformOrigin: "50% 50%" }, 9.3);
 tl.to("#s2-smile1", { opacity: 0, duration: 0.2 }, 10.0);
 tl.fromTo("#s2-smile2", { opacity: 0 }, { opacity: 1, duration: 0.2, immediateRender: false }, 10.0);
 tl.fromTo("#s2-eyes", { scaleY: 1 }, { scaleY: 0.1, duration: 0.08, yoyo: true, repeat: 1, transformOrigin: "50% 50%" }, 11.3);
 tl.fromTo("#s2-fog", { opacity: 0 }, { opacity: 0.35, duration: 0.5, yoyo: true, repeat: 1 }, 10.4);
 cutIn("#s2-c", 12.2);
 tl.fromTo("#s2-glasses", { y: 0 }, { y: 12, duration: 0.5, ease: "power2.out" }, 12.6);
 tl.fromTo("#s2-shop-head", { rotation: 0 }, { rotation: -7, duration: 0.6, ease: "sine.inOut", transformOrigin: "50% 90%" }, 12.5);
 tl.fromTo("#s2-c", { scale: 1 }, { scale: 1.06, duration: 2.3, ease: "sine.out", transformOrigin: "60% 40%", immediateRender: false }, 12.2);

 // ---------- S3 emotional moment (14 - 22.5)
 fadeIn("#s3", 14, 0.5);
 tl.fromTo("#s3-world", { scale: 1 }, { scale: 1.07, duration: 8.5, ease: "sine.inOut", transformOrigin: "45% 45%" }, 14);
 tl.fromTo("#s3-mom-head", { rotation: 0 }, { rotation: 9, duration: 0.8, ease: "sine.inOut", transformOrigin: "50% 92%" }, 14.7);
 tl.fromTo("#s3-kid-head", { rotation: 0 }, { rotation: -8, duration: 0.6, ease: "sine.inOut", transformOrigin: "50% 95%" }, 15.4);
 tl.to("#s3-mom-head", { rotation: -14, duration: 1.0, ease: "sine.inOut" }, 16.6);
 tl.fromTo("#s3-mom", { y: 0, x: 0 }, { y: 120, x: -40, duration: 0.9, ease: "power2.inOut" }, 18.0);
 tl.to("#s3-mflat", { opacity: 0, duration: 0.4 }, 18.6);
 tl.fromTo("#s3-msmile", { opacity: 0 }, { opacity: 1, duration: 0.4, immediateRender: false }, 18.6);
 tl.fromTo("#s3-kid", { y: 0 }, { y: -10, duration: 0.3, yoyo: true, repeat: 1, ease: "sine.inOut" }, 21.2);

 // ---------- S4 surprise (22 - 34.5)
 fadeIn("#s4", 22, 0.4);
 tl.fromTo("#card-txt", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.5, ease: "power2.out" }, 22.3);
 tl.to("#card-txt", { opacity: 0, duration: 0.35 }, 23.65);
 tl.to("#s4-card", { opacity: 0, duration: 0.35 }, 23.7);
 tl.fromTo("#s4-kid", { x: -300 }, { x: 860, duration: 2.6, ease: "sine.out" }, 24.0);
 tl.fromTo("#s4-kid-bob", { y: 0 }, { y: -9, duration: 0.26, yoyo: true, repeat: 9, ease: "sine.inOut" }, 24.0);
 tl.fromTo("#s4-door", { scaleX: 1 }, { scaleX: 0.15, duration: 0.45, ease: "power2.out", transformOrigin: "100% 50%" }, 24.6);
 tl.fromTo("#s4-shop", { opacity: 0, x: 80 }, { opacity: 1, x: 0, duration: 0.5, ease: "power2.out" }, 24.9);
 tl.fromTo("#s4-arm", { rotation: -25 }, { rotation: 20, duration: 0.28, yoyo: true, repeat: 6, ease: "sine.inOut", transformOrigin: "50% 100%" }, 25.4);
 tl.fromTo("#s4-kid-head", { rotation: 0 }, { rotation: 10, duration: 0.4, ease: "back.out(2)", transformOrigin: "50% 95%" }, 26.5);
 cutIn("#s4-int", 28.0);
 tl.fromTo("#s4-int", { scale: 1 }, { scale: 1.1, duration: 6.5, ease: "sine.inOut", transformOrigin: "50% 60%", immediateRender: false }, 28.0);
 tl.fromTo("#s4-box", { x: 700 }, { x: 0, duration: 1.3, ease: "power3.out" }, 28.3);
 tl.fromTo("#s4-motes circle", { y: 0 }, { y: -70, duration: 6, ease: "sine.inOut", stagger: 0.3 }, 28.0);
 tl.fromTo(["#s4-hand1", "#s4-hand2"], { y: 300 }, { y: 0, duration: 0.8, ease: "power2.out" }, 30.6);
 tl.fromTo("#s4-shop2-head", { rotation: 0 }, { rotation: 8, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 1, transformOrigin: "50% 90%" }, 30.2);

 // ---------- S5 happiness + twist (34 - 46.5)
 fadeIn("#s5", 34, 0.35);
 tl.fromTo("#s5-bow", { y: 0, rotation: 0, opacity: 1 }, { y: -320, rotation: 50, opacity: 0, duration: 0.6, ease: "power2.in", transformOrigin: "50% 50%" }, 34.4);
 tl.fromTo("#s5-lid", { y: 0, rotation: 0, opacity: 1 }, { y: -520, rotation: -22, opacity: 0, duration: 0.7, ease: "power2.in", transformOrigin: "50% 50%" }, 34.9);
 tl.fromTo("#s5-rays", { opacity: 0, rotation: -8 }, { opacity: 0.75, rotation: 8, duration: 2.6, ease: "sine.out", transformOrigin: "50% 62%" }, 35.1);
 tl.fromTo("#s5-car", { opacity: 0, y: 240, scale: 0.85 }, { opacity: 1, y: -40, scale: 1, duration: 0.8, ease: "back.out(1.6)", transformOrigin: "50% 50%" }, 35.3);
 tl.fromTo(".cf", { x: 0, y: 0, rotation: 0, opacity: 1 }, { x: (i, el) => +el.dataset.dx, y: (i, el) => +el.dataset.dy, rotation: (i, el) => +el.dataset.r, opacity: 0, duration: 1.6, ease: "power2.out", stagger: 0.015 }, 35.35);
 cutIn("#s5-b", 36.6);
 tl.fromTo("#s5-joy", { scale: 1 }, { scale: 1.04, duration: 0.25, yoyo: true, repeat: 5, ease: "sine.inOut", transformOrigin: "50% 60%" }, 36.6);
 tl.fromTo(".tw2", { scale: 0.2, opacity: 0 }, { scale: 1.3, opacity: 1, duration: 0.4, yoyo: true, repeat: 3, stagger: 0.2, transformOrigin: "50% 50%" }, 36.7);
 cutIn("#s5-c", 38.2);
 tl.fromTo("#s5-shop-head", { rotation: 0 }, { rotation: 12, duration: 0.6, ease: "sine.inOut", transformOrigin: "50% 90%" }, 38.4);
 tl.fromTo("#s5-mom-door", { opacity: 0.35 }, { opacity: 1, duration: 0.9, ease: "sine.inOut", immediateRender: false }, 38.9);
 cutIn("#s5-d", 40.1);
 tl.fromTo("#fb-label", { opacity: 0 }, { opacity: 0.9, duration: 0.3 }, 40.2);
 tl.to("#fb-label", { opacity: 0, duration: 0.2 }, 41.7);
 tl.fromTo(".note", { x: -260, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, stagger: 0.18, ease: "power2.out" }, 40.3);
 tl.fromTo("#s5-ribbon2", { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.4, ease: "back.out(2)", transformOrigin: "50% 50%" }, 41.1);
 tl.fromTo("#s5-bulb-glow", { opacity: 0.85 }, { opacity: 0.6, duration: 0.12, yoyo: true, repeat: 5 }, 40.4);
 tl.fromTo("#flash", { opacity: 0 }, { opacity: 1, duration: 0.12 }, 41.85);
 cutIn("#s5-e", 41.98);
 tl.to("#flash", { opacity: 0, duration: 0.3 }, 41.98);
 tl.fromTo("#s5-kid2", { x: -340 }, { x: 0, duration: 0.5, ease: "power2.out" }, 42.0);
 tl.fromTo("#s5-hug", { scale: 1 }, { scale: 1.08, duration: 4.5, ease: "sine.out", transformOrigin: "50% 55%" }, 42.0);
 tl.fromTo("#s5-mom2-head", { rotation: 0 }, { rotation: -10, duration: 0.6, ease: "sine.inOut", transformOrigin: "50% 92%" }, 42.4);
 tl.to("#s5-mom2-head", { rotation: 6, duration: 0.6, ease: "sine.inOut" }, 43.3);
 tl.fromTo(".ht", { y: 0, opacity: 0, scale: 0.4 }, { y: -260, opacity: 1, scale: 1.1, duration: 2.2, ease: "sine.out", stagger: 0.4, transformOrigin: "50% 50%" }, 42.8);
 tl.to(".ht", { opacity: 0, duration: 0.6, stagger: 0.4 }, 44.6);

 // ---------- S6 brand message (46 - 53.5)
 fadeIn("#s6", 46, 0.35);
 tl.fromTo("#s6-car", { x: -500 }, { x: 1900, duration: 2.7, ease: "power1.inOut" }, 46.1);
 tl.fromTo("#s6-car", { y: 0 }, { y: -10, duration: 0.15, yoyo: true, repeat: 15, ease: "sine.inOut" }, 46.1);
 tl.fromTo(".dust", { opacity: 0, scale: 0.3 }, { opacity: 0.8, scale: 1.6, duration: 0.5, stagger: 0.28, ease: "power1.out", transformOrigin: "50% 50%" }, 46.3);
 tl.to(".dust", { opacity: 0, duration: 0.6, stagger: 0.28 }, 46.8);
 tl.fromTo("#s6-kids", { x: -400 }, { x: 1300, duration: 3.2, ease: "none" }, 46.2);
 tl.fromTo(".kidrun", { y: 0 }, { y: -14, duration: 0.2, yoyo: true, repeat: 15, ease: "sine.inOut", stagger: 0.07 }, 46.2);
 cutIn("#s6-b", 49.2);
 tl.fromTo("#s6-car2", { x: -1100 }, { x: 0, duration: 1.1, ease: "power3.out" }, 49.2);
 tl.fromTo("#s6-room", { scale: 1 }, { scale: 1.14, duration: 4.3, ease: "sine.inOut", transformOrigin: "50% 50%" }, 49.2);
 tl.fromTo(".strip", { opacity: 0.6 }, { opacity: 1, duration: 0.6, yoyo: true, repeat: 5, ease: "sine.inOut" }, 49.4);
 tl.fromTo(".tw3", { scale: 0.2, opacity: 0 }, { scale: 1.2, opacity: 1, duration: 0.45, yoyo: true, repeat: 5, stagger: 0.25, transformOrigin: "50% 50%" }, 49.6);

 // ---------- S7 brand reveal (53 - 60)
 fadeIn("#s7", 53, 0.5);
 tl.fromTo(".brb", { y: 0, opacity: 0 }, { y: (i) => -40 - (i % 4) * 25, opacity: (i) => 0.35 + (i % 3) * 0.2, duration: 7, ease: "none" }, 53);
 tl.fromTo("#br-dot", { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.7, ease: "back.out(2.2)" }, 54.25);
 tl.fromTo("#br-word .ch", { y: 120, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, ease: "power4.out", stagger: 0.06 }, 54.6);
 tl.fromTo("#br-shine", { x: "-120%", opacity: 0 }, { x: "320%", opacity: 1, duration: 1.1, ease: "power2.inOut" }, 55.7);
 tl.to("#br-shine", { opacity: 0, duration: 0.1 }, 56.8);
 tl.fromTo("#br-rule", { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: "power3.out" }, 56.1);
 tl.fromTo("#br-tag", { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: "power3.out" }, 56.35);
 tl.fromTo("#br-cats", { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: "power3.out" }, 57.1);
 tl.fromTo("#br-lockup", { scale: 0.97 }, { scale: 1.02, duration: 7, ease: "sine.out" }, 53);

 // ---------- subtitles
 document.querySelectorAll(".sub").forEach((el) => {
  const a = +el.dataset.in, b = +el.dataset.out;
  tl.fromTo(el, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.3, ease: "power2.out" }, a);
  tl.to(el, { opacity: 0, duration: 0.3, ease: "power2.in" }, b - 0.3);
 });

 window.__timelines["sova-film"] = tl;
</script>
</body>
</html>
"""


def build(out_dir, assets_dir):
    for name, (w, h) in VARIANTS.items():
        ws = Path(out_dir) / f"film-{name}"
        if ws.exists():
            shutil.rmtree(ws)
        shutil.copytree(assets_dir, ws / "assets")
        u = min(w, h) / 100
        vertical = h > w
        subs = "".join(
            f'<div class="sub" data-in="{a}" data-out="{b}" style="opacity:0"><div class="box"><div class="bn">{bn}</div><div class="en">{en}</div></div></div>'
            for a, b, bn, en in SUBS)
        rnd = random.Random(7)
        brb = []
        for _ in range(18):
            r = rnd.randint(int(min(w, h) * 0.015), int(min(w, h) * 0.07))
            brb.append(f'<circle class="brb" cx="{rnd.randint(0, w)}" cy="{rnd.randint(0, h)}" r="{r}" fill="url(#gBokeh)"/>')
        dust = "".join(f'<circle class="dust" cx="{200 + i * 230}" cy="{1090 - (i % 2) * 20}" r="{18 + (i % 3) * 6}" opacity="0"/>' for i in range(7))
        lib = (LIB.replace("__WINDOW_TOYS__", toys(3, [880, 960], 996, 1210, 0.45))
                  .replace("__SHELF_TOYS__", toys(11, [500, 800, 1100], 20, 1580, 1.0))
                  .replace("__SHOWROOM_TOYS__", toys(21, [500, 760, 1020, 1140], 110, 470, 0.9) + toys(22, [470, 740, 1010, 1140], 620, 980, 0.9) + toys(23, [500, 760, 1020, 1140], 1130, 1490, 0.9)))
        html = (TEMPLATE.replace("__LIB__", lib)
                .replace("__SUBS__", subs).replace("__BRBOKEH__", "".join(brb)).replace("__CONFETTI__", confetti(5))
                .replace("__DUST__", dust)
                .replace("__SUBBOTTOM__", f"{int(h * 0.2)}px" if vertical else f"{int(h * 0.06)}px")
                .replace("__FBTOP__", f"{int(h * 0.2)}px" if vertical else f"{int(h * 0.07)}px")
                .replace("__W__", str(w)).replace("__H__", str(h)).replace("__U__", f"{u:.2f}"))
        (ws / "index.html").write_text(html, encoding="utf-8")
        print(ws)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
