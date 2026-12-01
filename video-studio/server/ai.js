// AI edit assistant: turns a plain-language request ("make a 30 second reel with a warm look
// and a title saying Diwali Offer") into a new edit spec, using Claude with structured outputs.
// Needs ANTHROPIC_API_KEY (or another credential the Anthropic SDK can find). Without one the
// rest of the studio works and the assistant reports that it is not configured.
import Anthropic from '@anthropic-ai/sdk';
import { ASPECTS, FITS, PRESETS, RESOLUTIONS, QUALITIES, FPS, TEXT_POSITIONS, TEXT_SIZES, LOGO_POSITIONS, normalizeSpec, outputDuration } from '../public/lib/spec.js';

const num = { type: 'number' };
const boolT = { type: 'boolean' };
const strT = { type: 'string' };
const en = (values) => ({ type: 'string', enum: values });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }] });

const SPEC_SCHEMA = obj({
  segments: { type: 'array', items: obj({ start: num, end: num }) },
  speed: num,
  rotate: { type: 'integer', enum: [0, 90, 180, 270] },
  flipH: boolT,
  flipV: boolT,
  aspect: en(ASPECTS),
  fit: en(FITS),
  focusX: num,
  focusY: num,
  color: obj({ preset: en(PRESETS), brightness: num, contrast: num, saturation: num, sharpen: boolT, letterbox: boolT }),
  fadeIn: num,
  fadeOut: num,
  texts: { type: 'array', items: obj({ text: strT, start: num, end: num, position: en(TEXT_POSITIONS), size: en(TEXT_SIZES), color: strT, box: boolT }) },
  captions: { type: 'array', items: obj({ start: num, end: num, text: strT }) },
  captionStyle: obj({ size: en(TEXT_SIZES), position: en(['top', 'bottom']), color: strT, box: boolT }),
  logo: nullable(obj({ mediaId: strT, position: en(LOGO_POSITIONS), scale: num, opacity: num })),
  audio: obj({ volume: num, mute: boolT, normalize: boolT, denoise: boolT }),
  music: nullable(obj({ mediaId: strT, volume: num, duck: boolT, offset: num })),
  export: obj({ resolution: en(RESOLUTIONS), quality: en(QUALITIES), fps: en(FPS), filename: strT }),
});

const RESPONSE_SCHEMA = obj({
  summary: strT,
  spec: SPEC_SCHEMA,
});

const SYSTEM = `You are the editing assistant inside Sova Video Studio, a video editor used by Sova Mart, a gift and toy shop in Dhupguri, West Bengal.
You receive the current edit specification ("spec") of one video plus facts measured from the footage, and a request from the shop owner. Return the complete new spec that carries out the request, and a short summary (one or two plain sentences) of what you changed.

How the spec works:
- segments: the parts of the SOURCE video to keep, in play order, in source seconds. Remove a part by leaving it out; reorder by changing the order. Stay within 0 and the source duration.
- speed multiplies playback speed (0.25 to 4). Output duration = total kept seconds / speed.
- texts and captions use OUTPUT seconds (after cuts and speed). Keep them inside the output duration.
- aspect: original, 16:9 (YouTube), 9:16 (Reels, Shorts, TikTok, WhatsApp status), 1:1, 4:5 (Instagram feed). fit decides how the picture fills a new aspect: crop, pad (black bars) or blur (blurred background).
- color.preset: none, cinematic, warm, cool, bw, vintage, vivid. brightness -0.5..0.5, contrast 0.5..2, saturation 0..3. letterbox adds 2.39:1 cinematic bars.
- Colours are #rrggbb strings.
- logo and music refer to uploaded files by mediaId. Only use mediaIds listed under "available uploads"; otherwise keep the current value.
- audio.normalize evens out loudness for social media; audio.denoise reduces background hiss.

Rules:
- Change only what the request asks for (or clearly implies); copy every other field from the current spec unchanged.
- Use the measured silences and scene changes when the request is about removing pauses, dead air, keeping the best parts or cutting to a length.
- Never invent spoken dialogue for captions: you cannot hear the audio. Add captions only when the request gives the words.
- Write on-screen text in the language the request uses for it.
- If the request is impossible with these controls (for example generating new footage), keep the spec unchanged and say so in the summary.`;

let client = null;
const getClient = () => (client ??= new Anthropic());
// Tests pass a client whose fetch is stubbed; production always uses the default client.
export const setAiClient = (c) => { client = c; };

export function aiConfigured(env = process.env) {
  return Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE);
}

export class AiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function aiEdit({ instruction, spec, media, uploads, model }) {
  const facts = {
    source: {
      name: media.name,
      duration: media.probe.duration,
      width: media.probe.video?.displayWidth,
      height: media.probe.video?.displayHeight,
      fps: media.probe.video?.fps,
      hasAudio: Boolean(media.probe.audio),
      hdr: Boolean(media.probe.video?.hdr),
    },
    measured: {
      silences: (media.analysis?.silences || []).slice(0, 300),
      sceneChanges: (media.analysis?.scenes || []).slice(0, 300),
      loudness: media.analysis?.loudness || null,
    },
    currentOutputDuration: outputDuration(spec),
    availableUploads: uploads.map((u) => ({ mediaId: u.id, kind: u.kind, name: u.name })),
  };

  let response;
  try {
    response = await getClient().beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: RESPONSE_SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: `Facts about the footage:\n${JSON.stringify(facts)}\n\nCurrent spec:\n${JSON.stringify(spec)}\n\nRequest:\n${instruction}`,
      }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new AiError(503, 'The AI assistant is not set up: the Anthropic API key was rejected. Check ANTHROPIC_API_KEY.');
    if (err instanceof Anthropic.PermissionDeniedError) throw new AiError(503, 'This Anthropic API key is not allowed to use the selected model.');
    if (err instanceof Anthropic.RateLimitError) throw new AiError(429, 'The AI assistant is busy (rate limited). Try again in a minute.');
    if (err instanceof Anthropic.BadRequestError) throw new AiError(502, `The AI request was rejected: ${err.message}`);
    if (err instanceof Anthropic.APIConnectionError) throw new AiError(502, 'Could not reach the Anthropic API. Check the internet connection.');
    if (err instanceof Anthropic.APIError) throw new AiError(502, `AI service error (${err.status ?? 'unknown'}). Try again.`);
    if (/credentials|api key|apiKey|authToken/i.test(err?.message || '')) throw new AiError(503, 'The AI assistant is not set up. Set ANTHROPIC_API_KEY and restart the studio.');
    throw err;
  }

  if (response.stop_reason === 'refusal') throw new AiError(422, 'The AI assistant declined this request. Try rewording it.');
  if (response.stop_reason === 'max_tokens') throw new AiError(502, 'The AI answer was cut off. Try a simpler request.');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new AiError(502, 'The AI assistant returned an unreadable answer. Try again.'); }
  const allowed = new Set(uploads.map((u) => u.id));
  const proposed = parsed.spec || {};
  if (proposed.logo && !allowed.has(proposed.logo.mediaId)) proposed.logo = spec.logo;
  if (proposed.music && !allowed.has(proposed.music.mediaId)) proposed.music = spec.music;
  return { summary: String(parsed.summary || '').slice(0, 1000), spec: normalizeSpec(proposed, media.probe.duration) };
}
