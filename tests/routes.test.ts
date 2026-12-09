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


test('multi-place generation uses only LLM, preserves all anchors and returns estimated global travel',async t=>{
 const previous={GEMINI_API_KEY:process.env.GEMINI_API_KEY,GEMINI_MODEL:process.env.GEMINI_MODEL};
 Object.assign(process.env,{GEMINI_API_KEY:'test-key',GEMINI_MODEL:'test-model'});
 t.after(()=>{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
 const places=[{name:'에펠탑',region:'프랑스 파리',lat:48.8584,lng:2.2945,confidence:0.9,reason:'사진'},{name:'타워 브리지',region:'영국 런던',confidence:0.8,reason:'사진'}];
 const generated={origin_departure:false,initial_transport_duration_minutes:60,day_count:3,extension_reason:'국가 간 이동과 명소 체류를 위해 3일을 권장해요.',title:'파리와 런던',summary:'사진 속 유럽 여행',transport_overview:'기차 + 도보 약 3시간',stops:Array.from({length:6},(_,index)=>({day:Math.floor(index/2)+1,time:`${10+index%2*2}:00`,type:'sight',name:index===0?places[0].name:index===3?places[1].name:`추천 ${index}`,lat:51.5,lng:-0.07,description:'명소 방문',transport_mode:'기차',transport_duration_minutes:30,...(index===0?{source_place_index:0}:index===3?{source_place_index:1}:{})}))};
 let prompt='';
 const fetch=t.mock.method(globalThis,'fetch',async(input:string|URL|Request,init?:RequestInit)=>{
  assert.equal(new URL(String(input)).hostname,'generativelanguage.googleapis.com','course must not call Kakao');
  prompt=JSON.parse(String(init?.body)).contents[0].parts[0].text;
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(generated)}]}}]});
 });
 const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({places,origin:'  파리  ',departureTime:'07:00',dayCount:1})}));
 assert.equal(response.status,200);const result=await response.json();assert.notEqual(result.isDemo,true);
 assert.equal(result.course.origin,'파리');assert.equal(result.course.departure_time,'07:00');assert.equal(result.course.requested_day_count,1);assert.equal(result.course.day_count,3);assert.equal(result.course.extension_reason,generated.extension_reason);
 assert.deepEqual(result.course.places,places);assert.equal(result.course.stops[0].lat,places[0].lat);
 assert.deepEqual(result.course.stops.filter((stop:{source_place_index?:number})=>stop.source_place_index!==undefined).map((stop:{source_place_index:number})=>stop.source_place_index),[0,1]);
 assert.equal(result.course.route,undefined);assert.match(result.course.stops[0].transport_to_next,/AI 예상/);
 assert.match(prompt,/출발지: "파리"/);assert.ok(prompt.includes('"07:00"'));
 assert.equal(fetch.mock.callCount(),1);
});

test('invalid photo counts and trip durations are rejected before providers',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new Error('No provider expected');});
 const base={places:[getSample('busan').place],origin:'서울',departureTime:'07:00',dayCount:1};
 for(const change of [{places:[]},{places:Array.from({length:5},()=>base.places[0])},{dayCount:0},{dayCount:8},{dayCount:1.5}]){
  const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({...base,...change})}));
  assert.equal(response.status,400);
 }
 assert.equal(fetch.mock.callCount(),0);
});

test('unfulfillable photo coverage retries then returns clearly unmatched cached sample',async t=>{
 const previous={GEMINI_API_KEY:process.env.GEMINI_API_KEY,GEMINI_MODEL:process.env.GEMINI_MODEL,FALLBACK_API_KEY:process.env.FALLBACK_API_KEY};
 Object.assign(process.env,{GEMINI_API_KEY:'test-key',GEMINI_MODEL:'test-model'});delete process.env.FALLBACK_API_KEY;
 t.after(()=>{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
 const generated={origin_departure:false,initial_transport_duration_minutes:60,day_count:1,title:'미완성',summary:'장소 누락',transport_overview:'도보 약 20분',stops:Array.from({length:5},(_,index)=>({day:1,time:`${10+index}:00`,type:'sight',name:`다른 장소 ${index}`,lat:35,lng:129,description:'방문',transport_mode:'도보',transport_duration_minutes:10}))};
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(generated)}]}}]}));
 const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({places:[{...getSample('busan').place,region:'프랑스 파리',country_code:'FR',lat:48,lng:2}],origin:'서울',departureTime:'07:00',dayCount:1})}));
 const result=await response.json();assert.equal(result.isDemo,true);assert.deepEqual(result.course,getSample('프랑스 파리'));
 assert.match(result.message,/실제 생성 결과가 아니/);assert.equal(fetch.mock.callCount(),2);
});

test('mixed and unknown place scopes return Korean 400 before providers or sample fallback',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new Error('No network expected');});
 const domestic={name:'서울타워',region:'대한민국 서울',country_code:'KR',confidence:1,reason:'사진'};
 const foreign={name:'에펠탑',region:'프랑스 파리',country_code:'FR',confidence:1,reason:'사진'};
 for(const suffix of ['', '?demo=1']){
  const mixed=await course(new Request(`http://localhost/api/course${suffix}`,{method:'POST',body:JSON.stringify({places:[domestic,foreign],origin:'서울',departureTime:'07:00',dayCount:1})}));
  assert.equal(mixed.status,400);assert.equal((await mixed.json()).error,'국내와 해외 사진 장소·경유지를 함께 넣을 수 없습니다. 범위를 나눠서 일정을 만들어 주세요.');
  const unknown=await course(new Request(`http://localhost/api/course${suffix}`,{method:'POST',body:JSON.stringify({places:[{name:'타워',region:'도시',confidence:0.4,reason:'불명'}],origin:'서울',departureTime:'07:00'})}));
  assert.equal(unknown.status,400);const result=await unknown.json();assert.match(result.error,/국가/);assert.equal(result.isDemo,undefined);
 }
 assert.equal(fetch.mock.callCount(),0);
});

test('domestic multi-place trips use Kakao POIs and driving geometry, then fit actual travel gaps',async t=>{
 const previous={GEMINI_API_KEY:process.env.GEMINI_API_KEY,GEMINI_MODEL:process.env.GEMINI_MODEL,KAKAO_REST_KEY:process.env.KAKAO_REST_KEY};
 Object.assign(process.env,{GEMINI_API_KEY:'test-key',GEMINI_MODEL:'test-model',KAKAO_REST_KEY:'test-key'});
 t.after(()=>{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
 const places=[{name:'해운대',region:'대한민국 부산',country_code:'KR',lat:35.16,lng:129.16,confidence:1,reason:'사진'},{name:'동백섬',region:'대한민국 부산',country_code:'KR',lat:35.15,lng:129.15,confidence:1,reason:'사진'}];
 const types=['sight','food','sight','sight','cafe'];
 const names=[places[0].name,'식당','명소',places[1].name,'카페'];
 const ids=['','FD6','AT4','','CE7'];
 const generated={origin_departure:true,initial_transport_duration_minutes:60,day_count:1,title:'부산 여행',summary:'두 장소를 방문해요.',transport_overview:'서울에서 KTX와 택시',stops:names.map((name,index)=>({day:1,time:`${10+index}:00`,type:types[index],name,lat:0,lng:0,description:'방문',transport_mode:'택시',transport_duration_minutes:10,...(index===0?{source_place_index:0}:index===3?{source_place_index:1}:{candidate_id:ids[index]})}))};
 generated.stops.unshift({candidate_id:'',day:1,time:'07:00',type:'transport',name:'서울 출발',lat:0,lng:0,description:'출발',transport_mode:'택시',transport_duration_minutes:10});
 let searches=0,directions=0;
 t.mock.method(globalThis,'fetch',async(input:string|URL|Request)=>{
  const url=new URL(String(input));
  if(url.hostname==='dapi.kakao.com'){
   searches++;
   if(url.searchParams.get('query')==='서울')return Response.json({documents:[{id:'origin',place_name:'서울',address_name:'대한민국 서울',category_name:'지명',x:'127',y:'37.5',distance:'0'}]});
   const anchor=places.find(place=>url.searchParams.get('query')?.includes(place.name));
   if(anchor)return Response.json({documents:[{id:`anchor-${places.indexOf(anchor)}`,place_name:anchor.name,address_name:anchor.region,category_name:'여행 > 관광명소',category_group_code:'AT4',x:String(anchor.lng),y:String(anchor.lat),distance:'0'}]});
   const id=url.searchParams.get('category_group_code')??'market';const name=({FD6:'식당',AT4:'명소',CE7:'카페',market:'시장'} as Record<string,string>)[id];
   return Response.json({documents:[{id,place_name:name,address_name:`부산 ${name} 주소`,category_name:name,x:'129.17',y:'35.17',distance:'100'}]});
  }
  if(url.hostname==='generativelanguage.googleapis.com')return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(generated)}]}}]});
  if(url.hostname==='apis-navi.kakaomobility.com'){
   directions++;return Response.json({routes:[{result_code:0,summary:{duration:7200,distance:50000},sections:[{roads:[{vertexes:[129.16,35.16,129.17,35.17]}]}]}]});
  }
  throw new Error('Unexpected network');
 });
 const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({places,origin:'서울',departureTime:'07:00',dayCount:1})}));
 assert.equal(response.status,200);const result=await response.json();assert.notEqual(result.isDemo,true);
 assert.ok(searches>=13);assert.equal(directions,5);assert.equal(result.course.planning_source,'kakao');
 assert.equal(result.course.stops[2].lat,35.17);assert.equal(result.course.stops[2].address,'부산 식당 주소');
 assert.equal(result.course.stops[2].time,'12:30');assert.equal(result.course.stops[0].transport_duration_minutes,120);assert.equal(result.course.stops[0].lat,37.5);assert.equal(result.course.stops[0].lng,127);assert.match(result.course.stops[0].description,/카카오 검색으로 확인한 출발지/);
 assert.match(result.course.stops[0].transport_to_next,/카카오 길찾기/);assert.ok(result.course.route.length>0);
 assert.deepEqual(result.course.stops.filter((stop:{source_place_index?:number})=>stop.source_place_index!==undefined).map((stop:{source_place_index:number})=>stop.source_place_index),[0,1]);
});

test('generic explicitly foreign demo selects the world cache without pretending to match the input',async()=>{
 const response=await course(new Request('http://localhost/api/course?demo=1',{method:'POST',body:JSON.stringify({places:[{name:'사용자 선택 명소',region:'해외',confidence:0.5,reason:'수동'}],origin:'서울',departureTime:'07:00',dayCount:1})}));
 const result=await response.json();assert.equal(result.isDemo,true);assert.deepEqual(result.course,getSample('world'));
 assert.match(result.message,/맞춘 결과가 아니/);
});

test('unresolved domestic origin returns a correction error instead of a sample or guessed coordinates',async t=>{
 const old=process.env.KAKAO_REST_KEY;process.env.KAKAO_REST_KEY='test-key';t.after(()=>{if(old===undefined)delete process.env.KAKAO_REST_KEY;else process.env.KAKAO_REST_KEY=old;});
 t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[]}));
 const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({places:[getSample('busan').place],origin:'알 수 없는 출발지',departureTime:'09:00',dayCount:1})}));
 const result=await response.json();assert.equal(response.status,422);assert.match(result.error,/출발지/);assert.equal(result.isDemo,undefined);
});
