import assert from 'node:assert/strict';
import test from 'node:test';
import { TRAVEL_PACES, getVisitMinutes, type TravelPace } from '../lib/travel-pace';
import { CourseInputSchema, coursePrompt, fitCourseToTravelTimes, validateCourse, type GeneratedCourse } from '../lib/course';
import { CourseSchema } from '../lib/types';

const places=[
 {name:'에펠탑',region:'프랑스 파리',country_code:'FR',lat:48.8584,lng:2.2945,confidence:1,reason:'사진'},
 {name:'루브르 박물관',region:'프랑스 파리',country_code:'FR',lat:48.86,lng:2.34,confidence:1,reason:'사진'},
];
const input={places,origin:'파리',departureTime:'09:00',dayCount:1};
function generated():GeneratedCourse {
 return {origin_departure:false,initial_transport_duration_minutes:0,day_count:1,title:'파리 여행',summary:'사진 장소를 방문해요.',transport_overview:'현지 도보',stops:[
  {day:1,time:'10:00',type:'sight',name:places[0].name,source_place_index:0,lat:48.85,lng:2.29,description:'사진 명소 방문',transport_mode:'도보',transport_duration_minutes:10},
  {day:1,time:'10:30',type:'food',name:'점심 식당',lat:48.85,lng:2.29,description:'식사',transport_mode:'도보',transport_duration_minutes:10},
  {day:1,time:'11:00',type:'cafe',name:'카페',lat:48.85,lng:2.29,description:'커피',transport_mode:'도보',transport_duration_minutes:10},
  {day:1,time:'11:30',type:'souvenir',name:'기념품 가게',lat:48.85,lng:2.29,description:'기념품 구경',transport_mode:'도보',transport_duration_minutes:10},
  {day:1,time:'12:00',type:'sight',name:places[1].name,source_place_index:1,lat:48.86,lng:2.34,description:'박물관 방문'},
 ]};
}
const absolute=(day:number|undefined,time:string)=>(day??1)*1440+Number(time.slice(0,2))*60+Number(time.slice(3));

test('shared pace contract defines readable labels and activity/anchor visit floors',()=>{
 assert.deepEqual(TRAVEL_PACES.map(option=>option.label),['여유롭게','보통','많이 보기']);
 const expected={relaxed:[60,60,40,30,0],balanced:[45,45,30,20,0],packed:[30,30,20,15,0]};
 for(const pace of Object.keys(expected) as TravelPace[]){
  assert.deepEqual((['sight','food','cafe','souvenir','transport'] as const).map(type=>getVisitMinutes(type,false,pace)),expected[pace]);
  assert.equal(getVisitMinutes('cafe',true,pace),expected[pace][0]);
  assert.equal(getVisitMinutes('transport',true,pace),expected[pace][0]);
 }
});

test('all three explicit paces repair insufficient slots, persist visit minutes and preserve all photos',()=>{
 const endings:number[]=[];
 for(const pace of ['relaxed','balanced','packed'] as const){
  const result=validateCourse(generated(),{...input,pace,photo_place_indices:[0,0,1]});
  assert.equal(result.pace,pace);assert.deepEqual(result.photo_place_indices,[0,0,1]);
  assert.deepEqual(result.stops.filter(stop=>stop.source_place_index!==undefined).map(stop=>stop.source_place_index),[0,1]);
  for(let index=0;index<result.stops.length;index++){
   const stop=result.stops[index];
   assert.equal(stop.visit_duration_minutes,getVisitMinutes(stop.type,stop.source_place_index!==undefined,pace));
   if(index<result.stops.length-1){const next=result.stops[index+1];assert.ok(absolute(next.day,next.time)-absolute(stop.day,stop.time)>=stop.visit_duration_minutes!+stop.transport_duration_minutes!);}
  }
  assert.equal(result.stops[0].name,places[0].name);assert.equal(result.stops[4].name,places[1].name);
  endings.push(absolute(result.stops[4].day,result.stops[4].time));
  CourseSchema.parse(result);
 }
 assert.ok(endings[0]>endings[1]&&endings[1]>endings[2]);
});

test('last-visit dwell extends the trip and never schedules new pace tourism during the night',()=>{
 const plan=generated();plan.stops=plan.stops.map((stop,index)=>({...stop,time:['16:00','17:00','18:00','19:00','20:30'][index]}));
 const relaxed=validateCourse(plan,{...input,pace:'relaxed'});
 assert.equal(relaxed.day_count,2);assert.equal(relaxed.stops.at(-1)?.day,2);assert.equal(relaxed.stops.at(-1)?.time,'09:00');
 assert.match(relaxed.extension_reason!,/체류시간/);assert.match(relaxed.extension_reason!,/확인/);
 assert.doesNotMatch(relaxed.extension_reason!,/카카오/);
 const packed=validateCourse(plan,{...input,pace:'packed'});
 assert.equal(packed.day_count,1);assert.equal(packed.stops.at(-1)?.time,'20:30');
 for(const stop of relaxed.stops){const minute=Number(stop.time.slice(0,2))*60+Number(stop.time.slice(3));assert.ok(minute>=540&&minute+stop.visit_duration_minutes!<=1260);}
});

test('overnight transport stays allowed while following visits move to the next daytime window',()=>{
 const plan=generated();plan.origin_departure=true;plan.day_count=2;plan.extension_reason='야간 이동';
 plan.stops[0]={...plan.stops[0],source_place_index:undefined,type:'transport',name:'파리 출발',day:1,time:'22:00',transport_duration_minutes:240};
 plan.stops[1]={...plan.stops[1],source_place_index:0,type:'sight',name:places[0].name,day:2,time:'03:00'};
 plan.stops[2]={...plan.stops[2],day:2,time:'04:00'};plan.stops[3]={...plan.stops[3],day:2,time:'05:00'};plan.stops[4]={...plan.stops[4],day:2,time:'06:00'};
 const result=validateCourse(plan,{...input,departureTime:'22:00',pace:'balanced'});
 assert.equal(result.stops[0].time,'22:00');assert.equal(result.stops[0].visit_duration_minutes,0);
 assert.equal(result.stops[1].day,2);assert.equal(result.stops[1].time,'09:00');
 assert.deepEqual(fitCourseToTravelTimes(result),result);
});

test('a long domestic route refit retains pace, photos and evidence while extending time safely',()=>{
 const result=validateCourse(generated(),{...input,pace:'relaxed'});
 result.stops[0].transport_duration_minutes=900;
 result.stops[0].transport_evidence={source:'kakao_directions',mode:'car',duration_minutes:900,distance_meters:100000,checked_at:'2026-12-09T00:00:00.000Z'};
 const adjusted=fitCourseToTravelTimes(result);
 assert.equal(adjusted.stops[1].day,2);assert.equal(adjusted.stops[1].time,'09:00');
 assert.equal(adjusted.day_count,2);assert.equal(adjusted.pace,'relaxed');assert.deepEqual(adjusted.places,result.places);
 assert.deepEqual(adjusted.stops[0].transport_evidence,result.stops[0].transport_evidence);
 const overflow=structuredClone(result);overflow.stops[0].day=14;overflow.stops[0].time='20:00';
 assert.throws(()=>fitCourseToTravelTimes(overflow),/14일/);
});

test('pace prompt uses shared visit floors and omitted old requests retain their old minimum checks',()=>{
 for(const pace of ['relaxed','balanced','packed'] as const){const prompt=coursePrompt({...input,pace});assert.ok(prompt.includes(`sight ${getVisitMinutes('sight',false,pace)}`));assert.ok(prompt.includes(`food ${getVisitMinutes('food',false,pace)}`));}
 assert.throws(()=>validateCourse(generated(),input),/30분/);
 const oldInput=CourseInputSchema.parse(input);assert.equal(oldInput.pace,undefined);
 assert.equal(CourseInputSchema.safeParse({...input,pace:'fast'}).success,false);
});

test('photo mapping accepts duplicates but rejects out-of-range and uncovered selected places',()=>{
 const parsed=CourseInputSchema.parse({...input,photo_place_indices:[0,0,1]});assert.deepEqual(parsed.photo_place_indices,[0,0,1]);
 for(const photo_place_indices of [[],[0],[0,2],[0,1,1,1,1,1],[-1,1],[0,1.5]]){
  assert.equal(CourseInputSchema.safeParse({...input,photo_place_indices}).success,false,JSON.stringify(photo_place_indices));
 }
 const old=CourseInputSchema.parse(input);assert.equal(old.photo_place_indices,undefined);
});

test('late visits cannot overflow the seven-stop day cap and roll forward without earlier arrivals',()=>{
 for(const overflowType of ['sight','transport'] as const){
  const plan=generated();plan.day_count=2;
  plan.stops=Array.from({length:14},(_,index)=>({
   day:index<7?1:2,time:`${String(index<7?16+index:9+index-7).padStart(2,'0')}:00`,
   type:index===12?overflowType:'sight',name:index===0?places[0].name:index===13?places[1].name:`방문 ${index}`,
   lat:48.85,lng:2.29,description:'방문',transport_mode:'도보',transport_duration_minutes:5,
   ...(index===0?{source_place_index:0}:index===13?{source_place_index:1}:{}),
  }));
  const result=validateCourse(plan,{...input,dayCount:2,pace:'packed'});
  const counts=new Map<number,number>();
  for(let index=0;index<result.stops.length;index++){
   const stop=result.stops[index];counts.set(stop.day!,1+(counts.get(stop.day!)??0));
   assert.ok(absolute(stop.day,stop.time)>=absolute(plan.stops[index].day,plan.stops[index].time));
   if(index){const previous=result.stops[index-1];assert.ok(absolute(stop.day,stop.time)-absolute(previous.day,previous.time)>=previous.visit_duration_minutes!+previous.transport_duration_minutes!);}
  }
  assert.deepEqual([...counts.values()],[5,7,2]);
  assert.equal(result.day_count,3);assert.equal(result.stops[12].time,overflowType==='transport'?'00:00':'09:00');
  assert.deepEqual(result.stops.filter(stop=>stop.source_place_index!==undefined).map(stop=>stop.name),places.map(place=>place.name));
 }
});
