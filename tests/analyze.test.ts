import test from 'node:test';
import assert from 'node:assert/strict';
import { AnalyzeInputError, MAX_IMAGE_BYTES, candidateFromGps, detectImageMime, fillCandidateCoordinates, parseAnalyzeUpload } from '../lib/analyze';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1kAAAAASUVORK5CYII=', 'base64');
function upload(bytes: Uint8Array = png, mime = 'image/png', gps?: unknown) {
  const form = new FormData();
  form.set('image', new File([new Uint8Array(bytes)], 'photo.png', { type: mime }));
  if (gps !== undefined) form.set('gps', JSON.stringify(gps));
  return new Request('http://localhost/api/analyze', { method: 'POST', body: form });
}

test('accepts an image without EXIF for vision processing', async () => {
  const result = await parseAnalyzeUpload(upload());
  assert.equal(result.mimeType, 'image/png');
  assert.equal(result.gps, undefined);
  assert.deepEqual(result.bytes, png);
});

test('preserves valid GPS extracted before browser resize', async () => {
  const result = await parseAnalyzeUpload(upload(png, 'image/png', { lat: 33.45, lng: 126.57 }));
  assert.deepEqual(result.gps, { lat: 33.45, lng: 126.57 });
});

test('accepts exifr latitude/longitude names from the browser', async () => {
  const result = await parseAnalyzeUpload(upload(png, 'image/png', { latitude: 33.45, longitude: 126.57 }));
  assert.deepEqual(result.gps, { lat: 33.45, lng: 126.57 });
});

test('rejects impossible GPS coordinates', async () => {
  await assert.rejects(parseAnalyzeUpload(upload(png, 'image/png', { lat: 100, lng: 126 })), AnalyzeInputError);
});

test('rejects MIME spoofing and unsupported file signatures', async () => {
  await assert.rejects(parseAnalyzeUpload(upload(png, 'image/jpeg')), (error: unknown) => error instanceof AnalyzeInputError && error.status === 415);
  await assert.rejects(parseAnalyzeUpload(upload(Buffer.from('<svg/>'))), AnalyzeInputError);
  assert.equal(detectImageMime(Buffer.from('not a photo')), undefined);
});

test('rejects files above 5MB even without Content-Length', async () => {
  const large = Buffer.alloc(MAX_IMAGE_BYTES + 1);
  png.copy(large);
  await assert.rejects(parseAnalyzeUpload(upload(large)), (error: unknown) => error instanceof AnalyzeInputError && error.status === 413);
});

test('rejects a missing image and non-multipart request', async () => {
  await assert.rejects(parseAnalyzeUpload(new Request('http://localhost', { method: 'POST', body: new FormData() })), AnalyzeInputError);
  await assert.rejects(parseAnalyzeUpload(new Request('http://localhost', { method: 'POST', body: '{}' })), AnalyzeInputError);
});

test('GPS remains available and candidates remain uncertain without Kakao configuration', async () => {
  const old = process.env.KAKAO_REST_KEY;
  delete process.env.KAKAO_REST_KEY;
  try {
    const candidate = await candidateFromGps({ lat: 0, lng: 0 }, new AbortController().signal);
    assert.equal(candidate.lat, 0);
    assert.equal(candidate.lng, 0);
    const unknown = { name: '해안 풍경', region: '미확인', confidence: 0.2, reason: '단서 부족' };
    assert.deepEqual(await fillCandidateCoordinates(unknown, new AbortController().signal), unknown);
  } finally { if (old !== undefined) process.env.KAKAO_REST_KEY = old; }
});

const jpeg = Buffer.from('/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJ4B4L//2Q==', 'base64');
const webp = Buffer.from('UklGRjAAAABXRUJQVlA4ICQAAABQAQCdASoBAAEAAUAmJQBOgCgAAP7i4LkdhDdhy64ubIbwAAA=', 'base64');

test('accepts structurally complete JPEG and WebP images', async () => {
  assert.equal((await parseAnalyzeUpload(upload(jpeg, 'image/jpeg'))).mimeType, 'image/jpeg');
  assert.equal((await parseAnalyzeUpload(upload(webp, 'image/webp'))).mimeType, 'image/webp');
});

test('rejects signature-only images even when GPS is supplied', async () => {
  for (const [bytes, mime] of [[Buffer.from([255, 216, 255]), 'image/jpeg'], [png.subarray(0, 8), 'image/png'], [webp.subarray(0, 12), 'image/webp']] as const) {
    await assert.rejects(parseAnalyzeUpload(upload(bytes, mime, { lat: 33.45, lng: 126.57 })), (error: unknown) => error instanceof AnalyzeInputError && error.status === 415);
  }
});

test('rejects missing image end markers and invalid RIFF size', async () => {
  for (const [bytes, mime] of [[jpeg.subarray(0, -2), 'image/jpeg'], [png.subarray(0, -12), 'image/png'], [webp.subarray(0, -2), 'image/webp']] as const) {
    await assert.rejects(parseAnalyzeUpload(upload(bytes, mime)), AnalyzeInputError);
  }
});

test('rejects zero-width PNG and JPEG images', async () => {
  const badPng = Buffer.from(png); badPng.writeUInt32BE(0, 16);
  const badJpeg = Buffer.from(jpeg); const sof = badJpeg.indexOf(Buffer.from([0xff, 0xc0])); badJpeg.writeUInt16BE(0, sof + 7);
  await assert.rejects(parseAnalyzeUpload(upload(badPng)), AnalyzeInputError);
  await assert.rejects(parseAnalyzeUpload(upload(badJpeg, 'image/jpeg')), AnalyzeInputError);
});

test('cancels a stalled multipart stream at the supplied deadline', async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
  const request = new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=stall' }, body: stream, duplex: 'half' } as RequestInit);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20);
  try {
    await assert.rejects(parseAnalyzeUpload(request, controller.signal), (error: unknown) => error instanceof AnalyzeInputError && error.status === 408);
    assert.equal(cancelled, true);
  } finally { clearTimeout(timer); }
});
