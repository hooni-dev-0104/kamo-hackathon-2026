import assert from 'node:assert/strict';
import test from 'node:test';
import { CourseInputSchema, CourseInputTooLargeError, CourseGenerationSchema, GeneratedCourseSchema, readCourseBody, coursePrompt, fitCourseToTravelTimes, validateCourse, type CourseInput, type GeneratedCourse } from '../lib/course';
import { CourseSchema } from '../lib/types';

const paris = { name: '에펠탑', region: '프랑스 파리', confidence: 0.9, reason: '사진', lat: 48.8584, lng: 2.2945 };
const london = { name: '타워 브리지', region: '영국 런던', confidence: 0.9, reason: '사진' };
const input: CourseInput = { places: [paris, london], origin: '파리', departureTime: '07:00', dayCount: 2 };
function generated(days=2): GeneratedCourse {
  const count=days===1?5:days>=10?2:3;
  return {origin_departure:false,initial_transport_duration_minutes:60,day_count:days,title:'유럽 여행',summary:'사진 속 장소를 방문해요.',transport_overview:'기차와 도보 약 3시간',stops:Array.from({length:days*count},(_,index)=>({
    day:Math.floor(index/count)+1,time:`${10+index%count*2}:00`,type:'sight',name:`추천 장소 ${index}`,lat:51.5,lng:-0.07,
    description:'주변을 걸으며 풍경을 즐겨요.',transport_mode:'도보',transport_duration_minutes:20,
    ...(index===0?{source_place_index:0,name:paris.name}:index===count&&days>1?{source_place_index:1,name:london.name}:{}),
  }))};
}

test('normalizes global anchors, caller metadata and estimated transport without route geometry',()=>{
 const result=validateCourse(generated(),input);
 assert.deepEqual(result.places,input.places);
 assert.deepEqual(result.place,paris);
 assert.equal(result.origin,'파리');assert.equal(result.departure_time,'07:00');assert.equal(result.day_count,2);
 assert.equal(result.time_basis,'출발지 현지 시각 기준');assert.equal(result.requested_day_count,2);
 assert.equal(result.stops[0].name,paris.name);assert.equal(result.stops[0].address,paris.region);
 assert.equal(result.stops[0].lat,paris.lat);assert.equal(result.stops[0].lng,paris.lng);
 assert.equal(result.stops[3].lat,51.5);
 assert.match(result.stops[3].description,/AI 추정/);
 assert.ok(result.stops.slice(0,-1).every(stop=>stop.transport_to_next?.includes('AI 예상 · 실제 운행시간 미확인')));
 assert.equal(result.stops.at(-1)?.transport_to_next,undefined);
 assert.equal(result.route,undefined);CourseSchema.parse(result);
});

test('requires all photo locations and rejects substituted or out-of-range anchor references',()=>{
 const missing=generated();delete missing.stops[3].source_place_index;
 assert.throws(()=>validateCourse(missing,input),/모든 장소/);
 const substituted=generated();substituted.stops[3].name='빅벤';
 assert.throws(()=>validateCourse(substituted,input),/이름/);
 const unknown=generated();unknown.stops[3].source_place_index=3;
 assert.throws(()=>validateCourse(unknown,input),/선택하지 않은/);
});

test('requires every day, day bounds, and strict chronology across day transitions',()=>{
 const missingDay=generated();missingDay.stops=missingDay.stops.slice(0,3);
 assert.throws(()=>validateCourse(missingDay,input));
 const absentMiddleDay=generated(3);absentMiddleDay.stops=absentMiddleDay.stops.filter(stop=>stop.day!==2);
 assert.throws(()=>validateCourse(absentMiddleDay,{...input,dayCount:3}),/매일/);
 const outside=generated();outside.stops[5].day=3;
 assert.throws(()=>validateCourse(outside,input),/기간/);
 const backwards=generated();backwards.stops[3].day=1;
 assert.throws(()=>validateCourse(backwards,input),/오름차순/);
 const sameTime=generated();sameTime.stops[1].time=sameTime.stops[0].time;
 assert.throws(()=>validateCourse(sameTime,input),/오름차순/);
 const nextDay=generated();nextDay.stops[3].time='00:00';
 assert.doesNotThrow(()=>validateCourse(nextDay,input));
});

test('rejects predeparture arrival without rewriting planned arrival to the departure time',()=>{
 assert.throws(()=>validateCourse(generated(),{...input,departureTime:'10:01'}),/출발 시간/);
 const result=validateCourse(generated(),input);
 assert.equal(result.stops[0].time,'10:00');assert.notEqual(result.stops[0].time,result.departure_time);
 assert.doesNotThrow(()=>validateCourse(generated(),{...input,departureTime:'09:00'}));
});

test('requires bounded nonnegative transport estimates for every adjacent leg',()=>{
 const missingDuration=generated();delete missingDuration.stops[0].transport_duration_minutes;
 assert.throws(()=>validateCourse(missingDuration,input),/소요시간/);
 const missingMode=generated();missingMode.stops[0].transport_mode=' ';
 assert.throws(()=>validateCourse(missingMode,input),/이동수단/);
 for(const value of [-1,20161,1.5,Infinity]){
  const invalid=generated();invalid.stops[0].transport_duration_minutes=value;
  assert.throws(()=>validateCourse(invalid,input));
 }
});

test('allows international activity ordering and seven-day plans while enforcing per-day budget',()=>{
 assert.doesNotThrow(()=>validateCourse(generated(1),{...input,places:[paris],dayCount:1}));
 const seven=validateCourse(generated(7),{...input,dayCount:7});
 assert.equal(seven.stops.length,21);assert.equal(seven.stops.at(-1)?.day,7);
 const tooShort=generated(1);tooShort.stops.pop();
 assert.throws(()=>validateCourse(tooShort,{...input,places:[paris],dayCount:1}),/5~7/);
 const fourInDay=generated();fourInDay.stops.splice(2,0,{...fourInDay.stops[1],time:'13:00'});
 assert.doesNotThrow(()=>validateCourse(fourInDay,input));
 const fourteen=validateCourse({...generated(14),extension_reason:'국제 이동과 휴식을 위해 기간을 늘렸어요.'},input);
 assert.equal(fourteen.day_count,14);assert.equal(fourteen.stops.length,28);
 const oversized=generated(14);oversized.stops.push({...oversized.stops[27],time:'23:00'});
 assert.equal(GeneratedCourseSchema.safeParse(oversized).success,false);
});

test('input accepts the previous single-place contract while bounding photos and days',()=>{
 const legacy=CourseInputSchema.parse({place:paris,origin:'  서울  ',departureTime:'07:00'});
 assert.deepEqual(legacy.places,[paris]);assert.equal(legacy.origin,'서울');assert.equal(legacy.dayCount,1);
 for(const places of [[],Array.from({length:6},()=>paris)])assert.equal(CourseInputSchema.safeParse({...input,places}).success,false);
 for(const dayCount of [0,8,1.5,'2'])assert.equal(CourseInputSchema.safeParse({...input,dayCount}).success,false);
});

test('provider grammar stays simple while local validation still rejects invalid times and oversized plans',()=>{
 const badTime=generated();badTime.stops[0].time='25:00';
 assert.equal(CourseGenerationSchema.safeParse(badTime).success,true);
 assert.throws(()=>validateCourse(badTime,input));
 const tooMany=generated(14);tooMany.stops.push({...tooMany.stops[27],time:'23:00'});
 assert.equal(CourseGenerationSchema.safeParse(tooMany).success,true);
 assert.throws(()=>validateCourse(tooMany,input));
});

test('prompt carries all global places, day count, unified clock and compact estimate instructions',()=>{
 const prompt=coursePrompt(input);
 assert.ok(prompt.includes(paris.name)&&prompt.includes(london.name));
 assert.match(prompt,/최소 기간은 2일/);assert.match(prompt,/출발지 현지 시각 기준/);
 assert.match(prompt,/출발 시간을 목적지 도착 시간으로 그대로 복사하지/);
 assert.match(prompt,/국제 이동/);assert.match(prompt,/60자 이하/);
});
test('request limit counts UTF-8 bytes, including streamed bodies without Content-Length', async () => {
  const request=new Request('http://localhost/api/course',{method:'POST',body:'가'.repeat(12000)});
  await assert.rejects(readCourseBody(request,new AbortController().signal),CourseInputTooLargeError);
  const boundary=new Request('http://localhost/api/course',{method:'POST',body:'a'.repeat(32000)});
  assert.equal((await readCourseBody(boundary,new AbortController().signal)).length,32000);
});

test('oversized Content-Length is rejected without reading the stream', async () => {
  let read=false;
  const body=new ReadableStream<Uint8Array>({pull(){read=true;}},{highWaterMark:0});
  const request=new Request('http://localhost/api/course',{method:'POST',body,duplex:'half',headers:{'content-length':'32001'}} as RequestInit);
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

test('automatically extended days preserve requested minimum and require a clear explanation',()=>{
 const extended={...generated(3),extension_reason:'국가 간 이동과 두 명소의 충분한 체류를 위해 3일을 권장해요.'};
 const result=validateCourse(extended,{...input,dayCount:1});
 assert.equal(result.requested_day_count,1);assert.equal(result.day_count,3);
 assert.equal(result.extension_reason,extended.extension_reason);
 assert.equal(result.stops.length,9);
 assert.throws(()=>validateCourse(generated(3),{...input,dayCount:1}),/늘린 이유/);
 assert.throws(()=>validateCourse({...extended,extension_reason:'  '},{...input,dayCount:1}),/늘린 이유/);
 assert.throws(()=>validateCourse(generated(1),input),/최소 여행 기간/);
 assert.equal(GeneratedCourseSchema.safeParse({...extended,day_count:15}).success,false);
});

test('rejects rushed visits and insufficient transit gaps on one continuous origin-clock timetable',()=>{
 const rushed=generated();rushed.stops[1].time='10:40';
 assert.throws(()=>validateCourse(rushed,input),/최소 30분/);
 const tightTravel=generated();tightTravel.stops[1].transport_duration_minutes=121;
 assert.throws(()=>validateCourse(tightTravel,input),/이동시간/);
 const enough=generated();enough.stops[1].time='10:50';
 assert.doesNotThrow(()=>validateCourse(enough,input));
 const overnight=generated();overnight.stops[2].transport_duration_minutes=600;
 assert.doesNotThrow(()=>validateCourse(overnight,input));
});

test('first arrival must allow the structured origin-to-first-stop travel duration',()=>{
 const tooEarly=generated();tooEarly.initial_transport_duration_minutes=840;tooEarly.stops[0].time='07:01';
 assert.throws(()=>validateCourse(tooEarly,{...input,origin:'서울'}),/첫 구간/);
});

test('overnight departure can occupy a single transport-only first day before foreign visits',()=>{
 const plan=generated(3);plan.origin_departure=true;plan.initial_transport_duration_minutes=0;plan.extension_reason='야간 국제 이동을 위해 하루를 추가했어요.';
 plan.stops=[
  {...plan.stops[0],day:1,time:'22:00',type:'transport',name:'서울 출발',source_place_index:undefined,transport_mode:'항공',transport_duration_minutes:840},
  {...plan.stops[0],day:2,time:'14:00'},
  {...plan.stops[1],day:2,time:'16:00'},
  {...plan.stops[3],day:3,time:'10:00'},
  {...plan.stops[4],day:3,time:'12:00'},
 ];
 const result=validateCourse(plan,{...input,origin:'서울',departureTime:'22:00'});
 assert.equal(result.initial_transport_duration_minutes,0);
 assert.equal(result.stops[0].day,1);assert.equal(result.stops[1].day,2);
 assert.equal(result.stops[0].transport_duration_minutes,840);
 assert.equal(result.planning_source,'llm');
});

test('domestic POIs require actual Kakao candidates and inherit authoritative coordinates',()=>{
 const plan=generated(1);
 const candidates=plan.stops.slice(1).map((stop,index)=>({id:`id${index}`,name:stop.name,address:`검색 주소${index}`,lat:35+index/100,lng:129,type:'sight' as const,category:'명소',distance:100}));
 for(let index=1;index<plan.stops.length;index++)plan.stops[index].candidate_id=candidates[index-1].id;
 plan.origin_departure=true;plan.stops.unshift({...plan.stops[0],type:'transport',source_place_index:undefined,name:'출발',time:'07:00'});
 const origin={name:'카카오 AI 캠퍼스',address:'경기 용인시',lat:37.351789,lng:127.071753};
 const domesticInput={...input,places:[paris],dayCount:1};
 const result=validateCourse(plan,domesticInput,{planningSource:'kakao',candidates,origin});
 assert.deepEqual(result.stops[2].place_reference,{provider:'kakao_local',id:'id0',category:'명소'});
 assert.equal(result.stops[0].place_reference,undefined);
 assert.equal(result.stops[2].address,'검색 주소0');assert.equal(result.stops[2].lat,35);
 assert.match(result.stops[2].description,/카카오 검색/);assert.equal(result.planning_source,'kakao');
 const invented=structuredClone(plan);invented.stops[2].name='검색에 없는 식당';
 assert.throws(()=>validateCourse(invented,domesticInput,{planningSource:'kakao',candidates,origin}),/검색 후보/);
 const wrongId=structuredClone(plan);wrongId.stops[2].candidate_id='missing';
 assert.throws(()=>validateCourse(wrongId,domesticInput,{planningSource:'kakao',candidates,origin}),/검색 후보/);
});

test('actual driving delays shift following visits, extend days and reject overflow beyond fourteen days',()=>{
 const base=validateCourse(generated(1),{...input,places:[paris],dayCount:1});
 base.stops[0].transport_duration_minutes=900;
 const adjusted=fitCourseToTravelTimes(base);
 assert.equal(adjusted.stops[0].time,'10:00');assert.equal(adjusted.stops[1].day,2);assert.equal(adjusted.stops[1].time,'01:30');
 assert.equal(adjusted.day_count,2);assert.match(adjusted.extension_reason!,/이동시간/);
 assert.deepEqual(adjusted.places,base.places);
 const overflow=structuredClone(base);overflow.stops[0].day=14;overflow.stops[0].time='23:00';
 assert.throws(()=>fitCourseToTravelTimes(overflow),/14일/);
});

test('flagged origin departure is canonicalized before chronology and duration validation',()=>{
 const plan=generated(1);plan.origin_departure=true;plan.initial_transport_duration_minutes=900;
 plan.stops[0]={...plan.stops[0],type:'transport',source_place_index:undefined,name:'파리 출발',day:2,time:'23:59',transport_duration_minutes:60};
 plan.stops[1]={...plan.stops[1],name:paris.name,source_place_index:0};
 const result=validateCourse(plan,{...input,places:[paris],origin:'프랑스 파리',dayCount:1});
 assert.equal(result.origin_departure,true);assert.equal(result.initial_transport_duration_minutes,0);
 assert.equal(result.stops[0].day,1);assert.equal(result.stops[0].time,'07:00');assert.equal(result.stops[0].name,'프랑스 파리 출발');
 assert.equal(result.stops[1].source_place_index,0);
 const impossible=structuredClone(plan);impossible.stops[0].transport_duration_minutes=600;
 assert.throws(()=>validateCourse(impossible,{...input,places:[paris],dayCount:1}),/이동시간/);
 const substituted=generated(1);substituted.origin_departure=true;substituted.stops[0].type='transport';
 assert.throws(()=>validateCourse(substituted,{...input,places:[paris],dayCount:1}),/사진 장소를 대신/);
});

test('multi-day activity count remains capped at seven per day and missing days remain invalid',()=>{
 const plan=generated();
 plan.stops=Array.from({length:8},(_,index)=>({...plan.stops[1],day:1,time:`${10+index}:00`,...(index===0?{name:paris.name,source_place_index:0}:{})})).concat(plan.stops.slice(3));
 assert.throws(()=>validateCourse(plan,input),/1~7/);
});

test('domestic first departure uses resolved origin and defers bad AI timing until actual route lookup',()=>{
 const plan=generated(1);plan.origin_departure=true;plan.stops[0]={...plan.stops[0],type:'transport',name:'부산으로 잘못 추정한 출발지',source_place_index:undefined,lat:35.1,lng:129.1,time:'07:00',transport_mode:'택시',transport_duration_minutes:1440};
 plan.stops[1]={...plan.stops[1],name:paris.name,source_place_index:0};
 plan.stops.slice(2).forEach(stop=>{stop.type='transport';});
 const origin={name:'카카오 AI 캠퍼스',address:'경기 용인시 수지구 호수로96번길7',lat:37.35178948947869,lng:127.07175288086619};
 const result=validateCourse(plan,{...input,places:[paris],dayCount:1,pace:'balanced'},{planningSource:'kakao',origin});
 assert.equal(result.stops[0].lat,origin.lat);assert.equal(result.stops[0].lng,origin.lng);assert.equal(result.stops[0].address,origin.address);
 assert.equal(result.stops[0].name,'카카오 AI 캠퍼스 출발');assert.match(result.stops[0].description,/확인한 출발지/);
 assert.equal(result.stops[1].day,1);assert.equal(result.stops[1].time,'12:00');assert.equal(result.day_count,1);
 assert.equal(result.stops[0].transport_mode,'택시');assert.doesNotMatch(result.transport_overview,/첫 구간 약 0분/);
 assert.throws(()=>validateCourse({...plan,origin_departure:false},{...input,places:[paris],dayCount:1},{planningSource:'kakao',origin}),/출발지/);
 assert.throws(()=>validateCourse(plan,{...input,places:[paris],dayCount:1},{planningSource:'kakao'}),/출발지/);
});

test('verified non-attraction domestic visits reject souvenir suggestions',()=>{
 const plan=generated(1);plan.origin_departure=true;plan.stops[0].type='transport';delete plan.stops[0].source_place_index;plan.stops[2].type='souvenir';
 const origin={name:'사무실',address:'대한민국 서울',lat:37.5,lng:127};
 assert.throws(()=>validateCourse(plan,{...input,places:[paris],dayCount:1},{planningSource:'kakao',origin,allowSouvenirs:false}),/기념품/);
});

test('verified photo anchors retain provider IDs and canonical coordinates without an AI-location label',()=>{
 const plan=generated(1);plan.origin_departure=true;
 plan.stops.unshift({...plan.stops[0],source_place_index:undefined,type:'transport',name:'출발',time:'07:00'});
 plan.stops.slice(2).forEach(stop=>{stop.type='transport';});
 const origin={name:'출발지',address:'대한민국 서울',lat:37.5,lng:127};
 const reference={provider:'kakao_local' as const,id:'verified-anchor-1',category:'여행 > 관광명소'};
 const result=validateCourse(plan,{...input,places:[paris],dayCount:1},{planningSource:'kakao',origin,anchorReferences:[reference]});
 assert.deepEqual(result.stops[1].place_reference,reference);assert.equal(result.stops[1].name,paris.name);
 assert.equal(result.stops[1].lat,paris.lat);assert.equal(result.stops[1].lng,paris.lng);
 assert.match(result.stops[1].description,/카카오로 확인한 방문 장소/);assert.doesNotMatch(result.stops[1].description,/AI 추정/);
 const unverified=validateCourse(generated(1),{...input,places:[paris],dayCount:1},{planningSource:'llm',anchorReferences:[reference]});
 assert.equal(unverified.stops[0].place_reference,undefined);assert.match(unverified.stops[0].description,/AI 추정/);
});
