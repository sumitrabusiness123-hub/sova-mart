# A SMALL GIFT, A THOUSAND SMILES — Production Bible

**Brand:** SOVA MART (Dhupguri, Jalpaiguri, West Bengal) · **Tagline:** WHERE EVERY GIFT BRINGS A SMILE
**Language:** Bengali, with Bengali + English subtitles · **Runtime:** 60 s · **Versions:** 9:16 (Reels/Shorts) and 16:9 (YouTube)
**Production system:** [OpenMontage](https://github.com/calesthio/OpenMontage) · pipeline `cinematic` · project id `a-small-gift-a-thousand-smiles`

---

## 0. Production status

| Item | Status |
|---|---|
| Story, characters, storyboard, dialogue, VO, subtitles, audio plan, edit timeline, captions | ✅ Done (this folder) |
| OpenMontage artifacts (`script.json`, `scene_plan.json`, `decision_log.json`) | ✅ Done (`openmontage/`, schema-validated) |
| **60 s illustrated film, 9:16 + 16:9, with original soundtrack and burned-in Bengali + English subtitles** | ✅ **Rendered** (delivered as files, kept out of git because this repo auto-deploys to the live site); see "The illustrated film" below |
| Scene 7 brand reveal on its own: 9:16 + 16:9 | ✅ Rendered: `brand-reveal/renders/` |
| Ultra-realistic live-action version (AI video generation) | ⛔ **Blocked**: no video, image, TTS or music provider is configured. See §13 |
| Spoken Bengali dialogue / VO | ⛔ **Blocked**: no Bengali TTS is configured. The film carries the lines as on-screen subtitles |

### The illustrated film (what was actually rendered)
With no AI video provider available, the full 60 s story was produced as a **hand-built illustrated (flat vector, storybook) animation**. It uses the same seven scenes, characters, props, colours and timings as this storyboard and was rendered with OpenMontage + HyperFrames:
- `renders/a-small-gift-9x16.mp4`: 1080×1920, Reels / Shorts / FB Reels
- `renders/a-small-gift-16x9.mp4`: 1920×1080, YouTube

Picture: `film/build_film.py` (all art is SVG drawn in code; a 1600×1600 stage is cropped so the action stays safe in both ratios).
Sound: `film/build_audio.py` is an **original score synthesised from scratch** (felt piano, strings, pizzicato, celesta, a light-percussion lift and the 4-note SOVA MART sonic logo D–F♯–A–D′), with street ambience, door bell, paper, crickets and toy-car sound effects on cue. No samples and no licensing needed. There is no spoken voice: the dialogue and VO lines appear as dual Bengali + English subtitles.

Rebuild:
```bash
python3 film/build_film.py <out_dir> <assets_dir>
```
Then run `npx hyperframes render --quality high --output film.mp4` inside each workspace, then:
```bash
python3 film/build_audio.py soundtrack.wav
```
Finally mux the video with `soundtrack.wav` (AAC 320k, loudnorm −14 LUFS).
`assets_dir` holds `gsap.min.js` and `fonts/` (Poppins 500/600/800 from `@fontsource/poppins`, Noto Sans Bengali 500/700 from `@fontsource/noto-sans-bengali`).

> **Duration note.** The brief asks for 60 s, but its scene timings add up to 85 s. This plan compresses the same seven beats into **60 s**. An 85 s YouTube extended cut is possible with the brief's original timings (§11).

---

## 1. The story (complete)

**Logline:** A boy falls in love with a toy car he knows his family can't easily afford. The next day it is waiting for him as a "surprise from the shop". Only at the end does he learn who really bought it.

It is golden hour in a small North Bengal town. Tuku, 7, is walking home beside his mother, Mala, when he stops in front of an old toy shop. Behind the glass sits a shiny red remote-control car. He presses his palms to the window. *"Maa, I really love this car!"*

Mala sees the price tag (we never do) and then looks at her son. She doesn't say no. *"Let's see, sweetheart. I'll try."* Tuku nods; he has heard "I'll try" before. Inside, the shopkeeper, Haren-da, has watched the whole moment over his reading glasses.

The next afternoon Tuku passes the shop again, and Haren-da waves him in. On the counter is a box wrapped in navy paper with a coral ribbon. *"A little surprise, just for you!"*

Tuku tears it open. It's the red car. He gasps, laughs and hugs the box. Then Haren-da's eyes drift to the doorway, and Tuku follows them. His mother is standing there.

**Twist (2-second flashback):** the night before, after the shop had closed, Mala stood at the counter counting folded notes from a small cloth purse while Haren-da wrapped the box.

Tuku runs into her arms. Mala looks over his head at the shopkeeper: *"Thank you so much!"*

Out on the lane, the car zips between rickshaw wheels and neighbourhood kids chase it, laughing. The car rolls out of frame and **match-cuts** into a bright, premium SOVA MART showroom full of toys, gifts and colour. VO: *"A gift isn't just a thing. It is love, feeling, and a story of a thousand smiles."* The SOVA MART logo resolves.

**Why it works:** the "problem" is real but quiet (affordability, without melodrama). The "surprise" makes the shop look generous, and the twist moves the real generosity to the mother. That turns the brand line into the theme: *a gift is love.* SOVA MART is the place where that love becomes a smile.

---

## 2. Character & prop reference sheet (lock these first)

Generate a **reference sheet** for each item before any video: front, ¾ and profile views on a neutral warm-grey background, plus one in-costume full-body shot. Save them as `refs/<id>_*.png` and pass them as image references to every shot. Use the **exact wording below** in every prompt (copy-paste the block, do not paraphrase).

### CHAR-01 · TUKU (child, 7)
> 7-year-old Bengali Indian boy, slim build, warm medium-brown skin, round face, large expressive dark-brown eyes, short straight black hair with a soft side fringe falling over his left eyebrow, small gap between his front teeth, thin black thread tied on right wrist. Wears a mustard-yellow half-sleeve cotton shirt with small brown buttons, navy-blue cotton shorts, worn tan leather sandals. Natural, unposed child behaviour.

### CHAR-02 · MALA (mother, ~30)
> 30-year-old Bengali Indian woman, slender, medium-brown skin, oval face, kind tired eyes, black hair centre-parted in a low bun, thin line of sindoor in the parting, small round red bindi, one white shankha bangle and one red pola bangle on each wrist. Wears a soft teal handloom cotton saree with a thin red border, draped in everyday Bengali style, and carries a cream cloth shoulder bag with vegetables (green leaves visible). Gentle, composed, understated emotion.

### CHAR-03 · HAREN-DA (toy-shop owner, ~60)
> 60-year-old Bengali Indian man, medium build, light-brown skin, kind wrinkled eyes, short grey hair, neatly trimmed grey moustache, round thin-rimmed reading glasses low on his nose. Wears a cream cotton kurta under a brown knitted sleeveless sweater vest and a wristwatch with a brown leather strap. Calm, warm, slightly playful.

### PROP-01 · THE CAR
> Glossy cherry-red remote-control toy car, compact off-road buggy shape, about 30 cm long, chunky black rubber tyres with silver hubs, black roll-bar, small white headlights. No text, logos or stickers. Matching white-and-red handheld remote with a short silver antenna.

### PROP-02 · THE GIFT BOX
> Rectangular gift box about 35 × 20 × 15 cm, wrapped in matte navy-blue paper (#2b3a67) with a coral satin ribbon (#ff7a59) tied in a full bow on top. No tag, no text.
*(The box carries SOVA MART's colours, so the gift becomes the logo's dot; see the end card.)*

### LOC-01 · THE LANE (small North Bengal town, winter, golden hour)
> Narrow small-town market lane in North Bengal, India, at golden hour: low tin-roofed shops with weathered pastel walls, overhead tangled electric wires, a cycle-rickshaw and a parked e-rickshaw (toto), a tea stall with steam rising from a kettle, a few shoppers in shawls, warm haze, dust motes in low sun, distant areca palms. No readable signboards or text.

### LOC-02 · HAREN-DA'S TOY SHOP
> Old wooden-fronted toy shop with a large glass display window and a glass-panelled wooden door with a small brass bell. Warm tungsten bulbs inside, wooden shelves with colourful toys (dolls, kites, wooden trains, balls, board-game boxes with no readable text), a glass-top counter. The red car sits on a small raised platform in the window's centre. **The shop sign is out of frame or blurred; no readable text anywhere.**

### LOC-03 · SOVA MART SHOWROOM (brand world)
> Bright modern premium toy & gift showroom: warm cream walls (#fffdf8), navy-blue (#2b3a67) display shelves, coral (#ff7a59) accent lighting strips, neatly lit shelves of soft toys, learning toys, puzzles, wrapped gift hampers, stationery sets and festive decor, polished light-wood floor, soft cinematic key light from above, shallow depth of field. No readable text or logos (the logo is added in post).

---

## 3. Scene-by-scene storyboard (60 s)

| # | Time | Beat | Shot(s) | Audio |
|---|---|---|---|---|
| 1 | 0:00–0:06 | **Hook** | 1A wide tracking (Tuku & Mala walking, lane) → Tuku stops dead; 1B low-angle reverse: shop window glowing | VO line 1 · street ambience · piano enters |
| 2 | 0:06–0:14 | **The dream** | 2A close-up: the car in the window (rack focus from glass reflection → car); 2B ECU Tuku's eyes, the car reflected in them; 2C OTS Haren-da notices | Dialogue: Tuku · shop bell faint |
| 3 | 0:14–0:22 | **Emotional moment** | 3A medium two-shot: Mala glances at the tag, then at Tuku; 3B close-up Mala, a small brave smile | Dialogue: Mala · piano + soft strings |
| 4 | 0:22–0:34 | **Surprise** | 4A next day, wide: Tuku walks past; Haren-da waves him in (door bell); 4B slow push-in: the gift box slides across the counter; 4C Haren-da, warm close-up | Dialogue: Haren-da · bell · paper rustle · music rises |
| 5 | 0:34–0:46 | **Happiness + twist** | 5A Tuku tears the wrapping and lifts the car (hero); 5B Haren-da glances to the door; 5C **flashback (2 s, cooler night grade)**: Mala counting notes at the counter; 5D Tuku runs into Mala's hug; 5E Mala to Haren-da | Dialogue: Mala "Thank you" · music swell, then a breath of silence before the hug |
| 6 | 0:46–0:53 | **Brand message** | 6A low tracking: the car zips through the lane, kids chasing; 6B **match cut** on the rolling car into the SOVA MART showroom; 6C slow dolly through the shelves | VO line 2 · toy-car whirr · uplifting music |
| 7 | 0:53–1:00 | **Brand reveal** | Rendered HyperFrames end card: ribbon → coral dot → SOVA MART → tagline → categories | VO tagline · sonic logo |

---

## 4. AI video prompts — per shot

**Global style suffix (append to every prompt):**
> Ultra-realistic cinematic live-action, shot on ARRI Alexa 35 with Cooke S4 primes, natural skin texture, true-to-life Indian faces, film grain, soft halation, warm filmic colour grade, realistic shadows, 24 fps, subtle natural motion.

**Global negative prompt:**
> text, letters, subtitles, watermark, logo, signage text, brand names, distorted face, deformed hands, extra fingers, fused fingers, extra limbs, plastic skin, cartoon, CGI look, oversaturated, jitter, warping, morphing objects, flicker, changing clothes, changing hairstyle, duplicate characters, camera shake, fisheye

**How to generate:** (1) make the reference sheets (§2). (2) Make a **keyframe still** for every shot with image-to-image from the refs. (3) Animate each keyframe with **image-to-video** (this keeps faces, costumes and props consistent). (4) For dialogue shots, run a **lip-sync pass** on the final Bengali audio. Generate the 9:16 and 16:9 versions **separately from the same keyframe**, using the framing notes (do not crop 16:9 to 9:16, or faces get cut).

---

### SCENE 1: THE HOOK (0:00–0:06)

**1A · 0:00–0:03.5 · Establishing tracking shot**
- **Prompt:** Golden-hour small-town market lane in North Bengal [LOC-01]. A 7-year-old boy [CHAR-01] walks beside his mother [CHAR-02], holding the edge of her saree. The camera tracks smoothly alongside them from the left at child height. Mid-stride the boy suddenly stops and turns his head sharply to the right, eyes widening at something off-screen. His mother takes one more step, then pauses and looks back at him.
- **Camera / lens:** Steadicam lateral tracking, 32 mm, f/2.8, eye-level to the child. **9:16:** the pair is centred in the lower third with lots of lane depth above. **16:9:** the pair is on the left third, with the lane receding to the right.
- **Lighting:** Low sun behind and to the right of the camera, warm key at 3200 K, backlit dust and rim light on hair.
- **Emotion:** Ordinary walk → sudden curiosity.
- **Background action:** A cycle-rickshaw crosses at the back; steam rises from the tea stall; two shoppers chat.
- **SFX:** Street ambience (rickshaw bell, distant chatter, footsteps on packed earth).
- **Transition:** Hard cut on the head-turn to 1B.

**1B · 0:03.5–0:06 · Reveal**
- **Prompt:** Low-angle shot from the boy's eye level, looking at an old toy shop's glowing glass window [LOC-02]. Warm tungsten light spills onto the dusty street. Through the glass, colourful toys are softly out of focus and a small red shape gleams at the centre. The boy's silhouette enters the frame's edge as he steps toward the window.
- **Camera / lens:** Slow push-in, 24 mm, f/2. **9:16:** the window fills the upper two-thirds. **16:9:** the window is centred, with the boy's shoulder as foreground on the left.
- **Lighting:** Contrast between the warm shop interior and the golden street.
- **Emotion:** Wonder.
- **SFX:** Ambience dips; a soft magical shimmer (subtle, not cartoonish).
- **VO (over 1A–1B):** "প্রতিটি শিশুর চোখে লুকিয়ে থাকে হাজারো স্বপ্ন।"
- **Transition:** Match on window glass → 2A.

### SCENE 2: THE DREAM (0:06–0:14)

**2A · 0:06–0:09 · The car**
- **Prompt:** Close-up through a shop display window: a glossy cherry-red remote-control buggy [PROP-01] on a small raised platform, lit by a warm spotlight. Focus racks from the boy's faint reflection on the glass to the car. Bokeh of colourful toys behind.
- **Camera / lens:** Locked off, 85 mm macro, f/1.8, **rack focus** from reflection to car.
- **Lighting:** Warm spot on the car, gentle specular highlights on the red paint.
- **SFX:** Muffled street through the glass.
- **Transition:** Cut to 2B.

**2B · 0:09–0:12 · The eyes (dialogue)**
- **Prompt:** Extreme close-up of the 7-year-old boy [CHAR-01] with both palms and his nose almost touching the shop glass, eyes wide and shining with the red car reflected in them, slow excited breath fogging the glass a little, a growing smile showing the gap in his front teeth. He turns his head toward his mother and speaks.
- **Camera / lens:** 100 mm, f/2, shallow depth of field, very slow push-in.
- **Lighting:** Warm window glow on his face, golden rim from the street behind.
- **Emotion:** Pure, genuine longing and excitement. Not exaggerated.
- **Dialogue (TUKU, excited, breathy):** "মা, এই গাড়িটা আমার খুব পছন্দ!"
- **Lip-sync:** Yes.

**2C · 0:12–0:14 · The shopkeeper notices**
- **Prompt:** Inside the toy shop: an over-the-shoulder shot from behind an elderly shopkeeper [CHAR-03] at the glass counter. In soft focus through the display window, a small boy is pressing his hands to the glass while his mother stands beside him. The shopkeeper lowers his reading glasses slightly and watches with a small, thoughtful smile.
- **Camera / lens:** 50 mm, f/2, focus pulls from the window to the shopkeeper's face as he turns slightly.
- **Lighting:** Warm interior tungsten, golden exterior.
- **SFX:** The shop clock ticks; a faint door bell as another customer leaves.
- **Transition:** Soft cut.

### SCENE 3: THE EMOTIONAL MOMENT (0:14–0:22)

**3A · 0:14–0:18 · Two-shot**
- **Prompt:** Medium two-shot outside the toy shop at golden hour. The mother [CHAR-02] glances at a small price tag beside the red car (the tag is not readable), her face stays composed, and then she slowly looks down at her son [CHAR-01], who is gazing up at her hopefully. A quiet pause.
- **Camera / lens:** 50 mm, f/2.8, locked off, eye-level to the mother. **9:16:** stack them vertically (mother above, boy below). **16:9:** profile two-shot.
- **Emotion:** Love and quiet financial worry, realistic, **no tears**.
- **Music:** Soft emotional piano solo.

**3B · 0:18–0:22 · Close-up (dialogue)**
- **Prompt:** Close-up of the mother [CHAR-02] crouching to her son's level. She tucks his fringe aside with her bangled hand and gives a small, brave, tender smile, then speaks softly.
- **Camera / lens:** 85 mm, f/1.8, slow push-in.
- **Lighting:** Low golden sun on one side of her face, soft fill from the shop window.
- **Dialogue (MALA, soft, warm, a tiny hesitation before "চেষ্টা"):** "দেখি সোনা, চেষ্টা করব।"
- **SFX:** Bangles clink softly.
- **Transition:** **Dip to warm white (8 frames)** = time passes → next day.

### SCENE 4: THE SURPRISE (0:22–0:34)

**4A · 0:22–0:26 · Next day**
- **Prompt:** Next afternoon, same lane, warm afternoon light [LOC-01]. The boy [CHAR-01, same outfit] walks past the toy shop slowly, glancing sideways at the window. The shop door opens with a brass bell and the shopkeeper [CHAR-03] leans out, smiling, and beckons him inside with a little wave.
- **Camera / lens:** 35 mm, f/2.8, slow pan following the boy.
- **SFX:** **Shop door bell**, footsteps, ambience.

**4B · 0:26–0:30 · The box (hero push-in)**
- **Prompt:** Inside the warm toy shop, on a glass-top counter: the shopkeeper's hands slowly slide a gift box wrapped in matte navy-blue paper with a coral satin bow [PROP-02] toward the boy, whose small hands enter frame from below. Dust motes float in a sunbeam.
- **Camera / lens:** **Slow cinematic push-in**, 50 mm, f/2, from counter height.
- **Lighting:** Sunbeam across the counter, warm tungsten fill.
- **SFX:** **Gift-wrap paper rustle**, the box slides on glass.
- **Music:** Strings begin a gentle emotional rise.

**4C · 0:30–0:34 · Shopkeeper (dialogue)**
- **Prompt:** Medium close-up of the elderly shopkeeper [CHAR-03] leaning on the counter, his eyes twinkling over his reading glasses, speaking warmly to the boy just off-frame.
- **Camera / lens:** 85 mm, f/2, locked.
- **Dialogue (HAREN-DA, playful, warm):** "তোমার জন্য একটা ছোট্ট সারপ্রাইজ!"
- **Transition:** Cut on the boy's reaction.

### SCENE 5: THE HAPPINESS + TWIST (0:34–0:46)

**5A · 0:34–0:38 · Opening the gift (hero)**
- **Prompt:** Close-up of the boy [CHAR-01] pulling the coral ribbon and tearing the navy paper open, lifting the lid and revealing the glossy red remote-control car [PROP-01]. His mouth falls open, then he laughs in disbelief and hugs the car to his chest.
- **Camera / lens:** 50 mm, f/1.8, handheld-smooth, slightly low angle.
- **Emotion:** Authentic surprise → pure joy.
- **SFX:** Paper tearing, ribbon slipping, a delighted gasp.
- **Music:** Emotional musical rise (strings swell).

**5B · 0:38–0:40 · The glance**
- **Prompt:** The shopkeeper [CHAR-03] smiles and glances meaningfully toward the shop doorway; the boy follows his gaze. Rack focus to the doorway, where the mother [CHAR-02] stands in the warm light, quietly smiling.
- **Camera / lens:** 50 mm, **rack focus** from the shopkeeper to the mother.

**5C · 0:40–0:42 · Flashback (the reveal)**
- **Prompt:** Night, the same toy shop after closing: cool blue street light outside, a single warm bulb over the counter. The mother [CHAR-02] counts folded rupee notes from a small cloth purse and places them on the counter while the shopkeeper [CHAR-03] carefully wraps the navy gift box with the coral ribbon. Neither speaks.
- **Camera / lens:** 40 mm, f/2, slow drift. **Grade:** cooler, slightly desaturated, soft vignette.
- **SFX:** Faint crickets, notes being counted. Music drops to a single piano note.
- **Transition:** Whip of light (flash frame) back to the present.

**5D–5E · 0:42–0:46 · Hug and thanks (dialogue)**
- **Prompt:** The boy [CHAR-01] runs to his mother [CHAR-02] and throws his arms around her waist, the red car still in his hand. She hugs him, eyes glistening but smiling, then looks up toward the shopkeeper and speaks with heartfelt gratitude. The shopkeeper places his hand on his heart and nods.
- **Camera / lens:** 35 mm, f/2.8, slow arc around the hug.
- **Dialogue (MALA, heartfelt):** "আপনাকে অনেক ধন্যবাদ!"
- **Music:** A beat of near-silence before the hug, then a full warm swell.

### SCENE 6: THE BRAND MESSAGE (0:46–0:53)

**6A · 0:46–0:49 · Play**
- **Prompt:** Ground-level tracking shot: the red remote-control car [PROP-01] zips along the sunny lane past rickshaw wheels, kicking up a little dust. The boy [CHAR-01] follows with the remote, laughing, and two neighbourhood kids run after it cheering.
- **Camera / lens:** Low-mount tracking at car height, 24 mm, f/4, motion blur at 180°.
- **SFX:** **Toy-car motor whirr**, kids laughing, footsteps.

**6B–6C · 0:49–0:53 · Match cut → showroom**
- **Prompt:** Match cut on the rolling red car: the same car rolls to a stop on a polished light-wood floor inside a bright premium toy & gift showroom [LOC-03]. The camera rises and dollies slowly through navy shelves of soft toys, wrapped gift hampers, puzzles and stationery, with coral accent lights glowing and a family browsing softly out of focus.
- **Camera / lens:** Crane-up into a slow dolly-forward, 35 mm, f/2.8.
- **Lighting:** Premium soft key from above, warm practicals, coral accents.
- **VO (starts 0:45.5, carries over):** "উপহার শুধু জিনিস নয়, উপহার হলো ভালোবাসা, অনুভূতি আর হাজারো হাসির গল্প।"
- **Transition:** Dissolve through the warm coral light into the end card.

### SCENE 7: BRAND REVEAL (0:53–1:00) ✅ rendered
Built in OpenMontage with **HyperFrames** (bespoke "atelier" composition, no AI-generated text, so the logo and spelling are exact):
a coral gift-ribbon sweeps across and cinches into the coral dot (the SOVA MART mark), the **SOVA MART** wordmark rises letter by letter, a light sweep passes over it, then **WHERE EVERY GIFT BRINGS A SMILE.** and **Toys | Gifts | Stationery | Novelty** appear. Navy background with golden bokeh.
- Files: `brand-reveal/renders/sova-brand-reveal-9x16.mp4`, `brand-reveal/renders/sova-brand-reveal-16x9.mp4` (7 s each, 30 fps, silent; conform to the master frame rate and add the sonic logo in the final mix).
- Optional VO tag (warm female voice): "সোভা মার্ট — যেখানে প্রতিটি উপহারে ফোটে হাসি।"

---

## 5. Bengali dialogue (lip-synced)

| Shot | Speaker | Bengali | Delivery |
|---|---|---|---|
| 2B | Tuku (child) | মা, এই গাড়িটা আমার খুব পছন্দ! | Excited, breathy, a little hushed with awe |
| 3B | Mala (mother) | দেখি সোনা, চেষ্টা করব। | Soft, warm; tiny pause before "চেষ্টা করব" |
| 4C | Haren-da | তোমার জন্য একটা ছোট্ট সারপ্রাইজ! | Playful, grandfatherly, twinkle on "সারপ্রাইজ" |
| 5E | Mala | আপনাকে অনেক ধন্যবাদ! | Heartfelt, slightly choked, smiling |

**Casting:** Record real voice actors where possible (a child voice actor with parental consent; a native North Bengal accent). If you use TTS: Azure Neural `bn-IN-TanishaaNeural` (mother/VO) and `bn-IN-BashkarNeural` (shopkeeper). Child TTS voices are weak, so record the child line.

## 6. Bengali voice-over script

| In | Out | Text | Direction |
|---|---|---|---|
| 0:00.5 | 0:05.5 | প্রতিটি শিশুর চোখে… লুকিয়ে থাকে… হাজারো স্বপ্ন। | Warm, intimate storyteller; slow; two breaths |
| 0:45.5 | 0:52.5 | উপহার শুধু জিনিস নয়… উপহার হলো ভালোবাসা, অনুভূতি… আর হাজারো হাসির গল্প। | Rising warmth; lift on "হাজারো হাসির" |
| 0:54.5 | 0:58.5 | সোভা মার্ট — যেখানে প্রতিটি উপহারে ফোটে হাসি। | Confident, smiling; land "হাসি" on the music hit |

Recording: studio booth, large-diaphragm condenser, 48 kHz/24-bit, −23 LUFS integrated for the VO stem, light de-ess, no heavy compression.

## 7. Subtitles

The files are ready to import (UTF-8 SRT, timed to the 60 s cut):
- `subtitles/a-small-gift.bn.srt` (Bengali)
- `subtitles/a-small-gift.en.srt` (English)

Burn-in style for social: Noto Sans Bengali / Poppins SemiBold, cream text (#fffdf8) with a 60 % navy (#2b3a67) box. **9:16 safe zone:** keep subtitles 22–30 % from the bottom (clear of Reels UI). For YouTube, upload them as soft subtitles.

## 8. Background music plan

| Time | Cue | Instrumentation | Notes |
|---|---|---|---|
| 0:00–0:14 | "Window" | Solo felt piano, sparse, 72 bpm, D major | Enters under VO; leaves space for dialogue |
| 0:14–0:22 | "I'll Try" | Piano + soft cello pad | Minor colour (Bm) on Mala's look; no drama |
| 0:22–0:34 | "Next Day" | Pizzicato strings + celesta | Light, curious; rise starts at 4B |
| 0:34–0:46 | "The Gift" | Full string swell → single piano note at the flashback → **½ s silence** → warm swell on the hug | The emotional climax |
| 0:46–0:53 | "A Thousand Smiles" | Uplifting strings + light percussion + acoustic guitar | Positive, inspirational |
| 0:53–1:00 | **Sonic logo** | 4-note celesta/bell motif (D–F♯–A–D′) + soft string chord | The memorable signature; repeat it in every SOVA MART ad |

Music sits at −18 to −20 LUFS under dialogue, with sidechain ducking by 6–8 dB on all dialogue/VO. Sources: a licensed library track (e.g. Epidemic/Artlist) or the OpenMontage `music_gen` tool once a music provider is configured. A placeholder sonic-logo sketch is included at `brand-reveal/sonic-logo-sketch.wav`.

## 9. Sound-effects plan

| Time | SFX |
|---|---|
| 0:00–0:06 | Market ambience (rickshaw bell, distant chatter, tea-stall kettle hiss), child footsteps on earth |
| 0:04 | Soft glass shimmer as the window reveals |
| 0:06–0:14 | Muffled street through glass, shop clock tick, faint door bell |
| 0:18 | Bangles clinking |
| 0:23 | **Shop door brass bell** |
| 0:26–0:30 | Box sliding on glass, **gift-wrap paper rustle** |
| 0:34–0:37 | Ribbon slip, paper tear, lid lift, gasp |
| 0:40–0:42 | Crickets, notes counted (flashback) |
| 0:42 | Running footsteps |
| 0:46–0:50 | **Toy-car motor whirr**, tyre crunch, kids laughing |
| 0:49 | Car stops on a wooden floor (match cut) |
| 0:53 | Ribbon "whoosh", then a soft chime as the dot pops |

## 10. Camera & cinematography rules

- **Lenses:** 24–35 mm for place, 50 mm for people, 85–100 mm for emotion. Never wider than 24 mm on faces.
- **Movement:** Only motivated moves (tracking, slow push-in, rack focus, one crane-up). No handheld shake.
- **Eye-lines:** Tuku is always shot from his own height; adults are shot slightly above him to keep the child's point of view.
- **Lighting continuity:** Day 1 is golden hour (sun from frame right). Day 2 is warm afternoon. The flashback is night, cool. The showroom is clean premium white-warm with coral accents.
- **Grade:** Warm teal-and-amber filmic look, lifted blacks, soft halation on highlights. The flashback is cooler and −20 % saturation. The showroom is the cleanest and brightest, the brand world.
- **Continuity locks:** Same costumes on both days (a deliberate story choice for continuity). The car is always cherry-red with no decals. The box is always navy with a coral bow. No readable text in any generated frame.

## 11. Editing timeline (60 s master)

```
V1  |1A 0-3.5|1B -6|2A -9|2B -12|2C -14|3A -18|3B -22|dip|4A -26|4B -30|4C -34|5A -38|5B -40|5C -42|5D/E -46|6A -49|6B/C -53|7 END CARD -60|
A1  VO .....[0.5–5.5].............................................................[45.5 – 52.5]....[54.5–58.5]
A2  DLG ..............[2B]......[3B].................[4C]...................[5E]
A3  MUSIC piano ............ +cello ........ pizz → swell → note | silence | swell → uplift ........ SONIC LOGO
A4  SFX ambience / bell / paper / car whirr / chime
SUB Bengali + English (SRT)
```

- **Transitions:** hard cuts, except a dip-to-warm-white (3B→4A), a flash frame (5C→5D), a match cut (6A→6B) and a coral-light dissolve (6C→7).
- **Export masters:** H.264 High, 1080×1920 and 1920×1080, 24 fps (or 25 for broadcast), 16–20 Mbps, AAC 320 kbps, −14 LUFS integrated (social), true peak −1 dBTP.
- **Extended 85 s YouTube cut (optional):** use the brief's original timings (Hook 7 s · Dream 11 s · Moment 10 s · Surprise 15 s · Happiness 17 s · Brand 15 s · Reveal 10 s) and give 5C and 6C more room.

## 12. Deliverable versions

| Version | Size | Notes |
|---|---|---|
| **9:16 social** (Reels, Shorts, FB Reels) | 1080×1920 | Faces in the upper-middle third; subtitles 22–30 % from the bottom; first frame = Tuku stopping (strong hook thumbnail) |
| **16:9 YouTube** | 1920×1080 | Wider lane establishing shots; profile two-shots; soft subtitles |

Thumbnail: ECU of Tuku's eyes with the red car reflected (from shot 2B), plus the "A SMALL GIFT, A THOUSAND SMILES" title added in post.

## 13. How to finish the film with OpenMontage

The pipeline is set up (`projects/a-small-gift-a-thousand-smiles`, pipeline `cinematic`). To unlock the remaining scenes, configure **one** of each:

| Need | Options OpenMontage supports (set the key in `.env`) |
|---|---|
| Video generation (image-to-video + lip-sync) | `FAL_KEY` (Kling / Veo / Seedance via fal), `KLING_API_KEY`, `RUNWAY…`, `GOOGLE_API_KEY` (Veo), or a local ComfyUI + WAN on a 16 GB+ GPU |
| Reference stills / keyframes | `FAL_KEY` (FLUX), `OPENAI_API_KEY`, `GOOGLE_API_KEY` (Imagen) |
| Bengali TTS | `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` (bn-IN neural voices), or `ELEVENLABS_API_KEY` |
| Music | `ELEVENLABS_API_KEY` / `SUNO…`, or drop licensed tracks into `music_library/` |

Then run, in the OpenMontage repo:

```bash
python -c "from tools.tool_registry import registry; import json; registry.discover(); print(json.dumps(registry.provider_menu_summary(), indent=2))"
```

and tell the agent: *"Resume project a-small-gift-a-thousand-smiles from the scene_plan stage."* The `openmontage/` artifacts in this folder are its inputs. Copy them to `projects/a-small-gift-a-thousand-smiles/artifacts/`.

Re-render the end card:

```bash
python3 marketing/video-a-small-gift/brand-reveal/build.py <out_dir> <assets_dir>
```

Then run `npx hyperframes render --quality high --output out.mp4` in each generated workspace. `assets_dir` must hold `gsap.min.js` (npm `gsap`) and `fonts/poppins-{500,600,800}.woff2` (npm `@fontsource/poppins`).

## 14. Promotional caption & hashtags

**Bengali (primary):**
> একটা ছোট্ট উপহার… আর হাজারো হাসি। 🎁❤️
> কিছু উপহারের দাম টাকায় মাপা যায় না, মাপা যায় ভালোবাসায়।
> আপনার প্রিয়জনের মুখে হাসি ফোটাতে আসুন **সোভা মার্ট**-এ। খেলনা, উপহার, স্টেশনারি আর নতুনত্বের সম্ভার, ধূপগুড়িতে।
> 📞 +91 93325 00230 · WhatsApp-এ মেসেজ করুন

**English:**
> A small gift. A thousand smiles. 🎁
> Some gifts aren't measured in rupees; they're measured in love.
> Toys | Gifts | Stationery | Novelty, at SOVA MART, Dhupguri.
> Where every gift brings a smile. 📞 +91 93325 00230

**Hashtags:**
`#SovaMart #WhereEveryGiftBringsASmile #ASmallGiftAThousandSmiles #Dhupguri #Jalpaiguri #NorthBengal #ToyShop #GiftShop #BengaliAd #BanglaReels #MotherLove #মায়েরভালোবাসা #উপহার #খেলনা #GiftIdeas #KidsToys #ShopLocal #EmotionalAd #ReelsIndia #YouTubeShorts`
