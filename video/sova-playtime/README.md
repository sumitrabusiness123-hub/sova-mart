# Sova Mart playtime video (HyperFrames)

The second homepage hero video: a cartoon boy and girl playing with toys, real Sova Mart category photos,
a high-five with falling toys and the Sova Mart end card. Rendered from `index.html` with
[HyperFrames](https://github.com/heygen-com/hyperframes) (Node 22+, FFmpeg).

```bash
cd video/sova-playtime
npx hyperframes check
npx hyperframes render -o renders/sova-playtime.mp4
# compress for the website:
ffmpeg -i renders/sova-playtime.mp4 -an -c:v libx264 -preset slow -crf 27 -pix_fmt yuv420p -movflags +faststart ../../assets/video/sova-playtime.mp4
ffmpeg -ss 6.8 -i renders/sova-playtime.mp4 -frames:v 1 -q:v 4 ../../assets/video/sova-playtime.jpg
```

- The kids are inline SVG drawings in `index.html` (`boy()` and `girl()`); arms, legs, heads and pigtails are animated with GSAP.
- Photos come from `assets/photos/` (the store's own category photos).
- Toy icons use the Noto Color Emoji font installed on the rendering machine.
