import {test} from 'node:test';
import assert from 'node:assert/strict';
import {POST as analyze} from '../app/api/analyze/route';
import {POST as course} from '../app/api/course/route';
import {POST as save} from '../app/api/courses/route';
import {getSample} from '../lib/samples';
import {CourseSchema} from '../lib/types';

test('all sample caches pass schema',()=>{for(const region of ['jeju','busan','gangneung'])assert.ok(CourseSchema.safeParse(getSample(region)).success);});
test('analyze demo bypasses live services and clearly labels sample',async()=>{const response=await analyze(new Request('http://localhost/api/analyze?demo=1',{method:'POST'}));const result=await response.json();assert.equal(response.status,200);assert.equal(result.isDemo,true);assert.equal(result.usedExif,false);});
test('malformed analyze input remains an error, not fake demo success',async()=>{const response=await analyze(new Request('http://localhost/api/analyze',{method:'POST',body:'bad'}));assert.equal(response.status,400);});
test('course demo uses selected cached region',async()=>{const response=await course(new Request('http://localhost/api/course?demo=1',{method:'POST',body:JSON.stringify({place:getSample('busan').place,origin:'서울',departureTime:'07:00'})}));const result=await response.json();assert.equal(result.isDemo,true);assert.equal(result.course.place.region,'부산');assert.deepEqual(result.course,getSample('busan'));assert.equal(result.course.origin,undefined);assert.equal(result.course.departure_time,undefined);});
test('invalid course input is rejected before providers',async()=>{const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({place:{lat:999}})}));assert.equal(response.status,400);});
test('save rejects cross-origin writes and invalid course',async()=>{const cross=await save(new Request('http://localhost/api/courses',{method:'POST',headers:{origin:'https://evil.example'},body:'{}'}));assert.equal(cross.status,403);const invalid=await save(new Request('http://localhost/api/courses',{method:'POST',body:'{}'}));assert.equal(invalid.status,400);});

test('course requires nonempty origin and valid HH:MM departure before any provider calls',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new Error('Provider must not be called');});
 const place=getSample('busan').place;
 const invalidInputs=[
  {place,departureTime:'07:00'}, {place,origin:'',departureTime:'07:00'}, {place,origin:'   ',departureTime:'07:00'},
  {place,origin:'서울'}, {place,origin:'서울',departureTime:''}, {place,origin:'서울',departureTime:'7:00'},
  {place,origin:'서울',departureTime:'24:00'}, {place,origin:'서울',departureTime:'12:60'},
  {place,origin:'서울',departureTime:' 07:00 '}, {place,origin:'서'.repeat(101),departureTime:'07:00'},
 ];
 for(const input of invalidInputs){
  const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify(input)}));
  assert.equal(response.status,400,JSON.stringify(input));
  assert.match((await response.json()).error,/출발 시간/);
 }
 assert.equal(fetch.mock.callCount(),0);
});

test('valid departure boundaries and trimmed origin are accepted for unchanged cached demo',async()=>{
 for(const departureTime of ['00:00','23:59']){
  const response=await course(new Request('http://localhost/api/course?demo=1',{method:'POST',body:JSON.stringify({place:getSample('busan').place,origin:'  서울  ',departureTime})}));
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.isDemo,true);
  assert.deepEqual(result.course,getSample('busan'));
 }
});

test('real generation canonicalizes trimmed origin and departure without changing destination arrival',async t=>{
 const previous={GEMINI_API_KEY:process.env.GEMINI_API_KEY,GEMINI_MODEL:process.env.GEMINI_MODEL,KAKAO_REST_KEY:process.env.KAKAO_REST_KEY};
 Object.assign(process.env,{GEMINI_API_KEY:'test-key',GEMINI_MODEL:'test-model',KAKAO_REST_KEY:'test-key'});
 t.after(()=>{for(const [key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
 const generated={...getSample('busan'),origin:'거짓 출발지',departure_time:'23:59',transport_overview:'서울에서 07:00 출발, KTX + 택시 이동 제안'};
 let prompt='';
 t.mock.method(globalThis,'fetch',async(input:string|URL|Request,init?:RequestInit)=>{
  const url=new URL(String(input));
  if(url.hostname==='dapi.kakao.com'){
   const type=({FD6:'food',AT4:'sight',CE7:'cafe'} as Record<string,string>)[url.searchParams.get('category_group_code')??'']??'souvenir';
   const documents=generated.stops.filter(stop=>stop.type===type).map(stop=>({id:stop.name,place_name:stop.name,address_name:stop.address,road_address_name:stop.address,category_name:type,x:String(stop.lng),y:String(stop.lat),distance:'100'}));
   return Response.json({documents});
  }
  if(url.hostname==='generativelanguage.googleapis.com'){
   prompt=JSON.parse(String(init?.body)).contents[0].parts[0].text;
   return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(generated)}]}}]});
  }
  if(url.hostname==='apis-navi.kakaomobility.com')return new Response('',{status:503});
  throw new Error(`Unexpected provider ${url.hostname}`);
 });
 const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({place:generated.place,origin:'  서울  ',departureTime:'07:00'})}));
 assert.equal(response.status,200);
 const result=await response.json();
 assert.notEqual(result.isDemo,true);
 assert.equal(result.course.origin,'서울');
 assert.equal(result.course.departure_time,'07:00');
 assert.equal(result.course.stops[0].time,'10:00');
 assert.match(prompt,/출발지: "서울"/);
 assert.ok(prompt.includes('"07:00"'));
});
