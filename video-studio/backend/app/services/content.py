"""AI content writer: titles, descriptions, captions, scripts, hooks, ad copy, hashtags, SEO keywords, CTAs.

With an Anthropic key, Claude writes the content from the video transcript and brand profile.
Without one, a deterministic template engine writes usable bn/hi/en copy from keywords in the
transcript (clearly labelled `generator: "template"` so the user knows which one ran).
"""
from __future__ import annotations

import re
from collections import Counter

from . import llm

FIELDS = ["youtube_titles", "youtube_description", "facebook_caption", "instagram_caption", "reels_description",
          "promo_script", "opening_hooks", "ad_copy", "hashtags", "seo_keywords", "cta"]

SCHEMA = {
    "type": "object",
    "properties": {
        "youtube_titles": {"type": "array", "items": {"type": "string"}},
        "youtube_description": {"type": "string"},
        "facebook_caption": {"type": "string"},
        "instagram_caption": {"type": "string"},
        "reels_description": {"type": "string"},
        "promo_script": {"type": "string"},
        "opening_hooks": {"type": "array", "items": {"type": "string"}},
        "ad_copy": {"type": "array", "items": {"type": "string"}},
        "hashtags": {"type": "array", "items": {"type": "string"}},
        "seo_keywords": {"type": "array", "items": {"type": "string"}},
        "cta": {"type": "array", "items": {"type": "string"}},
    },
    "required": FIELDS,
    "additionalProperties": False,
}

DEFAULT_BRAND = {"name": "Sova Mart", "location": "Dhupguri, West Bengal", "category": "gifts and toys",
                 "website": "", "phone": "", "tone": "friendly, energetic, local"}

_STOP = set("""a an the and or but if to of in on for with at by from is are was were be been it this that these those
i you he she we they my your our their me him her us them so very just also not no yes do does did have has had will
would can could should there here what when where why how all any some more most such only own same than too s t
um uh like okay ok hai ka ki ke ko se hain aur bhi ek ye wo""".split())
_BN_STOP = set("এবং ও কি কী যে এই ওই আমি আমরা তুমি আপনি তারা সে এটা ওটা আছে ছিল হবে হয় না হ্যাঁ জন্য থেকে দিয়ে করে করা আর একটা তো".split())


def keywords(text: str, n: int = 10) -> list[str]:
    words = re.findall(r"[\wঀ-৿ऀ-ॿ]{3,}", text.lower())
    cnt = Counter(w for w in words if w not in _STOP and w not in _BN_STOP and not w.isdigit())
    return [w for w, _ in cnt.most_common(n)]


def _tag(s: str) -> str:
    return "#" + re.sub(r"[^\wঀ-৿ऀ-ॿ]", "", s.title().replace(" ", ""))


def template_content(topic: str, transcript: str, language: str, brand: dict) -> dict:
    b = {**DEFAULT_BRAND, **(brand or {})}
    kws = keywords(f"{topic} {transcript}", 8) or [b["category"]]
    topic = topic.strip() or (kws[0].title() if kws else b["category"].title())
    place = b["location"].split(",")[0]
    base_tags = [_tag(b["name"]), _tag(place), _tag(b["category"].split()[0]), "#Shopping", "#Gifts", "#Toys"]
    tags = list(dict.fromkeys(base_tags + [_tag(k) for k in kws[:6]]))
    contact = " | ".join(x for x in (b.get("phone"), b.get("website")) if x)
    if language == "bn":
        t = {
            "youtube_titles": [f"{topic} — {b['name']}-এ নতুন কালেকশন!", f"{place}-এর সেরা {topic} 🎁", f"{topic} কিনুন সেরা দামে | {b['name']}"],
            "youtube_description": f"{b['name']}, {b['location']} থেকে নিয়ে এলাম {topic}। এই ভিডিওতে দেখুন আমাদের নতুন কালেকশন।\n\n"
                                   f"📍 ঠিকানা: {b['location']}\n{('📞 ' + contact) if contact else ''}\n\n{' '.join(tags)}",
            "facebook_caption": f"🎉 {b['name']}-এ এসে গেছে {topic}! আজই চলে আসুন {place}-এ আমাদের দোকানে। {' '.join(tags[:5])}",
            "instagram_caption": f"✨ {topic} ✨\nনতুন কালেকশন এখন {b['name']}-এ 🎁\n📍 {b['location']}\n\n{' '.join(tags)}",
            "reels_description": f"{topic} 🔥 {b['name']}-এ দেখুন! {' '.join(tags[:6])}",
            "promo_script": f"নমস্কার! {b['name']}-এ আপনাকে স্বাগতম। আজ আমরা দেখাবো {topic}। দারুণ কোয়ালিটি, সেরা দাম। "
                            f"আজই চলে আসুন {b['location']}-এ, অথবা আমাদের ফলো করুন নতুন আপডেটের জন্য।",
            "opening_hooks": [f"এমন {topic} আগে দেখেছেন? 😮", f"মাত্র এক মিনিটে দেখুন {b['name']}-এর সেরা কালেকশন!", "উপহার খুঁজছেন? এই ভিডিওটা আপনার জন্য!"],
            "ad_copy": [f"{topic} — সেরা দামে, শুধু {b['name']}-এ।", f"{place}-এ উপহার মানেই {b['name']}। আজই আসুন!"],
            "cta": ["এখনই দোকানে আসুন!", "ফলো করুন আর শেয়ার করুন!", "কমেন্টে জানান আপনার পছন্দ!"],
        }
    elif language == "hi":
        t = {
            "youtube_titles": [f"{topic} — {b['name']} में नया कलेक्शन!", f"{place} का सबसे अच्छा {topic} 🎁", f"{topic} सबसे सही दाम में | {b['name']}"],
            "youtube_description": f"{b['name']}, {b['location']} से पेश है {topic}। इस वीडियो में देखिए हमारा नया कलेक्शन।\n\n"
                                   f"📍 पता: {b['location']}\n{('📞 ' + contact) if contact else ''}\n\n{' '.join(tags)}",
            "facebook_caption": f"🎉 {b['name']} में आ गया है {topic}! आज ही {place} में हमारी दुकान पर आइए। {' '.join(tags[:5])}",
            "instagram_caption": f"✨ {topic} ✨\nनया कलेक्शन अब {b['name']} में 🎁\n📍 {b['location']}\n\n{' '.join(tags)}",
            "reels_description": f"{topic} 🔥 {b['name']} पर देखिए! {' '.join(tags[:6])}",
            "promo_script": f"नमस्ते! {b['name']} में आपका स्वागत है। आज हम दिखाएंगे {topic}। बढ़िया क्वालिटी, सबसे अच्छा दाम। "
                            f"आज ही आइए {b['location']}, या नए अपडेट के लिए हमें फॉलो कीजिए।",
            "opening_hooks": [f"ऐसा {topic} पहले देखा है? 😮", f"सिर्फ एक मिनट में देखिए {b['name']} का बेस्ट कलेक्शन!", "गिफ्ट ढूंढ रहे हैं? ये वीडियो आपके लिए है!"],
            "ad_copy": [f"{topic} — सबसे अच्छे दाम में, सिर्फ {b['name']} पर।", f"{place} में गिफ्ट मतलब {b['name']}। आज ही आइए!"],
            "cta": ["अभी दुकान पर आइए!", "फॉलो और शेयर कीजिए!", "कमेंट में बताइए आपकी पसंद!"],
        }
    else:
        t = {
            "youtube_titles": [f"{topic} — New Collection at {b['name']}!", f"Best {topic} in {place} 🎁", f"{topic} at the Best Price | {b['name']}"],
            "youtube_description": f"{b['name']} from {b['location']} presents {topic}. Watch this video to see our latest collection.\n\n"
                                   f"📍 Visit us: {b['location']}\n{('📞 ' + contact) if contact else ''}\n\n{' '.join(tags)}",
            "facebook_caption": f"🎉 {topic} has arrived at {b['name']}! Visit our store in {place} today. {' '.join(tags[:5])}",
            "instagram_caption": f"✨ {topic} ✨\nNew arrivals at {b['name']} 🎁\n📍 {b['location']}\n\n{' '.join(tags)}",
            "reels_description": f"{topic} 🔥 only at {b['name']}! {' '.join(tags[:6])}",
            "promo_script": f"Hello and welcome to {b['name']}! Today we're showing you {topic}. Great quality at the best price. "
                            f"Visit us in {b['location']} or follow us for new arrivals.",
            "opening_hooks": [f"Have you seen {topic} like this before? 😮", f"{b['name']}'s best picks in 60 seconds!", "Looking for the perfect gift? Watch this!"],
            "ad_copy": [f"{topic} at the best price — only at {b['name']}.", f"Gifts in {place}? Think {b['name']}. Visit today!"],
            "cta": ["Visit our store today!", "Follow and share with friends!", "Tell us your favourite in the comments!"],
        }
    t["hashtags"] = tags
    t["seo_keywords"] = list(dict.fromkeys([topic.lower(), f"{b['category']} {place.lower()}", b["name"].lower(), *kws]))[:12]
    return t


def generate(topic: str, transcript: str, language: str, brand: dict | None = None, platform_focus: str = "") -> tuple[dict, str]:
    """Returns (content, generator) where generator is 'claude' or 'template'."""
    b = {**DEFAULT_BRAND, **(brand or {})}
    if llm.available():
        system = ("You are a senior social-media copywriter for small local retail businesses in India. "
                  "Write platform-native, honest marketing copy. Never invent prices, discounts or claims that are not in the inputs. "
                  "Write entirely in the requested language using its native script (Bengali script for Bengali, Devanagari for Hindi); "
                  "hashtags may mix English and the native language. YouTube titles must be under 100 characters; "
                  "hashtags start with '#'; give 3-5 items for each list (10-20 for hashtags and SEO keywords).")
        prompt = (f"Language: {llm.LANG_NAMES.get(language, language)}\n"
                  f"Business: {b['name']} — {b['category']} store in {b['location']}. Tone: {b['tone']}. "
                  f"Website: {b.get('website') or 'n/a'}. Phone: {b.get('phone') or 'n/a'}.\n"
                  f"Video topic: {topic or '(infer from transcript)'}\n"
                  + (f"Platform focus: {platform_focus}\n" if platform_focus else "")
                  + f"Video transcript (may be partial or imperfect):\n{transcript[:12000] or '(no speech)'}")
        try:
            return llm.generate_json(system, prompt, SCHEMA), "claude"
        except llm.LLMUnavailable:
            pass
    return template_content(topic, transcript, language, b), "template"
