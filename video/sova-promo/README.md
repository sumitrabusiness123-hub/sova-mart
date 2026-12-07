# Sova Mart promo video (HyperFrames)

The homepage hero video is rendered from `index.html` with [HyperFrames](https://github.com/heygen-com/hyperframes) (Node 22+, FFmpeg).

```bash
cd video/sova-promo
npx hyperframes check
npx hyperframes render -o renders/sova-promo.mp4
# compress for the website:
ffmpeg -i renders/sova-promo.mp4 -an -c:v libx264 -preset slow -crf 27 -pix_fmt yuv420p -movflags +faststart ../../assets/video/sova-promo.mp4
```

Edit text, timing or images in `index.html`; character tiles come from `assets/characters/`.
