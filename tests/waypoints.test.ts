import assert from 'node:assert/strict';
import test,{type TestContext} from 'node:test';
import {CourseInputSchema,fitCourseToTravelTimes,validateCourse,WaypointsUnreachableError,type CourseInput,type GeneratedCourse} from '../lib/course';
import {CourseStopSchema} from '../lib/types';
import {enrichDirections} from '../lib/directions';
import {POST} from '../app/api/course/route';

const photos=[{name:'에펠탑',region:'프랑스 파리',country_code:'FR',lat:48.8584,lng:2.2945,confidence:1,reason:'사진'},{name:'루브르 박물관',region:'프랑스 파리',country_code:'FR',lat:48.86,lng:2.34,confidence:1,reason:'사진'}];
const waypoint={name:'카페 드 플로르',region:'프랑스 파리',country_code:'FR',lat:48.854,lng:2.332,confidence:1,reason:'텍스트 입력'};
const input:CourseInput={places:photos,waypoints:[waypoint],origin:'파리',departureTime:'09:00',dayCount:1,durationMode:'fixed',pace:'packed',photo_place_indices:[0,1]};
function plan():GeneratedCourse {
 return {origin_departure:false,initial_transport_duration_minutes:0,day_count:1,title:'경유지 포함 일정',summary:'방문',transport_overview:'도보',stops:[
  {day:1,time:'10:00',type:'sight',name:photos[0].name,lat:0,lng:0,source_place_index:0,description:'명소 방문',transport_mode:'도보',transport_duration_minutes:10},
  {day:1,time:'11:00',type:'cafe',name:waypoint.name,lat:0,lng:0,source_waypoint_index:0,description:'카페 경유',transport_mode:'도보',transport_duration_minutes:10},
  {day:1,time:'12:00',type:'sight',name:photos[1].name,lat:0,lng:0,source_place_index:1,description:'박물관 방문'},
 ]};
}
function env(t:TestContext,values:Record<string,string|undefined>){const previous=Object.fromEntries(Object.keys(values).map(key=>[key,process.env[key]]));for(const[key,value]of Object.entries(values)){if(value===undefined)delete process.env[key];else process.env[key]=value;}t.after(()=>{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});}

test('text waypoints stay separate from photo priority, preserve coordinates and receive anchor dwell',()=>{
 const result=validateCourse(plan(),input);assert.deepEqual(result.waypoints,[waypoint]);assert.deepEqual(result.places,photos);assert.deepEqual(result.photo_place_indices,[0,1]);
 assert.equal(result.stops[1].source_waypoint_index,0);assert.equal(result.stops[1].source_place_index,undefined);
 assert.equal(result.stops[1].name,waypoint.name);assert.equal(result.stops[1].lat,waypoint.lat);assert.equal(result.stops[1].lng,waypoint.lng);
 assert.equal(result.stops[1].visit_duration_minutes,30);assert.deepEqual(result.skipped_places,[]);
});

test('all waypoints are mandatory and may interleave in a different order without changing photo priority',()=>{
 const extra={...waypoint,name:'오페라 가르니에'};const generated=plan();
 generated.stops.splice(1,0,{...generated.stops[1],name:extra.name,source_waypoint_index:1,time:'10:45'});
 generated.stops[2].time='11:30';generated.stops[3].time='12:30';
 const result=validateCourse(generated,{...input,waypoints:[waypoint,extra]});assert.deepEqual(result.stops.filter(stop=>stop.source_waypoint_index!==undefined).map(stop=>stop.source_waypoint_index),[1,0]);
 const missing=plan();missing.stops.splice(1,1);assert.throws(()=>validateCourse(missing,input),WaypointsUnreachableError);
});

test('wrong, dual and untagged waypoint references cannot evade mandatory visitation',()=>{
 const wrong=plan();wrong.stops[1].name='다른 카페';assert.throws(()=>validateCourse(wrong,input),/경유지 이름/);
 const unknown=plan();unknown.stops[1].source_waypoint_index=2;assert.throws(()=>validateCourse(unknown,input),/요청하지 않은/);
 const dual=plan();dual.stops[1].source_place_index=0;assert.throws(()=>validateCourse(dual,input),/함께 지정/);
 assert.equal(CourseStopSchema.safeParse({...validateCourse(plan(),input).stops[1],source_place_index:0}).success,false);
 const untagged=plan();delete untagged.stops[1].source_waypoint_index;untagged.stops[1].name='카페드플로르';assert.throws(()=>validateCourse(untagged,input),/source_waypoint_index/);
 const origin=plan();origin.origin_departure=true;origin.stops[0]={...origin.stops[1],type:'transport',time:'09:00'};assert.throws(()=>validateCourse(origin,input),/출발지 이동/);
});

test('waypoint duplicate policy uses normalized name and region, never only overlapping coordinates',()=>{
 assert.equal(CourseInputSchema.safeParse({...input,waypoints:[{...photos[0],name:' 에 펠 탑 '}]}).success,false);
 assert.equal(CourseInputSchema.safeParse({...input,waypoints:[waypoint,{...waypoint,name:'카페드플로르'}]}).success,false);
 assert.equal(CourseInputSchema.safeParse({...input,waypoints:Array.from({length:4},(_,index)=>({...waypoint,name:`경유지${index}`}))}).success,false);
 assert.equal(CourseInputSchema.safeParse({...input,waypoints:[{...waypoint,lat:photos[0].lat,lng:photos[0].lng}]}).success,true);
 assert.equal(CourseInputSchema.safeParse({...input,places:Array.from({length:5},(_,index)=>({...photos[0],name:`사진${index}`})),photo_place_indices:undefined}).success,false);
});

test('domestic waypoint references remain independently indexed and source-label verified locations',()=>{
 const generated=plan();generated.origin_departure=true;generated.stops.unshift({...generated.stops[0],source_place_index:undefined,type:'transport',name:'출발',time:'09:00'});
 const photoRefs=photos.map((_,index)=>({provider:'kakao_local' as const,id:`photo-${index}`,category:'관광명소'}));const waypointRefs=[{provider:'kakao_local' as const,id:'waypoint-0',category:'카페'}];
 const context={planningSource:'kakao' as const,origin:{name:'출발',address:'서울',lat:37.5,lng:127},anchorReferences:photoRefs,waypointReferences:waypointRefs};
 const result=validateCourse(generated,input,context);assert.deepEqual(result.stops[2].place_reference,waypointRefs[0]);assert.deepEqual(result.stops[1].place_reference,photoRefs[0]);assert.match(result.stops[2].description,/카카오로 확인한 방문 장소/);
 const alias=structuredClone(generated);delete alias.stops[2].source_waypoint_index;alias.stops[2].name='별칭';alias.stops[2].candidate_id='waypoint-0';assert.throws(()=>validateCourse(alias,input,context),/source_waypoint_index/);
});

test('fixed actual car delays cannot silently remove a required waypoint',async t=>{
 env(t,{KAKAO_REST_KEY:'test-key'});const origin={name:'출발',address:'서울',lat:37.5,lng:127};const generated=plan();generated.origin_departure=true;
 generated.stops.forEach(stop=>{stop.transport_mode='택시';});generated.stops.unshift({...generated.stops[0],source_place_index:undefined,type:'transport',name:'출발',time:'09:00'});
 const pending=validateCourse(generated,input,{planningSource:'kakao',origin});
 t.mock.method(globalThis,'fetch',async(url:string|URL|Request)=>{const first=new URL(String(url)).searchParams.get('origin')===`${origin.lng},${origin.lat}`;return Response.json({routes:[{result_code:0,summary:{duration:(first?30:840)*60,distance:1000},sections:[{roads:[{vertexes:[127,37.5,127.1,37.6]}]}]}]});});
 const routed=await enrichDirections(pending);assert.throws(()=>fitCourseToTravelTimes(routed),WaypointsUnreachableError);
});

test('shorter driving reflow preserves the minimum dwell of a transport-typed waypoint',async t=>{
 env(t,{KAKAO_REST_KEY:'test-key'});const result=validateCourse(plan(),input);result.stops[1].type='transport';result.stops[1].transport_mode='택시';result.stops[1].transport_duration_minutes=1440;delete result.stops[1].visit_duration_minutes;
 t.mock.method(globalThis,'fetch',async()=>Response.json({routes:[{result_code:0,summary:{duration:360,distance:1000},sections:[{roads:[{vertexes:[127,37.5,127.1,37.6]}]}]}]}));
 const routed=await enrichDirections(result);assert.equal(routed.stops[2].time,'11:36');
 const fitted=fitCourseToTravelTimes(routed);assert.equal(fitted.stops[1].visit_duration_minutes,30);
});

test('photo and waypoint scope mixing is blocked before providers and raw duplicates return clear input errors',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new Error('No provider expected');});
 const mixed=await POST(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({...input,waypoints:[{...waypoint,region:'대한민국 서울',country_code:'KR',lat:37.5,lng:127}]})}));
 assert.equal(mixed.status,400);assert.match((await mixed.json()).error,/국내와 해외.*경유지/);
 const duplicate=await POST(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({...input,waypoints:[photos[0]]})}));assert.equal(duplicate.status,400);assert.match((await duplicate.json()).error,/중복/);assert.equal(fetch.mock.callCount(),0);
});

test('waypoint deadline error survives the provider wrapper and returns 422 rather than a sample',async t=>{
 env(t,{AI_PROVIDER:'gemini',GEMINI_API_KEY:'test',GEMINI_MODEL:'test',FALLBACK_API_KEY:undefined});
 const generated=plan();generated.stops[1].time='20:50';generated.stops[2].time='21:50';
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(generated)}]}}]}));
 const response=await POST(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify(input)}));const result=await response.json();assert.equal(response.status,422);assert.equal(result.code,'waypoint_unreachable');assert.equal(result.isDemo,undefined);assert.equal(fetch.mock.callCount(),1);
});

test('domestic route verifies combined selections then splits canonical photos, waypoints and references',async t=>{
 env(t,{AI_PROVIDER:'gemini',GEMINI_API_KEY:'test',GEMINI_MODEL:'test',KAKAO_REST_KEY:'test'});
 const photo={name:'사진 명소',region:'대한민국 서울',country_code:'KR',lat:37.5,lng:127,confidence:1,reason:'사진'};
 const point={name:'경유 카페',region:'대한민국 서울',country_code:'KR',lat:37.501,lng:127.001,confidence:1,reason:'텍스트'};
 const generated=plan();generated.origin_departure=true;generated.stops=[
  {...generated.stops[0],source_place_index:undefined,name:'서울역 출발',type:'transport',time:'09:00'},
  {...generated.stops[0],name:photo.name,time:'10:00'},
  {...generated.stops[1],name:point.name,time:'11:00'},
 ];
 let seenPhoto=false,seenWaypoint=false;
 t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{
  const url=new URL(String(raw));
  if(url.hostname==='generativelanguage.googleapis.com')return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(generated)}]}}]});
  assert.equal(url.hostname,'dapi.kakao.com');const query=url.searchParams.get('query')??'';
  if(query==='서울역')return Response.json({documents:[{id:'origin',place_name:'서울역',address_name:'서울 용산구',category_name:'교통 > 기차역',x:'126.97',y:'37.55'}]});
  const selected=query.includes(photo.name)?photo:query.includes(point.name)?point:undefined;
  if(selected){seenPhoto ||= selected===photo;seenWaypoint ||= selected===point;return Response.json({documents:[{id:selected===photo?'photo-id':'waypoint-id',place_name:selected.name,address_name:`서울 중구 ${selected.name}`,category_name:selected===photo?'여행 > 관광명소':'음식점 > 카페',category_group_code:selected===photo?'AT4':'CE7',x:String(selected.lng),y:String(selected.lat),distance:'0'}]});}
  return Response.json({documents:[{id:'candidate',place_name:'주변 후보',address_name:'서울 중구',category_name:'음식점',x:'127',y:'37.5',distance:'100'}]});
 });
 const response=await POST(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({...input,places:[photo],waypoints:[point],origin:'서울역',photo_place_indices:[0]})}));const result=await response.json();
 assert.equal(response.status,200);assert.notEqual(result.isDemo,true);assert.ok(seenPhoto&&seenWaypoint);
 assert.equal(result.course.places.length,1);assert.equal(result.course.waypoints.length,1);
 assert.equal(result.course.stops[1].place_reference.id,'photo-id');assert.equal(result.course.stops[2].place_reference.id,'waypoint-id');
 assert.equal(result.course.stops[2].source_waypoint_index,0);assert.equal(result.course.stops[2].lat,point.lat);assert.match(result.course.stops[2].description,/카카오로 확인한 방문 장소/);
});

test('canonical duplicate photo and waypoint locations are rejected before LLM calls',async t=>{
 env(t,{KAKAO_REST_KEY:'test'});
 const photo={name:'사진 명소',region:'대한민국 서울',country_code:'KR',lat:37.5,lng:127,confidence:1,reason:'사진'};
 t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{
  const url=new URL(String(raw));assert.equal(url.hostname,'dapi.kakao.com');const origin=url.searchParams.get('query')==='서울역';
  return Response.json({documents:[{id:origin?'origin':'shared-id',place_name:origin?'서울역':photo.name,address_name:'서울 중구',category_name:'여행 > 관광명소',category_group_code:'AT4',x:'127',y:'37.5',distance:'0'}]});
 });
 const response=await POST(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({...input,places:[photo],waypoints:[{...photo,region:'대한민국 서울 중구'}],origin:'서울역',photo_place_indices:[0]})}));const result=await response.json();
 assert.equal(response.status,422);assert.equal(result.code,'duplicate_waypoint');assert.equal(result.isDemo,undefined);
});

test('domestic waypoint verification issues use local waypoint indices rather than photo indices',async t=>{
 env(t,{KAKAO_REST_KEY:'test'});
 const photo={name:'사진 명소',region:'대한민국 서울',country_code:'KR',lat:37.5,lng:127,confidence:1,reason:'사진'};
 const point={...photo,name:'없는 경유지'};
 t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{
  const url=new URL(String(raw));assert.equal(url.hostname,'dapi.kakao.com');const query=url.searchParams.get('query')??'';
  if(query.includes(point.name))return Response.json({documents:[]});
  return Response.json({documents:[{id:query==='서울역'?'origin':'photo-id',place_name:query==='서울역'?'서울역':photo.name,address_name:'서울 중구',category_name:'여행 > 관광명소',category_group_code:'AT4',x:'127',y:'37.5',distance:'0'}]});
 });
 const response=await POST(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({...input,places:[photo],waypoints:[point],origin:'서울역',photo_place_indices:[0]})}));const result=await response.json();
 assert.equal(response.status,422);assert.deepEqual(result.issues,[]);assert.equal(result.waypointIssues.length,1);assert.equal(result.waypointIssues[0].index,0);
});
