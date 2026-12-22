# Rupak Mazumdar, developer site (built with the /awwwards method)

## Brief
- Subject: Rupak Mazumdar, developer and designer in Dhupguri, West Bengal.
- Audience: local shop owners and small brands in North Bengal looking for someone to build their store.
- Job: show one complete, real project end to end and make it easy to start a WhatsApp chat.
- Assets: the live Sova Mart store, its control centre, two HyperFrames films, a family photo.
- Assumptions (placeholder in `src/data/site.ts`): WhatsApp number, languages, bio wording, no socials yet.

## Concepts considered
1. **রূপক (rupak) = metaphor, "the form an idea takes".** Anchor: his name. Signature: the name keeps re-forming between রূপক, Rupak and "form." as an outline that fills in. Originality 5, fit 5, feasibility 4, portability 1. **Chosen.**
2. Shop counter to screen (the Dhupguri shopfront as a set of shutters that roll up into pages). Fit 4, portability 3.
3. Tea garden rows (Dhupguri sits among tea estates; content laid out as planted rows). Fit 2, it is about place, not the work.

Chosen: 1, because it is literally his name and literally his work (giving businesses a form online).

## Concept card
```
Idea:        Rupak means "metaphor", the form an idea takes; he gives real businesses their form online.
Metaphor:    an outline drawing becoming a solid object
Signature:   the hero word cycles রূপক → Rupak → form., each time drawn as an outline then filled
Emotion:     calm confidence, local warmth, precision
Motion verb: "take shape": outline first, then fill; things settle, they never bounce
Screenshot:  the giant half-filled word with the gold fill line crossing it
```

## System
- Palette: ground `#0d1410` (tea-leaf black), ink `#ecefe6`, muted `#a3aea1` (AA on ground, 8.4:1), line `rgba(236,239,230,.14)`, accent `#f2b33d` (the Sova Mart owl gold, used for fills, focus and the curtain), curtain `#f2b33d`.
- Type: Bricolage Grotesque Variable for everything Latin (display weight 700, tracking -0.04em at the largest size); Hind Siliguri 600 for the Bengali form. Body 17 px, leading 1.55.
- Grid: 12 columns, 24 px gutter (16 px on phones), content aligns to column 2 on desktop.
- Shape: radius 0 for imagery, 999 px only for the one pill button.
- Motion: one ease `cubic-bezier(.22,1,.36,1)` (expo out); reveals 0.9 s, hovers 0.45 s, stagger 40 ms. Reduced motion: no smooth scroll, no cycling, everything visible.
- Interaction: primary links draw an underline and their arrow travels; work rows reveal a cover image that follows the pointer (desktop only); the CTA floods gold from the left.
- Genericness check: a generic model would put a centered hero over a gradient and three service cards. Replaced with the name as the signature and a single real project told in depth.
