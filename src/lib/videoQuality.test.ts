import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCodedSize, videoMbps, videoQualityWarning } from './videoQuality.ts';

const MB = 1_000_000;

test('vídeo 1080×1920 a 16 Mbps passa sem aviso', () => {
  assert.equal(videoQualityWarning({ width: 1080, height: 1920, duration: 40, size: (16 * MB * 40) / 8 }), null);
});

test('1080×1080 esticado para 9:16 (608×1080 no navegador) avisa resolução', () => {
  const msg = videoQualityWarning({ width: 608, height: 1080, duration: 22, size: (12 * MB * 22) / 8 });
  assert.match(msg ?? '', /resolução baixa \(608 × 1080\)/);
  assert.doesNotMatch(msg ?? '', /pesado/);
});

test('46 Mbps avisa arquivo pesado', () => {
  const msg = videoQualityWarning({ width: 1080, height: 1920, duration: 30, size: (46 * MB * 30) / 8 });
  assert.match(msg ?? '', /pesado \(46 Mbps\)/);
});

test('os dois problemas juntos', () => {
  const msg = videoQualityWarning({ width: 720, height: 1280, duration: 10, size: (40 * MB * 10) / 8 });
  assert.match(msg ?? '', /resolução baixa.* E arquivo pesado/);
});

test('sem duração ou sem medidas não acusa nada', () => {
  assert.equal(videoMbps({ size: 100, duration: 0 }), 0);
  assert.equal(videoQualityWarning({ width: 0, height: 0, duration: NaN, size: 100 }), null);
});

test('2,5 Mbps avisa compressão forte', () => {
  const msg = videoQualityWarning({ width: 1080, height: 1920, duration: 20, size: (2.5 * MB * 20) / 8 });
  assert.match(msg ?? '', /compressão forte \(2,5 Mbps\)/);
});

test('1080×1080 gravado que aparece como 1080×1920 avisa vídeo esticado', () => {
  const msg = videoQualityWarning({ width: 1080, height: 1920, codedWidth: 1080, codedHeight: 1080, duration: 22, size: (12 * MB * 22) / 8 });
  assert.match(msg ?? '', /esticado: o arquivo tem 1080 × 1080 pixels e aparece como 1080 × 1920/);
});

test('gravado igual ao exibido não acusa esticado', () => {
  assert.equal(videoQualityWarning({ width: 1080, height: 1920, codedWidth: 1080, codedHeight: 1920, duration: 10, size: (16 * MB * 10) / 8 }), null);
});

// MP4 mínimo: ftyp + mdat + moov(… avc1 com largura/altura)
const box = (type: string, body: Uint8Array) => {
  const out = new Uint8Array(8 + body.length);
  new DataView(out.buffer).setUint32(0, out.length);
  out.set([...type].map((c) => c.charCodeAt(0)), 4);
  out.set(body, 8);
  return out;
};
const avc1 = (w: number, h: number) => {
  const body = new Uint8Array(78);
  new DataView(body.buffer).setUint16(24, w);
  new DataView(body.buffer).setUint16(26, h);
  return box('avc1', body);
};
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

test('readCodedSize acha o moov depois do mdat e lê a largura/altura do avc1', async () => {
  const file = concat(box('ftyp', new Uint8Array(12)), box('mdat', new Uint8Array(5000)), box('moov', box('trak', avc1(1080, 1080))));
  const size = await readCodedSize(async (s, e) => file.slice(s, e), file.length);
  assert.deepEqual(size, { width: 1080, height: 1080 });
});

test('readCodedSize devolve null sem moov', async () => {
  const file = concat(box('ftyp', new Uint8Array(12)), box('mdat', new Uint8Array(100)));
  assert.equal(await readCodedSize(async (s, e) => file.slice(s, e), file.length), null);
});
