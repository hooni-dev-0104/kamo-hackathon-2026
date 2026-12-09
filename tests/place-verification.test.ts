import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { verifyDomesticPlace, collectDomesticPlaces, PlaceVerificationError, resolveOrigin } from '../lib/kakao';

const place = { name: '감천문화마을', region: '대한민국 부산', country_code: 'KR', lat: 35.0975, lng: 129.0106, confidence: 0.8, reason: '사진' };
const doc = { id: '1234', place_name: place.name, address_name: '부산 사하구 감내2로 203', category_name: '여행 > 관광,명소', category_group_code: '', x: 129.0107, y: 35.0976, distance: 0 };
function useSearch(t: TestContext, documents: unknown[]) {
  const previous = process.env.KAKAO_REST_KEY; process.env.KAKAO_REST_KEY = 'test';
  t.after(() => { if (previous === undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY = previous; });
  return t.mock.method(globalThis, 'fetch', async () => Response.json({ documents }));
}

test('unique exact name and compatible region with nearby coordinates canonicalize from provider', async t => {
  useSearch(t, [doc]);
  const result = await verifyDomesticPlace(place, 2);
  assert.equal(result.check.index, 2); assert.equal(result.check.status, 'verified');
  assert.equal(result.check.resolved?.lat, doc.y); assert.equal(result.check.resolved?.lng, doc.x);
  assert.equal(result.check.resolved?.region, '대한민국 부산 사하구 감내2로 203');
  assert.equal(result.reference?.id, doc.id); assert.equal(result.allowSouvenirs, true);
});

test('wild input coordinates are flagged for confirmation rather than retained or silently corrected', async t => {
  useSearch(t, [doc]);
  const result = await verifyDomesticPlace({ ...place, lat: 37.5, lng: 127 }, 0);
  assert.equal(result.check.status, 'mismatch'); assert.equal(result.check.resolved, undefined);
  assert.equal(result.check.candidates[0].lat, doc.y); assert.equal(result.allowSouvenirs, false);
});

test('explicit conflicting region prevents verification even when the coordinates are nearby', async t => {
  useSearch(t, [doc]);
  const result = await verifyDomesticPlace({ ...place, region: '대한민국 서울' }, 0);
  assert.equal(result.check.status, 'mismatch'); assert.equal(result.check.resolved, undefined);
});

test('multiple exact name results without coordinates require an explicit selection', async t => {
  useSearch(t, [doc, { ...doc, id: '5678', x: 129.05 }]);
  const result = await verifyDomesticPlace({ ...place, lat: undefined, lng: undefined }, 0);
  assert.equal(result.check.status, 'ambiguous'); assert.equal(result.check.candidates.length, 2);
});

test('a different first name or an entrance suffix never silently replaces the selected anchor', async t => {
  useSearch(t, [{ ...doc, place_name: `${place.name} 입구` }]);
  const result = await verifyDomesticPlace(place, 0);
  assert.equal(result.check.status, 'mismatch'); assert.equal(result.check.resolved, undefined);
});

test('unverified anchors stop course POI collection and expose indexed issues', async t => {
  const calls = useSearch(t, []);
  await assert.rejects(collectDomesticPlaces([place]), (error: unknown) => error instanceof PlaceVerificationError && error.issues[0].index === 0 && error.issues[0].status === 'unverified');
  assert.ok(calls.mock.calls.every(call => new URL(String(call.arguments[0])).pathname.endsWith('/keyword.json')));
});

test('origin fallback may select an actual ranked candidate without relaxing photo verification', async t => {
  useSearch(t, [doc]);
  const origin = await resolveOrigin('서울역');
  assert.equal(origin.name, doc.place_name); assert.equal(origin.lat, doc.y); assert.equal(origin.lng, doc.x);
  assert.equal(origin.autoSelected, true); assert.equal(origin.selectionSource, 'search');
});
