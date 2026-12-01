import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultSpec, normalizeSpec, outputDuration, sourceToOutput, outputToSource, splitAt, removeSilences,
  splitAtScenes, limitDuration, remapTimed, smartShort, parseSrt, toSrt, safeFilename, outputSize,
} from '../public/lib/spec.js';

test('default spec keeps the whole video', () => {
  const s = defaultSpec(12.5);
  assert.deepEqual(s.segments, [{ start: 0, end: 12.5 }]);
  assert.equal(outputDuration(s), 12.5);
});

test('normalizeSpec clamps numbers, drops junk and keeps segments inside the source', () => {
  const s = normalizeSpec({
    segments: [{ start: -5, end: 3 }, { start: 8, end: 99 }, { start: 4, end: 4.05 }, 'x'],
    speed: 99, rotate: 45, aspect: '21:9', fit: 'stretch',
    color: { preset: 'neon', brightness: 9, contrast: -1, saturation: 'a' },
    texts: [{ text: '  Hello  ', start: -1, end: 999, color: 'red' }, { text: '' }],
    logo: { mediaId: '../../etc', position: 'tr' },
    export: { resolution: '8k', quality: 'ultra', filename: 'my/../video?.mp4' },
    extra: 'dropped',
  }, 10);
  assert.deepEqual(s.segments, [{ start: 0, end: 3 }, { start: 8, end: 10 }]);
  assert.equal(s.speed, 4);
  assert.equal(s.rotate, 0);
  assert.equal(s.aspect, 'original');
  assert.equal(s.fit, 'blur');
  assert.equal(s.color.preset, 'none');
  assert.equal(s.color.brightness, 0.5);
  assert.equal(s.color.contrast, 0.5);
  assert.equal(s.color.saturation, 1);
  assert.equal(s.texts.length, 1);
  assert.equal(s.texts[0].text, 'Hello');
  assert.equal(s.texts[0].color, '#ffffff');
  assert.equal(s.texts[0].end, outputDuration(s));
  assert.equal(s.logo, null, 'unsafe media ids are rejected');
  assert.equal(s.export.resolution, '1080');
  assert.equal(s.export.filename, 'my .. video');
  assert.equal(s.extra, undefined);
});

test('control characters are stripped from text', () => {
  const s = normalizeSpec({ texts: [{ text: 'A\u0000B\u001bC\nD', start: 0, end: 1 }] }, 5);
  assert.equal(s.texts[0].text, 'ABC\nD');
});

test('time mapping between source and output', () => {
  const s = normalizeSpec({ segments: [{ start: 2, end: 4 }, { start: 10, end: 13 }], speed: 2 }, 20);
  assert.equal(outputDuration(s), 2.5);
  assert.equal(sourceToOutput(s, 3), 0.5);
  assert.equal(sourceToOutput(s, 11), 1.5);
  assert.equal(sourceToOutput(s, 6), null);
  assert.deepEqual(outputToSource(s, 1.5), { index: 1, time: 11 });
  assert.deepEqual(outputToSource(s, 0.25), { index: 0, time: 2.5 });
});

test('splitAt splits only the clip under the playhead and ignores edges', () => {
  assert.deepEqual(splitAt([{ start: 0, end: 10 }], 4), [{ start: 0, end: 4 }, { start: 4, end: 10 }]);
  assert.deepEqual(splitAt([{ start: 0, end: 10 }], 0.05), [{ start: 0, end: 10 }]);
});

test('removeSilences cuts pauses with padding and keeps the order', () => {
  const segs = removeSilences([{ start: 0, end: 20 }], [{ start: 5, end: 8 }, { start: 15, end: null }], { pad: 0.2, duration: 20 });
  assert.deepEqual(segs, [{ start: 0, end: 5.2 }, { start: 7.8, end: 15.2 }]);
});

test('removeSilences never returns an empty edit', () => {
  const segs = removeSilences([{ start: 0, end: 3 }], [{ start: 0, end: 3 }], { pad: 0, duration: 3 });
  assert.deepEqual(segs, [{ start: 0, end: 3 }]);
});

test('splitAtScenes and limitDuration', () => {
  assert.equal(splitAtScenes([{ start: 0, end: 10 }], [2, 5, 9.99]).length, 3);
  assert.deepEqual(limitDuration([{ start: 0, end: 10 }, { start: 20, end: 30 }], 12), [{ start: 0, end: 10 }, { start: 20, end: 22 }]);
  assert.deepEqual(limitDuration([{ start: 0, end: 10 }], 4, 2), [{ start: 0, end: 8 }]);
});

test('remapTimed keeps captions on the same words after a cut', () => {
  const before = normalizeSpec({ segments: [{ start: 0, end: 10 }] }, 10);
  const after = normalizeSpec({ segments: [{ start: 0, end: 2 }, { start: 5, end: 10 }] }, 10);
  const out = remapTimed([{ start: 6, end: 7, text: 'hi' }, { start: 3, end: 4, text: 'cut' }], before, after);
  assert.deepEqual(out, [{ start: 3, end: 4, text: 'hi' }]);
});

test('smartShort makes a vertical short without pauses, within the length', () => {
  const spec = defaultSpec(100);
  const s = smartShort(spec, { silences: [{ start: 10, end: 20 }] }, 100, 30);
  assert.equal(s.aspect, '9:16');
  assert.equal(s.fit, 'blur');
  assert.equal(s.audio.normalize, true);
  assert.ok(outputDuration(s) <= 30 + 1e-6);
  assert.ok(!s.segments.some((g) => g.start < 15 && g.end > 15), 'pause removed');
});

test('SRT parse and export round-trip, including VTT-style dots and tags', () => {
  const srt = '﻿1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i>\r\nworld\r\n\r\n2\r\n00:00:03.25 --> 00:00:04.000\r\nদোকান\r\n';
  const caps = parseSrt(srt);
  assert.deepEqual(caps, [{ start: 1, end: 2.5, text: 'Hello\nworld' }, { start: 3.25, end: 4, text: 'দোকান' }]);
  assert.deepEqual(parseSrt(toSrt(caps)), caps);
});

test('safeFilename removes path and reserved characters', () => {
  assert.equal(safeFilename('..\\a/b:c*?.mov'), '.. a b c');
  assert.equal(safeFilename(42), '');
});

test('outputSize: original never upscales, new aspects fill the resolution', () => {
  const base = normalizeSpec({}, 10);
  assert.deepEqual(pick(outputSize({ ...base, export: { ...base.export, resolution: '2160' } }, 1920, 1080)), { width: 1920, height: 1080 });
  assert.deepEqual(pick(outputSize({ ...base, aspect: '9:16' }, 1920, 1080)), { width: 1080, height: 1920 });
  assert.deepEqual(pick(outputSize({ ...base, rotate: 90 }, 1920, 1080)), { width: 1080, height: 1920 });
  assert.deepEqual(pick(outputSize({ ...base, aspect: '4:5', export: { ...base.export, resolution: '720' } }, 1080, 1920)), { width: 720, height: 900 });
  assert.deepEqual(pick(outputSize(base, 1080, 1920, 'preview')), { width: 480, height: 854 });
});

const pick = ({ width, height }) => ({ width, height });
