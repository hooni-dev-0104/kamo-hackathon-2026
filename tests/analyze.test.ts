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
    const unverifiedDomesticGps = await candidateFromGps({ lat: 37.5, lng: 127 }, new AbortController().signal);
    assert.equal(unverifiedDomesticGps.country_code, undefined);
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

test('foreign GPS preserves exact coordinates without querying Kakao', async () => {
  const previousKey = process.env.KAKAO_REST_KEY;
  const previousFetch = global.fetch;
  let calls = 0;
  process.env.KAKAO_REST_KEY = 'test';
  global.fetch = async () => { calls++; throw new Error('Foreign GPS must not query Kakao'); };
  try {
    for (const gps of [{ lat: 48.8583701, lng: 2.2944813 }, { lat: 40.6892, lng: -74.0445 }, { lat: -33.8568, lng: 151.2153 }, { lat: 35.6586, lng: 139.7454 }]) {
      const candidate = await candidateFromGps(gps, new AbortController().signal);
      assert.equal(candidate.lat, gps.lat);
      assert.equal(candidate.lng, gps.lng);
      assert.equal(candidate.name, '장소 이름 입력 필요');
      assert.equal(candidate.confidence, 0);
      assert.equal(candidate.country_code, undefined);
      assert.equal(candidate.region, '해외');
      assert.equal(candidate.coordinate_source, 'gps');
      assert.match(candidate.reason, /촬영 지점.*명소.*다를 수/);
    }
    assert.equal(calls, 0);
  } finally {
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY = previousKey;
  }
});

test('foreign and unidentified regions without coordinates do not resolve to Korean namesakes', async () => {
  const previousKey = process.env.KAKAO_REST_KEY;
  const previousFetch = global.fetch;
  let calls = 0;
  process.env.KAKAO_REST_KEY = 'test';
  global.fetch = async () => { calls++; throw new Error('Only known Korean regions can query Kakao'); };
  try {
    for (const region of ['프랑스 파리', '일본 교토', '미확인']) {
      const candidate = { name: '공원', region, confidence: 0.5, reason: '도시 풍경으로 추정' };
      assert.deepEqual(await fillCandidateCoordinates(candidate, new AbortController().signal), candidate);
    }
    const conflictingRegion = { name: '공원', region: '대한민국 서울', country_code: 'FR', confidence: 0.5, reason: '국가 정보 불일치' };
    assert.deepEqual(await fillCandidateCoordinates(conflictingRegion, new AbortController().signal), conflictingRegion);
    assert.equal(calls, 0);
  } finally {
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY = previousKey;
  }
});

test('domestic GPS and explicitly Korean candidates retain Kakao lookup', async () => {
  const previousKey = process.env.KAKAO_REST_KEY;
  const previousFetch = global.fetch;
  const urls: string[] = [];
  process.env.KAKAO_REST_KEY = 'test';
  global.fetch = async (input) => {
    urls.push(String(input));
    return Response.json({ documents: [{ id: 'gwanghwamun', place_name: '광화문', category_name: '여행 > 관광명소', address_name: '서울특별시 종로구', x: '126.978', y: '37.5665' }] });
  };
  try {
    const gps = { lat: 37.5665123, lng: 126.9784567 };
    const fromGps = await candidateFromGps(gps, new AbortController().signal);
    assert.equal(fromGps.lat, gps.lat);
    assert.equal(fromGps.lng, gps.lng);
    assert.equal(fromGps.region, '대한민국 서울특별시 종로구');
    assert.equal(fromGps.name, '서울특별시 종로구');
    assert.equal(fromGps.country_code, 'KR');
    const fromName = await fillCandidateCoordinates({ name: '광화문', region: '대한민국 서울', confidence: 0.8, reason: '성문 형태' }, new AbortController().signal);
    assert.equal(fromName.lat, 37.5665);
    assert.equal(fromName.lng, 126.978);
    assert.equal(fromName.coordinate_source, 'kakao');
    assert.equal(fromName.confidence, 0.8);
    assert.equal(urls.length, 2);
    assert.match(urls[0], /coord2regioncode/);
    assert.match(urls[1], /search\/keyword/);
  } finally {
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY = previousKey;
  }
});

test('analysis route uses worldwide vision and preserves an overseas candidate', async () => {
  const { POST } = await import('../app/api/analyze/route');
  const keys = ['AI_PROVIDER', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'KAKAO_REST_KEY'] as const;
  const previous = keys.map((key) => process.env[key]);
  const previousFetch = global.fetch;
  let calls = 0;
  Object.assign(process.env, { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test', GEMINI_MODEL: 'test', KAKAO_REST_KEY: 'test' });
  const candidate = { name: '에펠탑', region: '프랑스 파리', country_code: 'FR', lat: 48.8584, lng: 2.2945, confidence: 0.93, reason: '철제 격자 탑 형태가 보입니다. 좌표는 명소 중심의 대략적 추정입니다.' };
  global.fetch = async (input, init) => {
    calls++;
    assert.match(String(input), /generativelanguage\.googleapis\.com/);
    const body = JSON.parse(String(init?.body));
    const prompt = body.contents[0].parts[0].text as string;
    assert.match(prompt, /전 세계/);
    assert.match(prompt, /특정 국가를 우선하지/);
    assert.match(prompt, /국가명부터/);
    assert.match(prompt, /추정 좌표/);
    assert.match(prompt, /country_code/);
    assert.match(prompt, /국가가 불명확하면 country_code를 생략/);
    assert.doesNotMatch(prompt, /한국 내 장소를 우선/);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ candidates: [candidate] }) }] } }] });
  };
  try {
    const response = await POST(upload());
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.candidates, [{ ...candidate, coordinate_source: 'ai' }]);
    assert.equal(body.usedExif, false);
    assert.equal(body.isDemo, undefined);
    assert.equal(calls, 1);
  } finally {
    global.fetch = previousFetch;
    keys.forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; });
  }
});
