import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { enrichDirections, isSingleDrivingMode } from '../lib/directions';
import { CourseSchema, type Course } from '../lib/types';

function course(mode:string|undefined='택시'):Course {
 return {title:'국내 일정',place:{name:'해운대',region:'부산',confidence:1,reason:'사진'},summary:'방문',transport_overview:'이동',stops:Array.from({length:5},(_,index)=>({
  time:`${10+index}:00`,type:'sight',name:`장소${index}`,address:'부산',lat:35.16+index*.001,lng:129.16+index*.001,description:'방문',transport_mode:mode,transport_duration_minutes:40,transport_to_next:`${mode??'이동'} AI 예상40분`,
 }))};
}
function response(vertexes=[129.16,35.16,129.161,35.161]){return Response.json({routes:[{result_code:0,summary:{duration:301,distance:1250},sections:[{roads:[{vertexes}]}]}]});}
function key(t:TestContext){const old=process.env.KAKAO_REST_KEY;process.env.KAKAO_REST_KEY='test-key';t.after(()=>{if(old===undefined)delete process.env.KAKAO_REST_KEY;else process.env.KAKAO_REST_KEY=old;});}

test('only explicit single car modes match, never transit or mixed modes',()=>{
 for(const mode of ['택시','자동차','자가용','렌터카','택시 이동','car','Taxi','by car','rental car'])assert.equal(isSingleDrivingMode(mode),true,mode);
 for(const mode of [undefined,'','도보','버스','기차','지하철','도보 + 택시','택시 또는 버스','car + walk','택시/도보','KTX + 택시'])assert.equal(isSingleDrivingMode(mode),false,mode);
});

test('car API minutes replace excessive AI estimates and no stale AI time is displayed',async t=>{
 key(t);const fetch=t.mock.method(globalThis,'fetch',async()=>response());
 const input=course();input.stops[0].transport_duration_minutes=600;input.stops[0].transport_to_next='택시 AI 예상600분';
 const result=await enrichDirections(input);
 assert.equal(fetch.mock.callCount(),4);assert.equal(result.stops[0].transport_duration_minutes,6);
 assert.match(result.stops[0].transport_to_next!,/6분/);assert.doesNotMatch(result.stops[0].transport_to_next!,/600/);
 assert.equal(result.stops[0].transport_evidence?.source,'kakao_directions');assert.equal(result.stops[0].transport_route_status,'available');
 assert.ok(result.route?.length);CourseSchema.parse(result);
});

test('walking, transit, mixed and legacy modes retain selected duration with no car requests or text',async t=>{
 key(t);const fetch=t.mock.method(globalThis,'fetch',async()=>response());
 for(const mode of ['도보','버스','지하철','도보 + 택시','KTX + 택시',undefined]){
  const input=course(mode);if(mode===undefined)input.stops.forEach(stop=>delete stop.transport_mode);
  const result=await enrichDirections(input);
  assert.equal(result.stops[0].transport_duration_minutes,40);assert.equal(result.stops[0].transport_to_next,input.stops[0].transport_to_next);
  assert.equal(result.stops[0].transport_evidence,undefined);assert.equal(result.route,undefined);
 }
 assert.equal(fetch.mock.callCount(),0);
});

test('failed long-distance car route does not invent a speed-based duration or verified geometry',async t=>{
 key(t);t.mock.method(globalThis,'fetch',async()=>new Response('',{status:503}));
 const input=course();input.stops[0].lat=37.351789;input.stops[0].lng=127.071753;input.stops[1].lat=35.097488;input.stops[1].lng=129.010608;
 const result=await enrichDirections(input);
 assert.equal(result.stops[0].transport_duration_minutes,40);assert.equal(result.stops[0].transport_evidence,undefined);
 assert.equal(result.stops[0].transport_route_status,'unavailable');assert.match(result.stops[0].transport_to_next!,/조회 실패/);
 assert.doesNotMatch(result.stops[0].transport_to_next!,/25km|직선거리/);assert.equal(result.route,undefined);
});

test('missing key and aborted signals preserve AI estimates without network calls',async t=>{
 key(t);delete process.env.KAKAO_REST_KEY;const fetch=t.mock.method(globalThis,'fetch',async()=>response());
 const missing=await enrichDirections(course());assert.equal(missing.stops[0].transport_duration_minutes,40);
 process.env.KAKAO_REST_KEY='test-key';const aborted=await enrichDirections(course(),AbortSignal.abort());
 assert.equal(aborted.stops[0].transport_route_status,'unavailable');assert.equal(fetch.mock.callCount(),0);
});

test('mixed or failed legs never produce a misleading connected car polyline',async t=>{
 key(t);let calls=0;t.mock.method(globalThis,'fetch',async()=>++calls===2?Response.json({routes:[{result_code:104}]}):response());
 const result=await enrichDirections(course());assert.equal(result.stops[0].transport_route_status,'available');assert.equal(result.stops[1].transport_route_status,'unavailable');assert.equal(result.route,undefined);
});

test('verified long routes respect the point limit and preserve endpoints',async t=>{
 key(t);t.mock.method(globalThis,'fetch',async()=>response(Array.from({length:15000},(_,index)=>index%2?35.16:129.16)));
 const input=course();const result=await enrichDirections(input);assert.ok(result.route!.length<=20000);
 for(const stop of input.stops)assert.ok(result.route!.some(point=>point.lat===stop.lat&&point.lng===stop.lng));CourseSchema.parse(result);
});

test('final domestic fitting uses authoritative car minutes before the pace can extend the plan',async t=>{
 key(t);t.mock.method(globalThis,'fetch',async()=>response());
 const {validateCourse,fitCourseToTravelTimes}=await import('../lib/course');
 const place={name:'방문지',region:'대한민국 서울',lat:37.51,lng:127,confidence:1,reason:'사진'};
 const origin={name:'출발지',address:'서울',lat:37.5,lng:127};
 const input={places:[place],origin:'출발지',departureTime:'09:00',dayCount:1,pace:'balanced' as const};
 const generated={origin_departure:true,initial_transport_duration_minutes:0,day_count:1,title:'방문',summary:'방문',transport_overview:'택시',stops:Array.from({length:5},(_,index)=>({day:1,time:`${String(9+index).padStart(2,'0')}:00`,type:index===1?'sight' as const:'transport' as const,name:index===1?place.name:`이동${index}`,lat:0,lng:0,description:'이동',transport_mode:'택시',transport_duration_minutes:1440,...(index===1?{source_place_index:0}:{})}))};
 const planned=validateCourse(generated,input,{planningSource:'kakao',origin});
 assert.equal(planned.day_count,1);assert.equal(planned.stops[1].time,'10:00');
 const result=fitCourseToTravelTimes(await enrichDirections(planned));
 assert.equal(result.stops[0].transport_duration_minutes,6);assert.equal(result.day_count,1);assert.equal(result.stops[1].time,'09:06');
 assert.deepEqual(result.stops.filter(stop=>stop.source_place_index!==undefined).map(stop=>stop.name),[place.name]);
});

function overnightCarPlan(requestedDays=1):Course {
 const plan=course('도보');plan.pace='balanced';plan.origin='출발지';plan.departure_time='09:00';plan.origin_departure=true;plan.initial_transport_duration_minutes=0;
 plan.requested_day_count=requestedDays;plan.day_count=2;plan.extension_reason='AI 자동차 이동 때문에 하루 추가';
 plan.stops=plan.stops.map((stop,index)=>({...stop,day:index===0?1:2,time:index===0?'09:00':`${String(8+index).padStart(2,'0')}:00`,type:index===0?'transport':stop.type,visit_duration_minutes:index===0?0:45,transport_mode:index===0?'택시':'도보',transport_duration_minutes:index===0?1440:10}));
 return plan;
}

test('verified shorter car travel removes an unnecessary overnight extension but preserves departure and requested minimum',async t=>{
 key(t);t.mock.method(globalThis,'fetch',async()=>Response.json({routes:[{result_code:0,summary:{duration:1800,distance:20000},sections:[{roads:[{vertexes:[127,37.5,127.1,37.6]}]}]}]}));
 const {fitCourseToTravelTimes}=await import('../lib/course');
 const one=fitCourseToTravelTimes(await enrichDirections(overnightCarPlan()));
 assert.equal(one.stops[0].day,1);assert.equal(one.stops[0].time,'09:00');assert.equal(one.stops[1].day,1);assert.equal(one.stops[1].time,'09:30');
 assert.equal(one.day_count,1);assert.equal(one.extension_reason,undefined);
 const two=fitCourseToTravelTimes(await enrichDirections(overnightCarPlan(2)));
 assert.equal(two.day_count,2);assert.equal(two.requested_day_count,2);assert.equal(two.extension_reason,undefined);assert.equal(two.stops.at(-1)?.day,2);assert.equal(two.stops.at(-1)?.time,'09:00');
});

test('reflow retains intentional nontravel gaps and never compresses noncar legs',async t=>{
 key(t);t.mock.method(globalThis,'fetch',async()=>response());
 const plan=course('버스');plan.requested_day_count=1;plan.day_count=1;plan.stops[0].transport_mode='택시';plan.stops[0].transport_duration_minutes=30;
 const result=await enrichDirections(plan);
 const minutes=(stop:Course['stops'][number])=>((stop.day??1)-1)*1440+Number(stop.time.slice(0,2))*60+Number(stop.time.slice(3));
 assert.equal(minutes(result.stops[1])-minutes(result.stops[0]),36); // API6 + original nontravel30.
 for(let index=1;index<result.stops.length-1;index++)assert.equal(minutes(result.stops[index+1])-minutes(result.stops[index]),60);
 assert.equal(result.stops[1].transport_duration_minutes,40);
});

test('reflow bounds reductions by actual car time plus visit floor even when AI schedule was inconsistent',async t=>{
 key(t);t.mock.method(globalThis,'fetch',async()=>response());
 const plan=course('도보');plan.pace='balanced';plan.stops[0].transport_mode='택시';plan.stops[0].transport_duration_minutes=1440;plan.stops[0].source_place_index=0;
 const result=await enrichDirections(plan);
 assert.equal(result.stops[0].time,'10:00');assert.equal(result.stops[1].time,'10:51'); // 45min visit + verified6min.
});
