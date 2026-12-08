import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCourseCandidates, CourseInputTooLargeError, readCourseBody, coursePrompt, validateCourse } from '../lib/course';
import type { Course } from '../lib/types';
import type { NearbyPlace } from '../lib/kakao';

const place = { name: '해운대', region: '부산', confidence: 0.9, reason: '사진', lat: 35.158, lng: 129.16 };
const candidates: NearbyPlace[] = [
  { id:'food', name:'점심집', address:'부산 1', lat:35.158, lng:129.16, type:'food', category:'음식점', distance:10 },
  { id:'sight', name:'해변', address:'부산 2', lat:35.159, lng:129.161, type:'sight', category:'명소', distance:100 },
  { id:'cafe', name:'카페', address:'부산 3', lat:35.16, lng:129.162, type:'cafe', category:'카페', distance:200 },
  { id:'souvenir', name:'시장', address:'부산 4', lat:35.161, lng:129.163, type:'souvenir', category:'시장', distance:300 },
];
function course(): Course {
  return { title:'부산 여행', place, summary:'하루 여행', transport_overview:'서울에서 KTX + 택시', stops:[
    { time:'10:00', type:'transport', name:'도착', address:'거짓 주소', lat:0, lng:0, description:'도착' },
    ...candidates.map((candidate,index) => ({ time:`${12+index}:00`, type:candidate.type, name:candidate.name, address:'잘못된 주소', lat:0, lng:0, description:'방문' })),
  ] };
}
test('canonicalizes place, addresses and coordinates using retrieved candidates and drops invented route', () => {
  const input = course(); input.route = [{lat:0,lng:0}];
  const result = validateCourse(input,place,candidates,'서울','07:00');
  assert.deepEqual(result.place,place);
  assert.equal(result.stops[0].name,place.name);
  assert.equal(result.stops[1].address,'부산 1');
  assert.equal(result.stops[1].lat,candidates[0].lat);
  assert.equal(result.route,undefined);
  assert.match(result.transport_overview,/AI 제안/);
});
test('rejects invented places', () => {
  const input = course(); input.stops[1].name='없는 식당';
  assert.throws(()=>validateCourse(input,place,candidates,'서울','07:00'),/후보/);
});
test('rejects category substitution and reversed time', () => {
  const badType = course(); badType.stops[1].type='cafe';
  assert.throws(()=>validateCourse(badType,place,candidates,'서울','07:00'));
  const badTime=course(); badTime.stops[2].time='09:00';
  assert.throws(()=>validateCourse(badTime,place,candidates,'서울','07:00'),/시간/);
});
test('requires origin and concrete transport in overview', () => {
  const input=course(); input.transport_overview='택시 이동';
  assert.throws(()=>validateCourse(input,place,candidates,'서울','07:00'),/출발지/);
  input.transport_overview='서울에서 이동';
  assert.throws(()=>validateCourse(input,place,candidates,'서울','07:00'),/이동수단/);
});
test('requires souvenir end and rejects repeated venue ids', () => {
  const duplicate=candidates.map(candidate=>({...candidate})); duplicate[3].id='food';
  assert.throws(()=>validateCourse(course(),place,duplicate,'서울','07:00'),/중복/);
  const input=course(); input.stops[4].type='food';
  assert.throws(()=>validateCourse(input,place,candidates,'서울','07:00'));
});

test('rejects a route that skips lunch before sightseeing', () => {
  const input=course();
  input.stops=[input.stops[0],input.stops[2],input.stops[3],input.stops[1],input.stops[4]].map((stop,index)=>({...stop,time:`${10+index}:00`}));
  assert.throws(()=>validateCourse(input,place,candidates,'서울','07:00'),/점심/);
});

test('preflight rejects missing categories and venues shared by incompatible required stops', () => {
  assert.throws(()=>assertCourseCandidates(candidates.filter(candidate=>candidate.type!=='cafe')),/부족/);
  const shared=candidates.map(candidate=>({...candidate,id:candidate.type==='cafe'?'food':candidate.id}));
  assert.throws(()=>assertCourseCandidates(shared),/부족/);
  assert.doesNotThrow(()=>assertCourseCandidates([...shared,{...shared[0],id:'food2'}]));
});

test('request limit counts UTF-8 bytes, including streamed bodies without Content-Length', async () => {
  const request=new Request('http://localhost/api/course',{method:'POST',body:'가'.repeat(6000)});
  await assert.rejects(readCourseBody(request,new AbortController().signal),CourseInputTooLargeError);
  const boundary=new Request('http://localhost/api/course',{method:'POST',body:'a'.repeat(16000)});
  assert.equal((await readCourseBody(boundary,new AbortController().signal)).length,16000);
});

test('oversized Content-Length is rejected without reading the stream', async () => {
  let read=false;
  const body=new ReadableStream<Uint8Array>({pull(){read=true;}},{highWaterMark:0});
  const request=new Request('http://localhost/api/course',{method:'POST',body,duplex:'half',headers:{'content-length':'16001'}} as RequestInit);
  await assert.rejects(readCourseBody(request,new AbortController().signal),CourseInputTooLargeError);
  assert.equal(read,false);
});

test('request deadline cancels a stalled body reader', async () => {
  let cancelled=false;
  const body=new ReadableStream<Uint8Array>({cancel(){cancelled=true;}});
  const request=new Request('http://localhost/api/course',{method:'POST',body,duplex:'half'} as RequestInit);
  const controller=new AbortController();
  const reading=readCourseBody(request,controller.signal);
  controller.abort(new Error('deadline'));
  await assert.rejects(reading,/deadline/);
  assert.equal(cancelled,true);
});

test('preserves caller origin and departure metadata rather than invented model values', () => {
  const input=course(); input.origin='제주'; input.departure_time='23:00';
  const result=validateCourse(input,place,candidates,'서울','07:00');
  assert.equal(result.origin,'서울');
  assert.equal(result.departure_time,'07:00');
  assert.equal(result.stops[0].time,'10:00');
  assert.notEqual(result.stops[0].time,result.departure_time);
});

test('rejects destination arrival before departure while allowing the departure boundary', () => {
  assert.throws(()=>validateCourse(course(),place,candidates,'서울','10:01'),/출발 시간/);
  assert.equal(validateCourse(course(),place,candidates,'서울','10:00').stops[0].time,'10:00');
});

test('prompt includes departure context without treating departure as destination arrival', () => {
  const prompt=coursePrompt(place,candidates,'서울','07:00');
  assert.ok(prompt.includes('"서울"'));
  assert.ok(prompt.includes('"07:00"'));
  assert.match(prompt,/출발 시간을 목적지 도착 시간으로 그대로 복사하지/);
});
