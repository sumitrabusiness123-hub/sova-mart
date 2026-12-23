# User Manual / ব্যবহার নির্দেশিকা

## দ্রুত শুরু (বাংলা)

1. **আপলোড:** বাঁ দিকের মেনু থেকে *Video Upload*-এ যান। ভিডিও টেনে এনে ছেড়ে দিন। ইন্টারনেট কেটে গেলে **Resume** চাপুন; যে অংশ আগে পাঠানো হয়েছে সেটা আর পাঠাতে হবে না।
2. **AI অটো এডিট:** *AI Auto Editor*-এ ভিডিও বেছে নিন। ভাষা দিন "Bengali", আর টপিক লিখুন (যেমন "বাচ্চাদের স্পিকার খেলনা")। তারপর **Run AI Auto Edit** চাপুন। AI যা যা করবে:
   - চুপ থাকার অংশ, "আঁ/এ্যা" আর একই কথা দু'বার বলার অংশ কেটে দেবে।
   - ট্রানজিশন, মিউজিক, সাবটাইটেল, শুরুর টাইটেল আর শেষের কার্ড যোগ করবে।
   - শেষ হলে **Download** চাপুন।
3. **নিজে এডিট (MANUAL):** **Create editing plan** চাপুন, তারপর **Open in timeline**। প্রতিটা ক্লিপ দেখে বদলান, তারপর **Export**।
4. **রিল/শর্টস:** *Social Media Resizer*-এ প্রজেক্ট বেছে নিন। YouTube Shorts, Instagram Reels, TikTok, WhatsApp Status টিক দিন। একবারেই সব ফরম্যাট তৈরি হয়ে যাবে।
5. **ক্যাপশন ও হ্যাশট্যাগ:** *AI Content Writer*-এ বাংলা, হিন্দি বা ইংরেজি বেছে নিন। টাইটেল, ক্যাপশন আর হ্যাশট্যাগ তৈরি হবে। সব লেখা নিজে বদলাতে পারবেন।
6. **পোস্ট করা:** *Publishing Manager*-এ আগে অ্যাকাউন্ট কানেক্ট করুন, তারপর **New post**। আপনি নিশ্চিত (Confirm) না করা পর্যন্ত কিছুই পোস্ট হবে না।

আপনার আসল (original) ভিডিও কখনও বদলায় না বা মুছে যায় না। প্রতিটা এডিট একটা নতুন ফাইল হিসেবে সেভ হয়।

---

## Sections

### 1. Home Dashboard
Totals, recent projects, live job activity, encoder (CPU or GPU), free disk space, and whether the AI writer and publishing are configured.

### 2. Video Upload
Upload several files at once. Choose a project and a purpose (footage, music, background, logo). Files are sent in 8 MB chunks, 3 at a time; failed chunks retry automatically. **Pause / Resume** works even after closing the browser: re-select the same file and only the missing chunks are sent. After upload, a preview proxy, thumbnail and waveform are made in the background.

### 3. AI Auto Editor
| Option | Effect |
|---|---|
| Spoken language | Bengali gives the best results with the large speech model (downloaded once, about 1.6 GB) |
| Target length | Low-scoring segments are dropped until the edit fits; the opening and ending are protected |
| Remove silence / fillers / retakes | Each cut is listed in the plan with its reason |
| Alternate zoom on jump cuts | Hides jump cuts in talking-head video |
| Colour grade, music, subtitles, opening, ending | Packaging of the final video |

**AUTO EDIT** renders the result immediately. **MANUAL EDIT** builds the same plan on a timeline, so you can review or change every decision before exporting.

### 4. Professional Editor
Single-video tools. Each creates a new file in **Results**:
- **Trim & Cut:** set the start and end (or use the playhead); add ranges to remove.
- **Scenes:** detect scenes, tick the unwanted ones, remove them.
- **Speed:** 0.25×–4×; tick *Smooth slow motion* for interpolated frames (slow to render).
- **Crop & Rotate, Colour, Zoom & FX, Stabilise, Watermark (logo + title), Split, Merge, Compress.**

### 5. Video Timeline
Projects with many clips:
- Click media in the bin to add it; drag clips to reorder.
- Use **Split at playhead** to cut a clip in two.
- In the right panel, change in/out, speed, volume, transition to the next clip, fades, colour, zoom, rotation, green screen and text for the selected clip.
- The **Project** panel sets the canvas (16:9, 9:16, 1:1, 4:5), fps, fit mode, music (with ducking), logo and subtitles.
- **Undo/Redo**, **Save**, **Export** (format, resolution, fps, quality, GPU).

### 6. AI Audio Studio
- **Enhance:** noise removal, voice EQ, echo reduction and loudness balancing, with a before/after LUFS table.
- **Voice-over:** type a script in Bengali, Hindi or English, pick a voice, optionally mix it into a video (the original audio is lowered or replaced).
- **Dubbing:** turn a transcript into a voice track in another language, timed to the original lines.
- **Music bed:** generate royalty-free ambient music, or upload your licensed tracks.

### 7. Subtitle Studio
- Generate subtitles with Whisper, or import SRT/VTT.
- Edit lines while the video plays (the current line is highlighted).
- Fix timing with *shift* (whole file earlier or later) and *stretch* (drift).
- With a Claude key: AI proofreading and translation.
- Export SRT, VTT or text.
- Attach subtitles to a project in the Timeline; they are re-timed onto your cuts automatically.

### 8. Background Studio
- **AI** mode removes the background around people (no green screen needed). Replace it with a blur, a colour, an image or video, or a transparent background (ProRes 4444 for other editors).
- **Green/blue screen** mode uses a chroma key.

### 9. AI Content Writer
Generates YouTube titles and description, Facebook, Instagram and Reels captions, promotional script, hooks, ad copy, CTAs, hashtags and SEO keywords. Edit any field and click **Save edits**. Drafts can fill a post in the Publishing Manager.

### 10. Thumbnail Maker
The AI scores frames for sharpness, exposure, colour and faces, then adds your title and subtitle with correct Bengali/Hindi lettering. Five sizes are available.

### 11. Social Media Resizer
Pick platforms; each gets the right aspect ratio and resolution. *Smart crop* follows the speaker's face. Subtitles move up for vertical video. Videos that are too long for a platform are rejected before rendering.

### 12. Publishing Manager
1. Connect accounts. Each opens the platform's own login window (OAuth).
2. **New post** saves a *draft*.
3. **Publish** or **Schedule** both ask for confirmation.
4. The status column shows draft → queued → uploading → published / failed.
5. Failed posts show the platform's error and can be retried; the history keeps every attempt.

### 13. GitHub Repository Manager
The open-source components, their licences, commercial-use notes, what they do here, and the installed version.

### 14. Rendering Queue
Running jobs with progress and time remaining (cancel), job history (retry failed jobs), and export history with downloads.

### 15. Project Library
Projects (open or delete; media files are kept) and all media files (search, filter, preview, download, delete renders). Originals can only be hidden.

### 16. Settings
Brand profile (used in copy and end cards), password, system information, user management with roles (admin), and database backups and temp cleanup (admin).

## Roles
| Role | Can |
|---|---|
| Viewer | Look at projects, files, jobs |
| Editor | Everything except user management and backups |
| Admin | Everything |
