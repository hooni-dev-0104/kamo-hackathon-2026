import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { POST } from '../app/api/analyze/route';
import { fillCandidateCoordinates } from '../lib/analyze';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1kAAAAASUVORK5CYII=', 'base64');
const keys = ['AI_PROVIDER', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'OPENAI_API_KEY', 'FALLBACK_BASE_URL', 'FALLBACK_API_KEY', 'FALLBACK_MODEL', 'KAKAO_REST_KEY'] as const;
function setup(t: TestContext) {
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test', GEMINI_MODEL: 'test', KAKAO_REST_KEY: 'test' });
  t.after(() => { for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; } });
}
function request(gps?: { lat: number; lng: number }) {
  const form = new FormData(); form.set('image', new File([png], 'photo.png', { type: 'image/png' }));
  if (gps) form.set('gps', JSON.stringify(gps));
  return new Request('http://localhost/api/analyze', { method: 'POST', body: form });
}
const vision = (candidate: unknown) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ candidates: [candidate] }) }] } }] });
const koreanCandidate = { name: '광화문', region: '대한민국 서울', country_code: 'KR', lat: 37.576, lng: 126.9769, confidence: 0.62, reason: '성문 형태로 추정하며 좌표는 대략적인 위치입니다.' };
const koreanDocument = { id: '1', place_name: '광화문', address_name: '서울 종로구 사직로 161', category_name: '여행 > 관광,명소', x: 126.9768, y: 37.5759 };

test('GPS photos still run vision and named landmarks use verified landmark coordinates instead of photographer GPS', async t => {
  setup(t); const gps = { lat: 37.55, lng: 126.95 }; let visionCalls = 0;
  t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(raw));
    if (url.hostname === 'generativelanguage.googleapis.com') {
      visionCalls++; const parts = JSON.parse(String(init?.body)).contents[0].parts;
      assert.match(parts[0].text, /GPS 참고값/); assert.match(parts[0].text, /촬영자의 위치/); assert.match(parts[0].text, /복사하지/);
      assert.ok(parts.some((part: { inlineData?: unknown }) => part.inlineData)); return vision(koreanCandidate);
    }
    if (url.pathname.includes('coord2regioncode')) return Response.json({ documents: [{ address_name: '서울특별시 중구' }] });
    return Response.json({ documents: [koreanDocument] });
  });
  const response = await POST(request(gps)); const result = await response.json();
  assert.equal(response.status, 200); assert.equal(visionCalls, 1); assert.equal(result.usedExif, true);
  assert.equal(result.candidates[0].name, '광화문'); assert.equal(result.candidates[0].coordinate_source, 'kakao');
  assert.equal(result.candidates[0].lat, koreanDocument.y); assert.equal(result.candidates[0].lng, koreanDocument.x);
  assert.notEqual(result.candidates[0].lat, gps.lat); assert.equal(result.candidates[0].confidence, 0.62);
  assert.doesNotMatch(result.candidates[0].region, /미확인/);
});

test('provider failure keeps the real GPS location rather than a fabricated name or demo', async t => {
  setup(t); const gps = { lat: 37.55, lng: 126.95 }; let visionCalls = 0;
  t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => {
    if (new URL(String(raw)).hostname === 'generativelanguage.googleapis.com') { visionCalls++; return new Response('', { status: 503 }); }
    return Response.json({ documents: [{ address_name: '서울특별시 중구' }] });
  });
  const result = await (await POST(request(gps))).json();
  assert.ok(visionCalls > 0); assert.equal(result.isDemo, undefined); assert.equal(result.usedExif, true);
  assert.equal(result.candidates[0].name, '서울특별시 중구'); assert.equal(result.candidates[0].coordinate_source, 'gps');
  assert.equal(result.candidates[0].lat, gps.lat); assert.equal(result.candidates[0].lng, gps.lng); assert.equal(result.candidates[0].country_code, 'KR');
});

test('zero-confidence vision falls back to GPS while no-GPS unknown results remain honest', async t => {
  setup(t); const unknown = { name: '위치를 알 수 없는 풍경', region: '미확인', confidence: 0, reason: '확실한 단서가 없습니다.' };
  t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => new URL(String(raw)).hostname === 'generativelanguage.googleapis.com'
    ? vision(unknown) : Response.json({ documents: [{ address_name: '서울특별시 중구' }] }));
  const withGps = await (await POST(request({ lat: 37.55, lng: 126.95 }))).json();
  assert.equal(withGps.candidates[0].coordinate_source, 'gps'); assert.equal(withGps.candidates[0].name, '서울특별시 중구');
  const noGps = await (await POST(request())).json();
  assert.equal(noGps.candidates[0].confidence, 0); assert.equal(noGps.candidates[0].name, unknown.name);
  assert.equal(noGps.candidates[0].lat, undefined); assert.equal(noGps.candidates[0].lng, undefined); assert.equal(noGps.isDemo, undefined);
});

test('foreign GPS with a recognized foreign landmark avoids Kakao and ignores model-supplied provenance', async t => {
  setup(t); const candidate = { name: '에펠탑', region: '프랑스 파리', country_code: 'FR', lat: 48.8584, lng: 2.2945, confidence: 0.9, reason: '철제 탑이 보입니다.', coordinate_source: 'kakao' };
  const fetch = t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => {
    assert.equal(new URL(String(raw)).hostname, 'generativelanguage.googleapis.com'); return vision(candidate);
  });
  const result = await (await POST(request({ lat: 51.5, lng: -0.12 }))).json();
  assert.equal(result.candidates[0].name, '에펠탑'); assert.equal(result.candidates[0].country_code, 'FR');
  assert.equal(result.candidates[0].lat, candidate.lat); assert.equal(result.candidates[0].lng, candidate.lng);
  assert.equal(result.candidates[0].coordinate_source, 'ai'); assert.equal(fetch.mock.callCount(), 1);
});

test('Korean photographer GPS does not force a recognized foreign landmark to Korean coordinates or country', async t => {
  setup(t); const candidate = { name: '에펠탑', region: '프랑스 파리', country_code: 'FR', lat: 48.8584, lng: 2.2945, confidence: 0.6, reason: '사진 속 건축물은 에펠탑으로 추정됩니다.' };
  t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => {
    const url = new URL(String(raw));
    if (url.hostname === 'generativelanguage.googleapis.com') return vision(candidate);
    assert.match(url.pathname, /coord2regioncode/); return Response.json({ documents: [{ address_name: '서울특별시 중구' }] });
  });
  const result = await (await POST(request({ lat: 37.55, lng: 126.95 }))).json();
  assert.equal(result.candidates[0].country_code, 'FR'); assert.equal(result.candidates[0].lat, candidate.lat);
  assert.equal(result.candidates[0].coordinate_source, 'ai'); assert.equal(result.candidates[0].confidence, 0.6);
});

test('Kakao enrichment uses a unique compatible named result instead of the first unrelated place', async t => {
  setup(t);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [{ ...koreanDocument, id: 'cafe', place_name: '광화문 옆 카페' }, koreanDocument] }));
  const result = await fillCandidateCoordinates({ ...koreanCandidate, coordinate_source: 'ai' }, new AbortController().signal);
  assert.equal(result.name, '광화문'); assert.equal(result.coordinate_source, 'kakao'); assert.equal(result.lat, koreanDocument.y); assert.equal(result.confidence, 0.62);
});

test('ambiguous or incompatible named lookup keeps AI coordinates and uncertainty without claiming verification', async t => {
  setup(t);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [{ ...koreanDocument, address_name: '부산 중구', x: 129.03, y: 35.10 }] }));
  const original = { ...koreanCandidate, coordinate_source: 'ai' as const };
  assert.deepEqual(await fillCandidateCoordinates(original, new AbortController().signal), original);
});


test('positive generic names or unknown-country vision use an available GPS fallback', async t => {
  setup(t);
  let candidate: Record<string, unknown> = { name: '해변', region: '대한민국 부산', country_code: 'KR', confidence: 0.7, reason: '바다가 보입니다.' };
  t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => {
    const url = new URL(String(raw));
    if (url.hostname === 'generativelanguage.googleapis.com') return vision(candidate);
    return Response.json({ documents: url.pathname.includes('coord2regioncode') ? [{ address_name: '부산광역시 해운대구' }] : [] });
  });
  const gps = { lat: 35.16, lng: 129.16 };
  for (const guess of [candidate, { name: '석조 전망대', region: '해외', confidence: 0.8, reason: '탑이 보이지만 국가는 알 수 없습니다.' }]) {
    candidate = guess;
    const result = await (await POST(request(gps))).json();
    assert.equal(result.candidates[0].name, '부산광역시 해운대구');
    assert.equal(result.candidates[0].coordinate_source, 'gps');
    assert.equal(result.candidates[0].country_code, 'KR');
    assert.equal(result.candidates[0].lat, gps.lat);
  }
});


test('GPS without a real address requests a name instead of displaying a generic camera-location label', async t => {
  setup(t);
  t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => new URL(String(raw)).hostname === 'generativelanguage.googleapis.com'
    ? new Response('', { status: 503 }) : Response.json({ documents: [] }));
  const gps = { lat: 37.55, lng: 126.95 };
  const result = await (await POST(request(gps))).json();
  assert.equal(result.candidates[0].name, '장소 이름 입력 필요'); assert.equal(result.candidates[0].confidence, 0);
  assert.equal(result.candidates[0].coordinate_source, 'gps'); assert.equal(result.candidates[0].country_code, undefined);
  assert.equal(result.candidates[0].lat, gps.lat); assert.equal(result.candidates[0].lng, gps.lng); assert.equal(result.isDemo, undefined);
  assert.doesNotMatch(result.candidates[0].name, /사진 촬영 위치/);
});

test('unrecognized foreign GPS never fabricates an address or Korean country evidence', async t => {
  setup(t);
  t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => {
    assert.equal(new URL(String(raw)).hostname, 'generativelanguage.googleapis.com');
    return new Response('', { status: 503 });
  });
  const gps = { lat: 48.8584, lng: 2.2945 };
  const result = await (await POST(request(gps))).json();
  assert.equal(result.candidates[0].name, '장소 이름 입력 필요'); assert.equal(result.candidates[0].confidence, 0);
  assert.equal(result.candidates[0].region, '해외'); assert.equal(result.candidates[0].country_code, undefined);
  assert.equal(result.candidates[0].lat, gps.lat); assert.equal(result.candidates[0].lng, gps.lng);
});
