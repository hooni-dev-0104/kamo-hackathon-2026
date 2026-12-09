import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { resolveOrigin, OriginResolutionError } from '../lib/kakao';
import { PreflightOriginCheckSchema } from '../lib/preflight-types';

let documentId = 0;
const document = (name: string, x = '127.07175288086619', y = '37.35178948947869') => ({ id: String(++documentId), place_name: name, address_name: '경기 용인시', road_address_name: '경기 용인시 수지구 호수로96번길 7', category_name: '기업', x, y });
const envKeys = ['KAKAO_REST_KEY', 'AI_PROVIDER', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'FALLBACK_BASE_URL', 'FALLBACK_API_KEY', 'FALLBACK_MODEL'] as const;
function environment(t: TestContext, model = false) {
  const previous = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  for (const key of envKeys) delete process.env[key];
  process.env.KAKAO_REST_KEY = 'test';
  if (model) Object.assign(process.env, { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-model-key', GEMINI_MODEL: 'test-model' });
  t.after(() => { for (const key of envKeys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; } });
}
const modelResponse = (value: unknown) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });

test('unique exact campus origin resolves immediately without an AI call', async t => {
  environment(t, true);
  const mock = t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, 'dapi.kakao.com'); assert.equal(url.searchParams.get('query'), '카카오 AI 캠퍼스');
    return Response.json({ documents: [document('카카오 AI 캠퍼스'), document('카카오 AI 캠퍼스 주차장')] });
  });
  const origin = await resolveOrigin('카카오 AI 캠퍼스');
  assert.equal(origin.lat, 37.35178948947869); assert.equal(origin.lng, 127.07175288086619); assert.match(origin.address, /용인/);
  assert.equal(origin.selectionSource, 'search'); assert.equal(origin.autoSelected, undefined); assert.equal(mock.mock.callCount(), 1);
});

test('without a model configuration ranked candidates are selected while no results still fail', async t => {
  environment(t);
  let docs = [document('중앙공원', '127', '37'), document('중앙공원', '129', '35')];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    assert.equal(new URL(String(input)).hostname, 'dapi.kakao.com');
    return Response.json({ documents: docs });
  });
  const ranked = await resolveOrigin('중앙공원'); assert.equal(ranked.lat, 37); assert.equal(ranked.autoSelected, true); assert.equal(ranked.selectionSource, 'search');
  docs = [document('판교역 신분당선', '127.1111978', '37.3947775'), document('판교역 경강선'), document('판교역(충남)')];
  const station = await resolveOrigin('판교역'); assert.equal(station.name, '판교역 신분당선'); assert.equal(station.autoSelected, true);
  docs = []; await assert.rejects(resolveOrigin('없는 출발지'), OriginResolutionError);
});

test('AI chooses only a listed candidate while all coordinates come from the provider', async t => {
  environment(t, true);
  const docs = [document('판교역(충남)', '126.679', '36.155'), document('판교역 신분당선', '127.1111978', '37.3947775')];
  let modelCalls = 0;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    if (new URL(String(input)).hostname === 'dapi.kakao.com') return Response.json({ documents: docs });
    modelCalls++;
    const prompt = JSON.parse(String(init?.body)).contents[0].parts[0].text;
    assert.match(prompt, /판교역 신분당선/); assert.match(prompt, /address/); assert.doesNotMatch(prompt, /"lat"|"lng"|"x"|"y"/);
    assert.ok(init?.signal);
    return modelResponse({ candidate_index: 1, lat: 0, lng: 0 });
  });
  const origin = await resolveOrigin('분당 판교 전철역');
  assert.equal(origin.name, docs[1].place_name); assert.equal(origin.lat, 37.3947775); assert.equal(origin.lng, 127.1111978);
  assert.equal(origin.selectionSource, 'llm'); assert.equal(origin.autoSelected, true); assert.equal(modelCalls, 1);
  const check = PreflightOriginCheckSchema.parse({ original: '분당 판교 전철역', status: 'verified', resolved: origin, message: '확인' });
  assert.equal(check.resolved?.selectionSource, 'llm');
});

test('invalid AI candidate indices cannot invent a location and fall back to search ranking', async t => {
  environment(t, true);
  const first = document('가장 유력한 실제 장소', '129.12', '35.15');
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => new URL(String(input)).hostname === 'dapi.kakao.com'
    ? Response.json({ documents: [first] }) : modelResponse({ candidate_index: 99 }));
  const origin = await resolveOrigin('사용자의 별칭');
  assert.equal(origin.name, first.place_name); assert.equal(origin.lat, 35.15); assert.equal(origin.lng, 129.12);
  assert.equal(origin.selectionSource, 'search'); assert.equal(origin.autoSelected, true);
});

test('AI transport timeout falls back to the actual search candidate instead of requesting confirmation', async t => {
  environment(t, true);
  const first = document('판교역 신분당선');
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    if (new URL(String(input)).hostname === 'dapi.kakao.com') return Response.json({ documents: [first] });
    throw new DOMException('model timeout', 'TimeoutError');
  });
  const origin = await resolveOrigin('판교 전철역');
  assert.equal(origin.name, first.place_name); assert.equal(origin.selectionSource, 'search'); assert.equal(origin.autoSelected, true);
});

test('zero keyword results use official address search without a model call', async t => {
  environment(t, true);
  const mock = t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input)); assert.equal(url.hostname, 'dapi.kakao.com');
    return Response.json({ documents: url.pathname.endsWith('/address.json') ? [{ address_name: '경기 성남시 분당구 판교역로 160', road_address: { address_name: '경기 성남시 분당구 판교역로 160', building_name: '판교역' }, x: '127.111', y: '37.394' }] : [] });
  });
  const origin = await resolveOrigin('경기 성남시 분당구 판교역로 160');
  assert.equal(origin.name, '판교역'); assert.equal(origin.lat, 37.394); assert.equal(origin.lng, 127.111);
  assert.equal(origin.selectionSource, 'address'); assert.equal(mock.mock.callCount(), 2);
});

test('null and empty address coordinates never coerce into a fabricated zero point', async t => {
  environment(t);
  let value: unknown = null;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => Response.json({ documents: new URL(String(input)).pathname.endsWith('/address.json')
    ? [{ address_name: '주소', x: value, y: '37.3' }] : [] }));
  for (const coordinate of [null, '', '   ']) { value = coordinate; await assert.rejects(resolveOrigin('알 수 없는 주소'), OriginResolutionError); }
});

test('one bounded query rewrite searches again and uses only returned coordinates', async t => {
  environment(t, true);
  const queries: string[] = []; let modelCalls = 0;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname !== 'dapi.kakao.com') { modelCalls++; assert.ok(init?.signal); return modelResponse({ query: '카카오 AI 캠퍼스' }); }
    const query = url.searchParams.get('query') ?? ''; queries.push(query);
    return Response.json({ documents: query === '카카오 AI 캠퍼스' ? [document('카카오 AI 캠퍼스')] : [] });
  });
  const origin = await resolveOrigin('카카오 에이아이캠퍼스');
  assert.equal(origin.name, '카카오 AI 캠퍼스'); assert.equal(origin.lat, 37.35178948947869);
  assert.equal(origin.selectionSource, 'search'); assert.equal(origin.autoSelected, true);
  assert.equal(modelCalls, 1); assert.deepEqual(queries, ['카카오 에이아이캠퍼스', '카카오 에이아이캠퍼스', '카카오 AI 캠퍼스']);
});

test('caller cancellation is not mistaken for a model timeout fallback', async t => {
  environment(t, true);
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    if (new URL(String(input)).hostname === 'dapi.kakao.com') return Response.json({ documents: [document('판교역 신분당선')] });
    controller.abort(new Error('caller aborted')); throw new Error('cancelled');
  });
  await assert.rejects(resolveOrigin('판교 전철역', controller.signal), /caller aborted/);
});
