#!/bin/sh
# Render the 4 GSR Fireworks hero videos into the website's assets/video folder.
# Needs Node.js and FFmpeg.  Usage:  sh render-all.sh
set -e
OUT=../public_html/assets/video
mkdir -p "$OUT" renders
for v in 1 2 3 4; do
  npx --yes hyperframes@0.10.0 render --variables "{\"variant\":$v}" -q looks --crf 26 --keyframe-interval 2 -o "renders/hero-$v.mp4"
  # web-ready: index at the start of the file so playback begins while downloading; no audio track
  ffmpeg -v error -y -i "renders/hero-$v.mp4" -c copy -an -movflags +faststart "$OUT/hero-$v.mp4"
  # still image for slow connections, data-saver and reduced-motion visitors
  ffmpeg -v error -y -ss 2.6 -i "$OUT/hero-$v.mp4" -frames:v 1 -q:v 4 "$OUT/hero-$v.jpg"
  ls -la "$OUT/hero-$v.mp4" "$OUT/hero-$v.jpg"
done
