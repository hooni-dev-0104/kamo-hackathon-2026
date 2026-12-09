import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { runPreflight, minimumScenarioDays } from '../lib/preflight';
import { PreflightResponseSchema } from '../lib/preflight-types';
import { POST } from '../app/api/preflight/route';
import { CourseInputSchema } from '../lib/course';

const place = { name: '경복궁', region: '대한민국 서울', country_code: 'KR', lat: 37.5796, lng: 126.977, confidence: 0.9, reason: '사진' };
const second = { ...place, name: '창덕궁', lat: 37.5826, lng: 126.991 };
const input = CourseInputSchema.parse({ places: [place, second], origin: '서울역', departureTime: '19:30', dayCount: 1, pace: 'balanced' });
function mockProviders(t: TestContext, options: { failedCarLeg?: number; placeFailure?: boolean; ambiguousOrigin?: boolean } = {}) {
  const previous = process.env.KAKAO_REST_KEY; process.env.KAKAO_REST_KEY = 'test';
  t.after(() => { if (previous === undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY = previous; });
  let carCalls = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async (raw: string | URL | Request) => {
    const url = new URL(String(raw));
    if (url.hostname === 'dapi.kakao.com') {
      if (options.placeFailure) return new Response('', { status: 503 });
      const query = url.searchParams.get('query') ?? '';
      if (query === input.origin) return Response.json({ documents: options.ambiguousOrigin ? [] : [{ id: 'origin', place_name: input.origin, address_name: '서울 용산구 한강대로 405', category_name: '교통 > 기차역', x: 126.972, y: 37.555 }] });
      const anchor = [place, second].find(candidate => query.includes(candidate.name));
      assert.ok(anchor);
      return Response.json({ documents: [{ id: anchor.name === place.name ? 'first' : 'second', place_name: anchor.name, address_name: `서울 종로구 ${anchor.name}로 1`, category_name: '여행 > 관광,명소', x: anchor.lng, y: anchor.lat }] });
    }
    assert.equal(url.hostname, 'apis-navi.kakaomobility.com', 'Preflight must never invoke an LLM');
    assert.equal(url.searchParams.get('summary'), 'true');
    carCalls++;
    if (carCalls === options.failedCarLeg) return new Response('', { status: 503 });
    const minutes = url.searchParams.get('origin') === '126.972,37.555' ? 10 : 20;
    return Response.json({ routes: [{ result_code: 0, summary: { duration: minutes * 60, distance: minutes * 100 } }] });
  });
  return { fetch, carCalls: () => carCalls };
}

test('ready preflight uses checked ordered driving legs and pace visits without AI', async t => {
  const mock = mockProviders(t);
  const result = await runPreflight(input);
  PreflightResponseSchema.parse(result);
  assert.equal(result.status, 'ready'); assert.deepEqual(result.places.map(check => check.index), [0, 1]);
  assert.equal(result.origin?.status, 'verified'); assert.equal(result.totals.carMinutes, 30);
  assert.equal(result.totals.visitMinutes, 90); assert.equal(result.suggestedMinimumDays, 2);
  assert.deepEqual(result.legs.map(leg => [leg.from, leg.to]), [['서울역', '경복궁'], ['경복궁', '창덕궁']]);
  assert.equal(result.scenario.trafficBasis, 'query_time'); assert.match(result.notes.join(' '), /보장하지/);
  assert.equal(mock.carCalls(), 2);
});

test('a failed car leg leaves the whole total unknown but allows other transport planning', async t => {
  mockProviders(t, { failedCarLeg: 2 });
  const result = await runPreflight(input);
  assert.equal(result.status, 'ready'); assert.equal(result.legs[0].minutes, 10); assert.equal(result.legs[1].minutes, null);
  assert.equal(result.totals.carMinutes, null); assert.equal(result.suggestedMinimumDays, undefined);
  assert.match(result.notes.join(' '), /다른 이동수단.*AI 예상/);
});

test('place/origin lookup failures never become zero-duration successful checks', async t => {
  const mock = mockProviders(t, { placeFailure: true });
  const result = await runPreflight(input);
  assert.equal(result.status, 'unavailable'); assert.equal(result.totals.carMinutes, null);
  assert.equal(result.legs.length, 0); assert.equal(mock.carCalls(), 0);
});

test('unresolved origin or mismatched coordinates require confirmation before driving queries', async t => {
  const mock = mockProviders(t);
  const result = await runPreflight({ ...input, places: [{ ...place, lat: 35, lng: 129 }] });
  assert.equal(result.status, 'needs_confirmation'); assert.equal(result.places[0].status, 'mismatch');
  assert.equal(result.places[0].resolved, undefined); assert.equal(mock.carCalls(), 0);
});

test('international places are explicitly unsupported without any API call', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('No API expected'); });
  const result = await runPreflight({ ...input, places: [{ ...place, country_code: 'FR', region: '프랑스 파리', lat: 48.85, lng: 2.29 }] });
  assert.equal(result.status, 'unsupported'); assert.equal(result.totals.carMinutes, null); assert.equal(fetch.mock.callCount(), 0);
});

test('canonical duplicate photo places keep each check but count one visit and driving leg', async t => {
  const mock = mockProviders(t);
  const result = await runPreflight({ ...input, places: [{ ...place, region: '서울' }, place] });
  assert.equal(result.status, 'ready'); assert.equal(result.places.length, 2);
  assert.deepEqual(result.places.map(check => check.index), [0, 1]);
  assert.deepEqual(result.places[0].resolved, result.places[1].resolved);
  assert.equal(result.totals.visitMinutes, 45); assert.equal(result.totals.carMinutes, 10);
  assert.equal(result.legs.length, 1); assert.equal(mock.carCalls(), 1);
});

test('scenario minimum respects the remaining first-day budget and never proves itinerary feasibility', () => {
  assert.equal(minimumScenarioDays(30, 30, '20:00'), 1);
  assert.equal(minimumScenarioDays(31, 30, '20:00'), 2);
  assert.equal(minimumScenarioDays(10, 30, '22:00'), 2);
  assert.equal(minimumScenarioDays(700, 30, '07:00'), 2);
});

test('preflight route bounds malformed and oversized input before providers', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('No API expected'); });
  const invalid = await POST(new Request('http://localhost/api/preflight', { method: 'POST', body: '{}' }));
  assert.equal(invalid.status, 400);
  const oversized = await POST(new Request('http://localhost/api/preflight', { method: 'POST', body: 'a'.repeat(16001) }));
  assert.equal(oversized.status, 413); assert.equal(fetch.mock.callCount(), 0);
});


test('missing origin requires a corrected place name before computing any car leg', async t => {
  const mock = mockProviders(t, { ambiguousOrigin: true });
  const result = await runPreflight(input);
  assert.equal(result.status, 'needs_confirmation');
  assert.equal(result.origin?.status, 'unverified');
  assert.equal(result.totals.carMinutes, null);
  assert.equal(result.suggestedMinimumDays, undefined);
  assert.equal(mock.carCalls(), 0);
});

test('ranked Pangyo origin is usable and its automatic selection is exposed with an address',async t=>{
 mockProviders(t);const baseFetch=globalThis.fetch;
 t.mock.method(globalThis,'fetch',async(raw:string|URL|Request,init?:RequestInit)=>{
  const url=new URL(String(raw));
  if(url.searchParams.get('query')==='판교역')return Response.json({documents:[{id:'pangyo',place_name:'판교역 신분당선',address_name:'경기 성남시 분당구 판교역로 160',category_name:'교통 > 지하철역',x:127.111,y:37.394},{id:'other',place_name:'판교역(충남)',address_name:'충남 서천군 판교면',category_name:'교통 > 기차역',x:126.679,y:36.155}]});
  return baseFetch(raw,init);
 });
 const result=await runPreflight({...input,origin:'판교역'});
 assert.equal(result.status,'ready');assert.equal(result.origin?.resolved?.name,'판교역 신분당선');assert.equal(result.origin?.resolved?.autoSelected,true);assert.match(result.origin!.message,/자동 선택/);assert.match(result.origin!.message,/성남/);
});
