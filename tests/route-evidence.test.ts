import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { enrichDirections } from '../lib/directions';
import { CourseSchema, CourseStopSchema, type Course } from '../lib/types';

function fixture(): Course {
  return {
    title: '국내 일정', place: { name: '서울', region: '서울', confidence: 1, reason: '입력' },
    summary: '장소 방문', transport_overview: '대중교통 예상',
    stops: Array.from({ length: 4 }, (_, index) => ({
      time: `${10 + index}:00`, type: 'sight', name: `장소 ${index}`, address: '서울',
      lat: 37.5 + index * 0.01, lng: 127, description: '방문',
      transport_duration_minutes: 40, transport_to_next: '지하철 예상 40분',
    })),
  };
}
function key(t: TestContext) {
  const original = process.env.KAKAO_REST_KEY;
  process.env.KAKAO_REST_KEY = 'test-placeholder';
  t.after(() => { if (original === undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY = original; });
}

test('API evidence records rounded minutes and road meters separately from scheduled travel time', async t => {
  key(t);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ routes: [{
    result_code: 0, summary: { duration: 301, distance: 1250 },
    sections: [{ roads: [{ vertexes: [127, 37.5, 127, 37.51] }] }],
  }] }));
  const result = await enrichDirections(fixture());
  const evidence = result.stops[0].transport_evidence!;
  assert.equal(evidence.source, 'kakao_directions');
  assert.equal(evidence.mode, 'car');
  assert.equal(evidence.duration_minutes, 6);
  assert.equal(evidence.distance_meters, 1250);
  assert.ok(Number.isFinite(Date.parse(evidence.checked_at)));
  assert.equal(result.stops[0].transport_duration_minutes, 40);
  assert.equal(result.stops.at(-1)?.transport_evidence, undefined);
  CourseSchema.parse(result);
});

test('failed route evidence explicitly records straight-line estimate, never API provenance', async t => {
  key(t);
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  const result = await enrichDirections(fixture());
  for (const stop of result.stops.slice(0, -1)) {
    assert.equal(stop.transport_evidence?.source, 'straight_line');
    assert.ok(stop.transport_evidence!.distance_meters > 0);
    assert.equal(stop.transport_evidence?.duration_minutes, 3);
    assert.equal(stop.transport_duration_minutes, 40);
  }
  CourseSchema.parse(result);
});

test('legacy courses remain valid and provider-scoped place IDs survive validation', () => {
  const stop = fixture().stops[0];
  assert.equal(CourseSchema.safeParse(fixture()).success, true);
  const reference = { provider: 'kakao_local', id: '123', category: '여행 > 관광명소' };
  assert.deepEqual(CourseStopSchema.parse({ ...stop, place_reference: reference }).place_reference, reference);
  for (const id of ['', '\ud800', '../other', 'a?b']) {
    assert.equal(CourseStopSchema.safeParse({ ...stop, place_reference: { ...reference, id } }).success, false);
  }
  assert.equal(CourseStopSchema.safeParse({ ...stop, place_reference: { ...reference, provider: 'infodesk' } }).success, false);
});
