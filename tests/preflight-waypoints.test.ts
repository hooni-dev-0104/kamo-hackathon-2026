import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { runPreflight } from '../lib/preflight';
import { PreflightPlaceCheckSchema, PreflightResponseSchema } from '../lib/preflight-types';
import { collectDomesticPlaces, PlaceVerificationError } from '../lib/kakao';
import { CourseInputSchema, type CourseInput } from '../lib/course';
import { POST } from '../app/api/preflight/route';

const destinations = Array.from({ length: 7 }, (_, index) => ({
  name: `방문 장소 ${index + 1}`, region: '대한민국 서울', country_code: 'KR', lat: 37.57 + index / 1000, lng: 126.98 + index / 1000, confidence: 1, reason: '사용자 선택',
}));
const input: CourseInput = { places: destinations.slice(0, 4), waypoints: destinations.slice(4), origin: '서울역', departureTime: '09:00', dayCount: 1, pace: 'balanced' };
function providers(t: TestContext, missingIndex = -1) {
  const previousKey = process.env.KAKAO_REST_KEY; process.env.KAKAO_REST_KEY = 'test';
  t.after(() => { if (previousKey === undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY = previousKey; });
  let carCalls = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => {
    const url = new URL(String(raw));
    if (url.hostname === 'apis-navi.kakaomobility.com') {
      carCalls++;
      return Response.json({ routes: [{ result_code: 0, summary: { duration: 600, distance: 1000 } }] });
    }
    assert.equal(url.hostname, 'dapi.kakao.com');
    const query = url.searchParams.get('query');
    if (query === '서울역') return Response.json({ documents: [{ id: 'origin', place_name: '서울역', address_name: '서울 용산구', category_name: '교통 > 기차역', x: 126.972, y: 37.555 }] });
    const index = destinations.findIndex(place => query?.endsWith(place.name));
    if (index >= 0) {
      const place = destinations[index];
      return Response.json({ documents: index === missingIndex ? [] : [{ id: `place-${index}`, place_name: place.name, address_name: `서울 종로구 방문로 ${index + 1}`, category_name: '여행 > 관광,명소', x: place.lng, y: place.lat }] });
    }
    return Response.json({ documents: [{ id: url.searchParams.get('category_group_code') ?? 'souvenir', place_name: '주변 추천', address_name: '서울 종로구', category_name: '여행 > 관광,명소', x: 126.98, y: 37.57, distance: 100 }] });
  });
  return { fetch, carCalls: () => carCalls };
}

test('four photos and three text waypoints retain separate local checks and seven ordered car legs', async t => {
  const mock = providers(t);
  const result = await runPreflight(input);
  PreflightResponseSchema.parse(result);
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.places.map(check => check.index), [0, 1, 2, 3]);
  assert.deepEqual(result.waypoints?.map(check => check.index), [0, 1, 2]);
  assert.ok(result.waypoints?.every(check => check.status === 'verified' && check.resolved));
  assert.deepEqual(result.legs.map(leg => leg.to), destinations.map(place => place.name));
  assert.equal(result.totals.carMinutes, 70); assert.equal(result.totals.visitMinutes, 315);
  assert.equal(mock.carCalls(), 7);
  assert.match(result.notes.join(' '), /최적 동선이 아니/);
  assert.match(result.notes.join(' '), /경유지를 사진 장소 사이/);
});

test('canonical photo-waypoint duplicates require removal before driving checks', async t => {
  const mock = providers(t);
  const result = await runPreflight({ ...input, places: [{ ...destinations[0], region: '서울' }], waypoints: [destinations[0]] });
  assert.equal(result.status, 'needs_confirmation'); assert.equal(result.places.length, 1); assert.equal(result.waypoints?.length, 1);
  assert.equal(result.places[0].status, 'verified'); assert.equal(result.waypoints?.[0].status, 'mismatch');
  assert.equal(result.waypoints?.[0].resolved, undefined); assert.deepEqual(result.waypoints?.[0].candidates, []);
  assert.match(result.waypoints![0].message, /사진 장소와 중복.*제거/);
  assert.equal(result.totals.carMinutes, null); assert.equal(result.suggestedMinimumDays, undefined);
  assert.equal(result.legs.length, 0); assert.equal(mock.carCalls(), 0);
});

test('an unverified text waypoint blocks ready status and preserves its local issue index', async t => {
  const mock = providers(t, 6);
  const result = await runPreflight(input);
  assert.equal(result.status, 'needs_confirmation');
  assert.ok(result.places.every(check => check.status === 'verified'));
  assert.equal(result.waypoints?.[2].index, 2); assert.equal(result.waypoints?.[2].status, 'unverified');
  assert.equal(result.totals.carMinutes, null); assert.equal(mock.carCalls(), 0);
});

test('overseas and mixed text waypoints are classified with photos before network calls', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('No network expected'); });
  const foreign = { ...destinations[0], country_code: 'FR', region: '프랑스 파리', lat: 48.85, lng: 2.29 };
  const overseas = await runPreflight({ ...input, places: [foreign], waypoints: [{ ...foreign, name: '다른 해외 경유지' }] });
  assert.equal(overseas.status, 'unsupported'); assert.equal(overseas.places.length, 1); assert.equal(overseas.waypoints?.length, 1);
  assert.equal(overseas.totals.carMinutes, null); assert.equal(overseas.legs.length, 0); assert.equal(overseas.suggestedMinimumDays, undefined);
  const mixed = await runPreflight({ ...input, places: [destinations[0]], waypoints: [foreign] });
  assert.equal(mixed.status, 'needs_confirmation'); assert.match(mixed.notes.join(' '), /국내와 해외 사진·경유지/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('combined domestic collection supports seven references and exposes combined issue index six', async t => {
  providers(t);
  const result = await collectDomesticPlaces(destinations);
  assert.equal(result.places.length, 7); assert.equal(result.anchorReferences.length, 7);
  assert.equal(result.anchorReferences[6]?.id, 'place-6');
  await assert.rejects(collectDomesticPlaces([...destinations, destinations[0]]), /7곳/);
});

test('failed seventh combined anchor retains a schema-valid combined index for course error splitting', async t => {
  providers(t, 6);
  await assert.rejects(collectDomesticPlaces(destinations), (error: unknown) => {
    if (!(error instanceof PlaceVerificationError)) return false;
    assert.equal(error.issues.length, 1); assert.equal(error.issues[0].index, 6);
    assert.equal(PreflightPlaceCheckSchema.safeParse(error.issues[0]).success, true);
    return true;
  });
});

test('preflight route preserves waypoints and rejects more than three before providers', async t => {
  const mock = providers(t);
  const parsed = CourseInputSchema.parse(input);
  assert.equal(parsed.waypoints?.length, 3);
  const response = await POST(new Request('http://localhost/api/preflight', { method: 'POST', body: JSON.stringify(input) }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).waypoints.length, 3);
  const callsBefore = mock.fetch.mock.callCount();
  const oversized = await POST(new Request('http://localhost/api/preflight', { method: 'POST', body: JSON.stringify({ ...input, waypoints: destinations.slice(0, 4) }) }));
  assert.equal(oversized.status, 400); assert.equal(mock.fetch.mock.callCount(), callsBefore);
});


test('canonical duplicate text waypoints retain local checks and require removing the later waypoint', async t => {
  const mock = providers(t);
  const result = await runPreflight({ ...input, places: [destinations[0]], waypoints: [{ ...destinations[4], region: '서울' }, destinations[4]] });
  assert.equal(result.status, 'needs_confirmation');
  assert.equal(result.waypoints?.[0].status, 'verified');
  assert.equal(result.waypoints?.[1].status, 'mismatch');
  assert.equal(result.waypoints?.[1].index, 1);
  assert.match(result.waypoints![1].message, /다른 경유지와 중복.*제거/);
  assert.deepEqual(result.waypoints?.[1].candidates, []);
  assert.equal(result.totals.carMinutes, null); assert.equal(mock.carCalls(), 0);
});
