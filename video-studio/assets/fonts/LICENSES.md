# Bundled font

`SovaStudioSans-Bold.ttf` is used by FFmpeg `drawtext` for titles and captions, so rendered text
looks the same on every computer. It is the three fonts below merged into one file (with
fontTools 4.69.1) so a single title can mix English, Bengali (বাংলা) and Hindi (हिन्दी):

| Source font | Covers |
|---|---|
| Noto Sans Bold | Latin, Greek, Cyrillic, ₹ |
| Noto Sans Bengali Bold | Bengali |
| Noto Sans Devanagari Bold | Devanagari (Hindi) |

Copyright The Noto Project Authors (https://github.com/notofonts). Licensed under the
SIL Open Font License, Version 1.1 – see `OFL.txt`. The merged font is renamed
"Sova Studio Sans" as the licence requires for modified versions (Reserved Font Names).
