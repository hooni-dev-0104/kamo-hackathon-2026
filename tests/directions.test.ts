import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { enrichDirections } from '../lib/directions';
import { CourseSchema, type Course } from '../lib/types';

function course(): Course {
  return {
    title:'부산 하루', place:{name:'해운대',region:'부산',confidence:0.9,reason:'사진'}, summary:'하루 여행', transport_overview:'현지 버스 제안',
    stops: ['transport','food','sight','cafe','souvenir'].map((type,index)=>({
      type:type as Course['stops'][number]['type'], time:`${10+index}:00`, name:`장소 ${index}`, address:'부산',
      lat:35.16+index*0.001, lng:129.16+index*0.001, description:'방문', transport_to_next:'버스 이용 제안 (운행 확인 필요)',
    })),
  };
}
function response(vertexes=[129.16,35.16,129.1605,35.1605,129.161,35.161]) {
  return Response.json({routes:[{result_code:0,summary:{distance:1250,duration:301},sections:[{roads:[{vertexes}]}]}]});
}
function configureKey(t: TestContext) {
  const key=process.env.KAKAO_REST_KEY;
  process.env.KAKAO_REST_KEY='test-placeholder';
  t.after(()=>{if(key===undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY=key;});
}

test('appends verified driving metrics while preserving transit suggestions and endpoint coordinates', async t => {
  configureKey(t);
  const fetch=t.mock.method(globalThis,'fetch',async (input: string | URL | Request, init?:RequestInit)=>{
    assert.match(String(input),/^https:\/\/apis-navi.kakaomobility.com\/v1\/directions\?/);
    assert.equal(new URL(String(input)).searchParams.get('summary'),'false');
    assert.ok(init?.signal);
    return response();
  });
  const input=course();
  const result=await enrichDirections(input);
  assert.equal(fetch.mock.callCount(),4);
  assert.match(result.stops[0].transport_to_next!,/^버스 이용 제안/);
  assert.match(result.stops[0].transport_to_next!,/자동차 6분 · 1.3km/);
  assert.deepEqual(result.route?.[0],{lat:input.stops[0].lat,lng:input.stops[0].lng});
  assert.deepEqual(result.route?.at(-1),{lat:input.stops[4].lat,lng:input.stops[4].lng});
  assert.equal(result.stops[4].transport_to_next,input.stops[4].transport_to_next);
  assert.equal(input.route,undefined);
  CourseSchema.parse(result);
});

test('keeps successful routes and marks only failed legs as straight-line estimates', async t => {
  configureKey(t);
  let calls=0;
  t.mock.method(globalThis,'fetch',async ()=>++calls===2 ? Response.json({routes:[{result_code:104}]}) : response());
  const result=await enrichDirections(course());
  assert.match(result.stops[0].transport_to_next!,/카카오 길찾기/);
  assert.match(result.stops[1].transport_to_next!,/직선거리.*실제 도로 경로 아님/);
  assert.match(result.stops[2].transport_to_next!,/카카오 길찾기/);
  assert.ok(result.route!.length>8);
});

test('missing key and aborted requests make no network calls and return honest estimates', async t => {
  configureKey(t);
  delete process.env.KAKAO_REST_KEY;
  const fetch=t.mock.method(globalThis,'fetch',async ()=>response());
  const result=await enrichDirections(course());
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(result.route?.length,8);
  assert.ok(result.stops.slice(0,-1).every(stop=>stop.transport_to_next?.includes('직선거리')));
  process.env.KAKAO_REST_KEY='test-placeholder';
  await enrichDirections(course(),AbortSignal.abort());
  assert.equal(fetch.mock.callCount(),0);
});

test('invalid numeric coordinates and HTTP failures fall back per leg', async t => {
  configureKey(t);
  let calls=0;
  t.mock.method(globalThis,'fetch',async ()=>++calls===1 ? new Response('',{status:429}) : response([129,91,130,35]));
  const result=await enrichDirections(course());
  assert.ok(result.stops.slice(0,-1).every(stop=>stop.transport_to_next?.includes('직선거리')));
  CourseSchema.parse(result);
});

test('downsamples large routes within schema limits and preserves every stop endpoint', async t => {
  configureKey(t);
  const vertexes=Array.from({length:15000},(_,index)=>index%2===0?129.16:35.16);
  t.mock.method(globalThis,'fetch',async ()=>response(vertexes));
  const input=course(); input.stops[0].transport_to_next='버스'.repeat(500);
  const result=await enrichDirections(input);
  assert.ok(result.route!.length<=20000);
  for(const stop of input.stops) assert.ok(result.route!.some(point=>point.lat===stop.lat&&point.lng===stop.lng));
  assert.match(result.stops[0].transport_to_next!,/카카오 길찾기/);
  CourseSchema.parse(result);
});
