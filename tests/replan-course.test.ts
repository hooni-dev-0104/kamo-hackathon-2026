import assert from 'node:assert/strict';
import test from 'node:test';
import {replanCourse,type ReplanPhase} from '../lib/replan-course';
import type {CourseInput} from '../lib/course';
import type {Course} from '../lib/types';
import type {PreflightResponse} from '../lib/preflight-types';

const photo={name:'사진 명소',region:'대한민국 서울',country_code:'KR',lat:37.5,lng:127,confidence:1,reason:'선택'};
const waypoint={...photo,name:'경유 카페',lat:37.51};
const input:CourseInput={places:[photo],waypoints:[waypoint],origin:'서울역',departureTime:'09:00',dayCount:1,durationMode:'fixed',pace:'balanced',photo_place_indices:[0]};
const resultCourse:Course={title:'새 경유 일정',place:photo,places:[photo],waypoints:[waypoint],summary:'방문',transport_overview:'도보 예상',stops:[{time:'10:00',type:'sight',name:photo.name,address:'서울',lat:photo.lat,lng:photo.lng,description:'방문',source_place_index:0},{time:'11:00',type:'cafe',name:waypoint.name,address:'서울',lat:waypoint.lat,lng:waypoint.lng,description:'경유',source_waypoint_index:0}]};
function assessment(status:PreflightResponse['status']='ready'):PreflightResponse {
 return {status,places:[{index:0,original:photo,resolved:status==='ready'?photo:undefined,status:status==='ready'?'verified':'ambiguous',candidates:[photo],message:'장소 확인'}],waypoints:[{index:0,original:waypoint,resolved:status==='ready'?waypoint:undefined,status:status==='ready'?'verified':'unverified',candidates:[],message:'경유지 확인'}],totals:{carMinutes:30,visitMinutes:90},legs:[],scenario:{mode:'car',source:'kakao_directions',trafficBasis:'query_time',checkedAt:'2026-12-09T00:00:00.000Z',activityWindowStart:'09:00',activityWindowEnd:'21:00'},notes:[]};
}
function options(phases:ReplanPhase[]=[]){return {signal:new AbortController().signal,isCurrent:()=>true,onPhase:(phase:ReplanPhase)=>phases.push(phase)};}
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(finish=>{resolve=finish;});return {promise,resolve};}

test('one action verifies and automatically generates using canonical places and waypoint mappings',async t=>{
 const phases:ReplanPhase[]=[];const canonical=assessment();canonical.places[0].resolved={...photo,region:'대한민국 서울 중구'};
 const requests:{url:string;body:unknown}[]=[];
 t.mock.method(globalThis,'fetch',async(url:string|URL|Request,init?:RequestInit)=>{requests.push({url:String(url),body:JSON.parse(String(init?.body))});assert.ok(init?.signal);return requests.length===1?Response.json(canonical):Response.json({course:resultCourse});});
 const result=await replanCourse(input,options(phases));assert.equal(result.status,'complete');
 assert.deepEqual(requests.map(request=>request.url),['/api/preflight','/api/course']);assert.deepEqual(phases,['preflight','course']);
 assert.deepEqual(requests[1].body,{...input,places:[canonical.places[0].resolved],waypoints:[waypoint],photo_place_indices:[0]});
});

test('unsupported overseas checks continue automatically without a second confirmation',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',async()=>++calls===1?Response.json(assessment('unsupported')):Response.json({course:resultCourse}));
 assert.equal((await replanCourse(input,options())).status,'complete');assert.equal(calls,2);
});

test('unresolved or unavailable assessments stop before generation and return candidate choices',async t=>{
 for(const status of ['needs_confirmation','unavailable'] as const){
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(assessment(status)));const phases:ReplanPhase[]=[];
  const result=await replanCourse(input,options(phases));assert.equal(result.status,'needs_confirmation');assert.equal(fetch.mock.callCount(),1);assert.deepEqual(phases,['preflight']);
  if(result.status==='needs_confirmation')assert.equal(result.assessment.places[0].candidates.length,1);
  fetch.mock.restore();
 }
});

test('wrong preflight indices cannot trigger a paid generation request',async t=>{
 const bad=assessment();bad.waypoints![0].index=1;const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(bad));
 await assert.rejects(replanCourse(input,options()),/일치하지/);assert.equal(fetch.mock.callCount(),1);
});

test('sample or failed generation never replaces or mutates the original course',async t=>{
 const original=structuredClone(resultCourse);let calls=0;
 t.mock.method(globalThis,'fetch',async()=>++calls%2===1?Response.json(assessment()):Response.json({course:{...resultCourse,title:'샘플'},isDemo:true}));
 await assert.rejects(replanCourse(input,options()),/기존 일정은 유지/);assert.deepEqual(resultCourse,original);
});

test('invalidated preflight response never starts generation',async t=>{
 const wait=deferred<Response>();let current=true;const phases:ReplanPhase[]=[];
 const fetch=t.mock.method(globalThis,'fetch',()=>wait.promise);const pending=replanCourse(input,{...options(phases),isCurrent:()=>current});
 current=false;wait.resolve(Response.json(assessment()));assert.equal((await pending).status,'stale');assert.equal(fetch.mock.callCount(),1);assert.deepEqual(phases,['preflight']);
});

test('invalidated response-body parsing cannot advance to the generation stage',async t=>{
 const body=deferred<unknown>();const started=deferred<void>();let current=true;
 const response=Response.json({});response.json=()=>{started.resolve();return body.promise;};
 const fetch=t.mock.method(globalThis,'fetch',async()=>response);const pending=replanCourse(input,{...options(),isCurrent:()=>current});
 await started.promise;current=false;body.resolve(assessment());assert.equal((await pending).status,'stale');assert.equal(fetch.mock.callCount(),1);
});

test('cancelled generation or late success cannot publish a stale course',async t=>{
 const wait=deferred<Response>();const started=deferred<void>();const controller=new AbortController();let calls=0,current=true;
 t.mock.method(globalThis,'fetch',async()=>{if(++calls===1)return Response.json(assessment());started.resolve();return wait.promise;});
 const pending=replanCourse(input,{...options(),signal:controller.signal,isCurrent:()=>current});
 await started.promise;current=false;controller.abort();wait.resolve(Response.json({course:resultCourse}));assert.equal((await pending).status,'stale');assert.equal(calls,2);
});

test('invalidation at the stage transition prevents the generation request itself',async t=>{
 let current=true;const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(assessment()));
 const result=await replanCourse(input,{...options(),isCurrent:()=>current,onPhase:phase=>{if(phase==='course')current=false;}});
 assert.equal(result.status,'stale');assert.equal(fetch.mock.callCount(),1);
});
