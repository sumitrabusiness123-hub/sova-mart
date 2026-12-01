// The AI assistant, with the real Anthropic SDK talking to a stubbed fetch (no network, no key).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { aiEdit, setAiClient, AiError } from '../server/ai.js';
import { defaultSpec } from '../public/lib/spec.js';

const media = {
  name: 'shop.mp4',
  probe: { duration: 20, video: { displayWidth: 1080, displayHeight: 1920, fps: 30, hdr: false }, audio: { codec: 'aac' } },
  analysis: { silences: [{ start: 5, end: 7 }], scenes: [10], loudness: { integrated: -20 } },
};
const uploads = [{ id: 'logo000001', kind: 'image', name: 'logo.png' }];

function stub(respond) {
  const calls = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), headers: init.headers, body });
    const { status = 200, json } = respond(body);
    return new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json', 'request-id': 'req_test' } });
  };
  setAiClient(new Anthropic({ apiKey: 'test-key', fetch, maxRetries: 0 }));
  return calls;
}

const message = (text, stop_reason = 'end_turn') => ({
  id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason, stop_sequence: null,
  content: text === null ? [] : [{ type: 'text', text }],
  usage: { input_tokens: 10, output_tokens: 10 },
});

afterEach(() => setAiClient(null));

test('sends the spec, facts and a JSON schema, and returns a validated spec', async () => {
  const proposed = {
    ...defaultSpec(20),
    segments: [{ start: 0, end: 5 }, { start: 7, end: 20 }],
    aspect: '9:16',
    color: { preset: 'warm', brightness: 0, contrast: 1, saturation: 1, sharpen: false, letterbox: false },
    texts: [{ text: 'Diwali Offer', start: 0, end: 3, position: 'top', size: 'large', color: '#ffcc00', box: true }],
    logo: { mediaId: 'logo000001', position: 'tr', scale: 0.2, opacity: 0.9 },
    music: { mediaId: 'invented999', volume: 0.3, duck: true, offset: 0 },
    speed: 50,
  };
  const calls = stub(() => ({ json: message(JSON.stringify({ summary: 'Made a warm vertical reel.', spec: proposed })) }));
  const out = await aiEdit({ instruction: 'warm reel with a title', spec: defaultSpec(20), media, uploads, model: 'claude-opus-5-5' });

  assert.equal(out.summary, 'Made a warm vertical reel.');
  assert.equal(out.spec.aspect, '9:16');
  assert.equal(out.spec.color.preset, 'warm');
  assert.equal(out.spec.texts[0].text, 'Diwali Offer');
  assert.equal(out.spec.logo.mediaId, 'logo000001', 'listed upload kept');
  assert.equal(out.spec.music, null, 'invented media id dropped');
  assert.equal(out.spec.speed, 4, 'clamped by the validator');

  assert.equal(calls.length, 1);
  const { url, body, headers } = calls[0];
  assert.match(url, /\/v1\/messages/);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.fallbacks, 'default');
  assert.equal(body.output_config.effort, 'medium');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.deepEqual(body.output_config.format.schema.required, ['summary', 'spec']);
  assert.equal(body.thinking, undefined);
  const beta = headers instanceof Headers ? headers.get('anthropic-beta') : headers['anthropic-beta'];
  assert.match(String(beta), /server-side-fallback-2026-07-01/);
  assert.match(body.messages[0].content, /"silences":\[\{"start":5,"end":7\}\]/);
  assert.match(body.messages[0].content, /warm reel with a title/);
});

test('a refusal becomes a friendly error', async () => {
  stub(() => ({ json: message(null, 'refusal') }));
  await assert.rejects(aiEdit({ instruction: 'x', spec: defaultSpec(20), media, uploads, model: 'm' }), (e) => e instanceof AiError && e.status === 422);
});

test('a bad API key is reported as a setup problem', async () => {
  stub(() => ({ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } }));
  await assert.rejects(aiEdit({ instruction: 'x', spec: defaultSpec(20), media, uploads, model: 'm' }), (e) => e instanceof AiError && e.status === 503 && /API key/.test(e.message));
});

test('rate limits and unreadable answers are reported', async () => {
  stub(() => ({ status: 429, json: { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } } }));
  await assert.rejects(aiEdit({ instruction: 'x', spec: defaultSpec(20), media, uploads, model: 'm' }), (e) => e.status === 429);
  stub(() => ({ json: message('not json') }));
  await assert.rejects(aiEdit({ instruction: 'x', spec: defaultSpec(20), media, uploads, model: 'm' }), (e) => e.status === 502);
  stub(() => ({ json: message('{"summary":"', 'max_tokens') }));
  await assert.rejects(aiEdit({ instruction: 'x', spec: defaultSpec(20), media, uploads, model: 'm' }), (e) => e.status === 502 && /cut off/.test(e.message));
});
