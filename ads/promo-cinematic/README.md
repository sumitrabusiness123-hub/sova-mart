# Cinematic karaoke speaker promo (HyperFrames)

A ~30 s vertical (1080x1920) Facebook Reels/Stories promo cut from the same raw clip
as `ads/hyperframes-karaoke/` (`Img 2453.mp4`), in a cinematic style: letterbox open,
slow push/pull/drift camera moves, warm grade, grain, vignette, light-leak dissolves,
feature titles, Bengali captions and a WhatsApp end card.

- Edit `promo.json` (shot in/out times in source seconds, captions, feature titles, offer, end card),
  then `python3 build.py` regenerates `index.html`.
- The footage (`source.mp4`) is not in git. Recreate it from the original phone clip
  (anamorphic, so rescale to true 1080x1920):
  `ffmpeg -i "Img 2453.mp4" -vf "scale=1080:1920,setsar=1" -c:v libx264 -crf 17 -c:a aac source.mp4`
- Check: `npx hyperframes@0.10.58 check`. Render: `npx hyperframes@0.10.58 render --sdr -o promo.mp4`
  (`--sdr` because the iPhone footage is tagged HDR).
- Optional music: set `"music": "music.mp3"` in `promo.json`. A price card can be switched on under `"offer"`.
- Rendered videos (`*.mp4`) stay out of git (`ads/.gitignore`) so they are not deployed with the website.
