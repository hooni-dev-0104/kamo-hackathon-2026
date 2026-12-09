import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import {applyDurationLimit,CourseInputSchema,coursePrompt,fitCourseToTravelTimes,FixedDurationError,validateCourse,type CourseInput,type GeneratedCourse} from '../lib/course';
import {CourseSchema} from '../lib/types';
import {enrichDirections} from '../lib/directions';
import {POST} from '../app/api/course/route';

const places=Array.from({length:3},(_,index)=>({name:`우선 방문지 ${index+1}`,region:'프랑스 파리',country_code:'FR',lat:48.85+index*.01,lng:2.3+index*.01,confidence:1,reason:'사용자 선택'}));
const input:CourseInput={places,origin:'파리',departureTime:'09:00',dayCount:1,durationMode:'fixed',pace:'packed',photo_place_indices:[0,0,1,2]};
function generated(indices=[0,1,2]):GeneratedCourse {
 return {origin_departure:false,initial_transport_duration_minutes:0,day_count:1,title:'우선순위 여행',summary:'방문 일정',transport_overview:'도보 예상',stops:indices.map((source_place_index,index)=>({day:1,time:`${10+index}:00`,type:'sight',name:places[source_place_index].name,lat:places[source_place_index].lat,lng:places[source_place_index].lng,source_place_index,description:'방문',transport_mode:'도보',transport_duration_minutes:10}))};
}
function key(t:TestContext){const original=process.env.KAKAO_REST_KEY;process.env.KAKAO_REST_KEY='test-key';t.after(()=>{if(original===undefined)delete process.env.KAKAO_REST_KEY;else process.env.KAKAO_REST_KEY=original;});}

test('fixed plans retain the priority prefix and derive explicit skipped places while preserving duplicated photo mapping',()=>{
 const plan=generated([0,1]);const result=validateCourse(plan,input);
 assert.equal(result.duration_mode,'fixed');assert.equal(result.day_count,1);assert.equal(result.requested_day_count,1);
 assert.deepEqual(result.places,places);assert.deepEqual(result.photo_place_indices,[0,0,1,2]);
 assert.deepEqual(result.stops.map(stop=>stop.source_place_index),[0,1]);
 assert.equal(result.skipped_places?.length,1);assert.equal(result.skipped_places?.[0].source_place_index,2);assert.equal(result.skipped_places?.[0].name,places[2].name);
 assert.match(result.skipped_places![0].reason,/고정한 1일/);assert.equal(result.extension_reason,undefined);
});

test('explicit priority modes reject out-of-order and skipped higher priority anchors',()=>{
 for(const indices of [[1,0],[0,2],[0,1,0]])assert.throws(()=>validateCourse(generated(indices),input),/우선순위/);
 assert.throws(()=>validateCourse(generated([1,0]),{...input,durationMode:'extend'}),/우선순위/);
});

test('fixed mode supports one visited stop and legacy/extend input contracts remain compatible',()=>{
 const result=validateCourse(generated([0]),input);assert.equal(result.stops.length,1);assert.equal(CourseSchema.safeParse(result).success,true);
 assert.deepEqual(result.skipped_places?.map(place=>place.source_place_index),[1,2]);
 assert.equal(CourseInputSchema.parse({...input,durationMode:undefined}).durationMode,undefined);
 assert.equal(CourseInputSchema.safeParse({...input,durationMode:'short'}).success,false);
 assert.throws(()=>validateCourse(generated([0]),{...input,durationMode:'extend'}),/최소 4개|5~7/);
 const legacy=generated([2,1,0,0,0]);
 assert.doesNotThrow(()=>validateCourse(legacy,{...input,durationMode:undefined,photo_place_indices:undefined}));
});

test('visit completion beyond the fixed deadline removes the low-priority tail and cleans outgoing metadata',()=>{
 const plan=generated();plan.stops[0].time='19:00';plan.stops[1].time='20:30';plan.stops[2].time='20:50';
 const result=validateCourse(plan,{...input,pace:'balanced'});
 assert.deepEqual(result.stops.map(stop=>stop.source_place_index),[0]);assert.equal(result.day_count,1);
 assert.deepEqual(result.skipped_places?.map(place=>place.source_place_index),[1,2]);
 const late=structuredClone(result);late.stops.push({...result.stops[0],day:2,time:'09:00',source_place_index:1,name:places[1].name});
 late.stops[0].transport_mode='택시';late.stops[0].transport_duration_minutes=90;late.stops[0].transport_to_next='삭제될 구간';late.stops[0].transport_route_status='available';
 late.stops[0].transport_evidence={source:'kakao_directions',mode:'car',duration_minutes:90,distance_meters:10000,checked_at:'2026-12-09T00:00:00.000Z'};late.route=[{lat:48,lng:2},{lat:49,lng:3}];
 const cut=applyDurationLimit(late);
 for(const field of ['transport_mode','transport_duration_minutes','transport_to_next','transport_route_status','transport_evidence'] as const)assert.equal(cut.stops.at(-1)?.[field],undefined);
 assert.equal(cut.route,undefined);
 const finalEnd={...result,pace:undefined,stops:[{...result.stops[0],time:'23:45',visit_duration_minutes:30}]};
 assert.throws(()=>applyDurationLimit(finalEnd),FixedDurationError);
});

test('highest priority must fit and never silently becomes an empty or lower-priority plan',()=>{
 const plan=generated([0]);plan.initial_transport_duration_minutes=2000;
 assert.throws(()=>validateCourse(plan,input),FixedDurationError);
 const noAnchor=generated([0]);delete noAnchor.stops[0].source_place_index;noAnchor.stops[0].name='선택하지 않은 일반 장소';
 assert.throws(()=>validateCourse(noAnchor,input),FixedDurationError);
});

test('actual longer car travel is cut only after routing and retains the highest-priority prefix',async t=>{
 key(t);const origin={name:'출발',address:'출발 주소',lat:37.5,lng:127};
 const plan=generated();plan.origin_departure=true;plan.stops.forEach(stop=>{stop.transport_mode='택시';});
 plan.stops.unshift({...plan.stops[0],type:'transport',name:'출발',source_place_index:undefined,time:'09:00'});
 const pending=validateCourse(plan,input,{planningSource:'kakao',origin});assert.equal(pending.stops.length,4);
 t.mock.method(globalThis,'fetch',async(url:string|URL|Request)=>{
  const isFirst=new URL(String(url)).searchParams.get('origin')===`${origin.lng},${origin.lat}`;
  return Response.json({routes:[{result_code:0,summary:{duration:(isFirst?30:840)*60,distance:1000},sections:[{roads:[{vertexes:[127,37.5,127.1,37.6]}]}]}]});
 });
 const result=fitCourseToTravelTimes(await enrichDirections(pending));
 assert.deepEqual(result.stops.filter(stop=>stop.source_place_index!==undefined).map(stop=>stop.source_place_index),[0]);
 assert.deepEqual(result.skipped_places?.map(place=>place.source_place_index),[1,2]);assert.equal(result.day_count,1);assert.equal(result.route,undefined);
 assert.equal(result.stops.at(-1)?.transport_evidence,undefined);
});

test('fixed three-day cap is not mistaken for a minimum by shorter-car reflow',async t=>{
 key(t);t.mock.method(globalThis,'fetch',async()=>Response.json({routes:[{result_code:0,summary:{duration:1800,distance:1000},sections:[{roads:[{vertexes:[127,37.5,127.1,37.6]}]}]}]}));
 const plan=generated([0]);plan.origin_departure=true;plan.stops.unshift({...plan.stops[0],type:'transport',name:'출발',source_place_index:undefined,time:'09:00',transport_mode:'택시',transport_duration_minutes:50});
 const pending=validateCourse(plan,{...input,dayCount:3},{planningSource:'kakao',origin:{name:'출발',address:'주소',lat:37.5,lng:127}});
 const result=fitCourseToTravelTimes(await enrichDirections(pending));
 assert.equal(result.requested_day_count,3);assert.equal(result.day_count,1);assert.ok(result.stops.every(stop=>stop.day===1));
});

test('fixed unreachable error survives the model wrapper and produces 422 instead of sample data',async t=>{
 const keys=['AI_PROVIDER','GEMINI_API_KEY','GEMINI_MODEL','FALLBACK_API_KEY'];const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 Object.assign(process.env,{AI_PROVIDER:'gemini',GEMINI_API_KEY:'test',GEMINI_MODEL:'test'});delete process.env.FALLBACK_API_KEY;
 t.after(()=>{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
 const plan=generated([0]);plan.initial_transport_duration_minutes=2000;
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(plan)}]}}]}));
 const response=await POST(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify(input)}));const result=await response.json();
 assert.equal(response.status,422);assert.equal(result.code,'priority_unreachable');assert.match(result.error,/최우선 장소/);assert.equal(result.isDemo,undefined);assert.equal(fetch.mock.callCount(),1);
});

test('fixed prompt authorizes only low-priority-tail omissions and does not request extension',()=>{
 const prompt=coursePrompt(input);assert.match(prompt,/최대 1일로 고정/);assert.match(prompt,/낮은 우선순위의 마지막 장소들만 제외/);
 assert.doesNotMatch(prompt,/사진 장소를 빠뜨리지 마세요/);
});

test('untagged selected names cannot bypass priority in fixed or explicit extend modes',()=>{
 for(const durationMode of ['fixed','extend'] as const){
  const plan=generated([1,0,1,2]);delete plan.stops[0].source_place_index;plan.stops[0].name=places[1].name.replace(/\s/g,'');
  plan.stops.push({...plan.stops[3],name:'다른 방문지',source_place_index:undefined,time:'14:00'});
  assert.throws(()=>validateCourse(plan,{...input,durationMode}),/source_place_index/);
 }
 const englishPlaces=[{...places[0],name:'Eiffel Tower'},{...places[1],name:'Louvre Museum'}];
 const english=generated([0]);english.stops.unshift({...english.stops[0],name:'  lOuVrE\tMuseum ',source_place_index:undefined,time:'09:30'});english.stops[1].name='Eiffel Tower';
 assert.throws(()=>validateCourse(english,{...input,places:englishPlaces,photo_place_indices:undefined}),/source_place_index/);
});

test('an untagged domestic candidate sharing a verified selected-place ID must be marked as an anchor',()=>{
 const plan=generated([0]);plan.origin_departure=true;
 plan.stops.unshift({...plan.stops[0],name:'선택 장소의 다른 표기',source_place_index:undefined,candidate_id:'selected-1',time:'09:30'});
 plan.stops.unshift({...plan.stops[0],name:'출발',type:'transport',candidate_id:undefined,source_place_index:undefined,time:'09:00'});
 assert.throws(()=>validateCourse(plan,input,{planningSource:'kakao',origin:{name:'출발',address:'서울',lat:37.5,lng:127},anchorReferences:[undefined,{provider:'kakao_local',id:'selected-1',category:'명소'}],candidates:[{id:'selected-1',name:'선택 장소의 다른 표기',address:'주소',lat:places[1].lat,lng:places[1].lng,type:'sight',category:'명소',distance:10}]}),/source_place_index/);
});

test('coordinate overlap alone does not turn a different shop into the selected photo anchor',()=>{
 const plan=generated([0]);plan.stops.push({...plan.stops[0],name:'별도 카페',type:'cafe',source_place_index:undefined,time:'11:00'});
 const result=validateCourse(plan,input);
 assert.equal(result.stops[1].name,'별도 카페');assert.equal(result.stops[1].source_place_index,undefined);
 assert.deepEqual(result.skipped_places?.map(place=>place.source_place_index),[1,2]);
});
