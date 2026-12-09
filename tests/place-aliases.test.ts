import assert from 'node:assert/strict';
import test,{type TestContext} from 'node:test';
import {verifyDomesticPlace} from '../lib/kakao';
import type {PlaceGuess} from '../lib/types';
const place:PlaceGuess={name:'감천문화마을',region:'대한민국 부산',country_code:'KR',lat:35.0975,lng:129.0106,confidence:.65,reason:'사진 인식 후보'};
const doc={id:'1234',place_name:'감천문화마을',address_name:'부산 사하구 감내2로 203',category_name:'여행 > 관광명소',category_group_code:'AT4',x:129.0107,y:35.0976};
function setup(t:TestContext,model=false){const values:Record<string,string|undefined>={KAKAO_REST_KEY:'test',AI_PROVIDER:'gemini',GEMINI_API_KEY:model?'test':undefined,GEMINI_MODEL:model?'test':undefined,FALLBACK_API_KEY:undefined};const old=Object.fromEntries(Object.keys(values).map(key=>[key,process.env[key]]));for(const[key,value]of Object.entries(values)){if(value===undefined)delete process.env[key];else process.env[key]=value;}t.after(()=>{for(const[key,value]of Object.entries(old)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});}

test('bounded country/province/district prefixes match an actual landmark core',async t=>{
 setup(t);const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[doc]}));
 for(const name of ['부산감천문화마을','대한민국 부산광역시 사하구 감천문화마을']){const result=await verifyDomesticPlace({...place,name},0);assert.equal(result.check.status,'verified');assert.equal(result.reference?.id,doc.id);assert.equal(result.check.resolved?.name,doc.place_name);}
 assert.equal(fetch.mock.callCount(),2);
});

test('city aliases use actual compatible address tokens and a distinct core',async t=>{
 setup(t);t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[{...doc,place_name:'에버랜드',address_name:'경기 용인시 처인구 포곡읍',x:127.2,y:37.3}]}));
 const result=await verifyDomesticPlace({...place,name:'용인에버랜드',region:'대한민국 경기도 용인시',lat:undefined,lng:undefined},0);
 assert.equal(result.check.status,'verified');assert.equal(result.check.resolved?.name,'에버랜드');
});

test('exact compatible identity takes priority over regional aliases in search ranking',async t=>{
 setup(t,true);const fetch=t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{assert.equal(new URL(String(raw)).hostname,'dapi.kakao.com');return Response.json({documents:[{...doc,id:'alias',place_name:'부산감천문화마을'},doc]});});
 const result=await verifyDomesticPlace(place,0);assert.equal(result.reference?.id,doc.id);assert.equal(fetch.mock.callCount(),1);
});

test('AI coordinate offsets are corrected from actual POIs without biasing search to invented coordinates',async t=>{
 setup(t);t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{const url=new URL(String(raw));assert.equal(url.searchParams.get('x'),null);assert.equal(url.searchParams.get('y'),null);return Response.json({documents:[doc]});});
 const result=await verifyDomesticPlace({...place,lat:37.5,lng:127,coordinate_source:'ai'},0);
 assert.equal(result.check.status,'verified');assert.equal(result.check.resolved?.lat,doc.y);assert.equal(result.check.resolved?.lng,doc.x);assert.equal(result.check.resolved?.coordinate_source,'kakao');
});

test('unmarked and Kakao named coordinates keep the existing proximity guard',async t=>{
 setup(t);t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[doc]}));
 for(const coordinate_source of [undefined,'kakao'] as const){const result=await verifyDomesticPlace({...place,lat:37.5,lng:127,coordinate_source},0);assert.equal(result.check.status,'mismatch');assert.equal(result.check.resolved,undefined);}
});

test('explicit conflicting province remains blocked even for AI coordinate estimates',async t=>{
 setup(t,true);t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{assert.equal(new URL(String(raw)).hostname,'dapi.kakao.com');return Response.json({documents:[doc]});});
 const result=await verifyDomesticPlace({...place,region:'대한민국 서울',coordinate_source:'ai'},0);assert.equal(result.check.status,'mismatch');
 const prefix=await verifyDomesticPlace({...place,name:'서울감천문화마을',region:'대한민국',coordinate_source:'ai'},0);assert.equal(prefix.check.status,'mismatch');
});

test('short generic cores, entrances and unrelated candidates are never accepted or sent for model selection',async t=>{
 setup(t,true);let documents=[{...doc,place_name:'랜드',address_name:'서울 중구'}];
 t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{assert.equal(new URL(String(raw)).hostname,'dapi.kakao.com');return Response.json({documents});});
 assert.equal((await verifyDomesticPlace({...place,name:'서울랜드',region:'대한민국',coordinate_source:'ai'},0)).check.status,'mismatch');
 documents=[{...doc,place_name:'감천문화마을 입구'}];assert.equal((await verifyDomesticPlace(place,0)).check.status,'mismatch');
 documents=[{...doc,place_name:'근처 식당'}];assert.equal((await verifyDomesticPlace(place,0)).check.status,'mismatch');
});

test('known station-line metadata is removable but arbitrary parenthetical geography is not',async t=>{
 setup(t);let name='판교역 신분당선';t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[{...doc,place_name:name,address_name:'경기 성남시 분당구',x:127.11,y:37.39}]}));
 const station={...place,name:'판교역',region:'대한민국 경기 성남시',lat:undefined,lng:undefined};
 assert.equal((await verifyDomesticPlace(station,0)).check.status,'verified');name='판교역(충남)';assert.equal((await verifyDomesticPlace(station,0)).check.status,'mismatch');
});

test('fallback keyword query removes only a bounded region prefix',async t=>{
 setup(t);let calls=0;t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{if(++calls===1)return Response.json({documents:[]});assert.equal(new URL(String(raw)).searchParams.get('query'),'감천문화마을');return Response.json({documents:[doc]});});
 const result=await verifyDomesticPlace({...place,name:'부산감천문화마을'},0);assert.equal(result.check.status,'verified');assert.equal(calls,2);
});

test('ambiguous related candidates use only actual IDs and preserve uncertain photo confidence',async t=>{
 setup(t,true);const other={...doc,id:'5678',x:129.05};let modelCalls=0;
 t.mock.method(globalThis,'fetch',async(raw:string|URL|Request,init?:RequestInit)=>{
  const url=new URL(String(raw));if(url.hostname==='dapi.kakao.com')return Response.json({documents:[doc,other,{...doc,id:'unrelated',place_name:'부산카페'}]});
  modelCalls++;const prompt=JSON.parse(String(init?.body)).contents[0].parts[0].text;assert.ok(prompt.includes('1234')&&prompt.includes('5678'));assert.ok(!prompt.includes('unrelated'));
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({candidate_id:'5678'})}]}}]});
 });
 const result=await verifyDomesticPlace({...place,coordinate_source:'ai'},0);assert.equal(result.reference?.id,'5678');assert.equal(result.check.resolved?.lng,other.x);assert.equal(result.check.resolved?.confidence,place.confidence);assert.match(result.check.message,/자동 선택/);assert.equal(modelCalls,1);
});

test('invalid model IDs leave true ambiguity instead of inventing or blindly accepting another place',async t=>{
 setup(t,true);t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>new URL(String(raw)).hostname==='dapi.kakao.com'?Response.json({documents:[doc,{...doc,id:'5678'}]}):Response.json({candidates:[{content:{parts:[{text:'{"candidate_id":"fabricated"}'}]}}]}));
 const result=await verifyDomesticPlace({...place,lat:undefined,lng:undefined},0);assert.equal(result.check.status,'ambiguous');assert.equal(result.check.resolved,undefined);assert.equal(result.reference,undefined);
});

test('photo-candidate selection has a five-second outer budget and timeout remains an honest ambiguity',async t=>{
 setup(t,true);const originalTimeout=AbortSignal.timeout;const deadlines:number[]=[];
 t.mock.method(AbortSignal,'timeout',(ms:number)=>{deadlines.push(ms);return originalTimeout(ms===5000?5:ms);});
 t.mock.method(globalThis,'fetch',async(raw:string|URL|Request,init?:RequestInit)=>{
  if(new URL(String(raw)).hostname==='dapi.kakao.com')return Response.json({documents:[doc,{...doc,id:'5678'}]});
  return new Promise<Response>((_resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Unbounded request')),100);const abort=()=>{clearTimeout(timer);reject(init?.signal?.reason);};if(init?.signal?.aborted)abort();else init?.signal?.addEventListener('abort',abort,{once:true});});
 });
 const result=await verifyDomesticPlace({...place,lat:undefined,lng:undefined},0);assert.equal(result.check.status,'ambiguous');assert.ok(deadlines.includes(5000));
});

test('generic Korean GPS fallback uses the actual coordinate address without a landmark ID or souvenirs',async t=>{
 setup(t);const fetch=t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{const url=new URL(String(raw));assert.ok(url.pathname.endsWith('/coord2address.json'));assert.equal(url.searchParams.get('x'),String(place.lng));return Response.json({documents:[{address:{address_name:'부산 사하구 감천동',region_1depth_name:'부산'},road_address:null}]});});
 const input={...place,name:'사진 촬영 위치',country_code:undefined,coordinate_source:'gps' as const};
 const result=await verifyDomesticPlace(input,0);assert.equal(result.check.status,'verified');assert.equal(result.check.resolved?.lat,place.lat);assert.equal(result.check.resolved?.lng,place.lng);assert.equal(result.check.resolved?.country_code,'KR');assert.equal(result.check.resolved?.coordinate_source,'gps');assert.equal(result.check.resolved?.name,'부산 사하구 감천동');assert.equal(result.reference,undefined);assert.equal(result.allowSouvenirs,false);
 assert.equal((await verifyDomesticPlace(result.check.resolved!,0)).check.status,'verified');assert.equal(fetch.mock.callCount(),2);
});

test('GPS reverse-geo failures do not invent a Korean country or a nearby POI',async t=>{
 setup(t);const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[]}));
 const input={...place,name:'사진 촬영 위치',country_code:undefined,coordinate_source:'gps' as const};const result=await verifyDomesticPlace(input,0);
 assert.equal(result.check.status,'unverified');assert.equal(result.check.resolved,undefined);assert.equal(result.reference,undefined);assert.equal(result.allowSouvenirs,false);
 const foreign=await verifyDomesticPlace({...input,lat:48.85,lng:2.3,region:'해외 촬영 위치'},0);assert.equal(foreign.check.resolved,undefined);assert.equal(fetch.mock.callCount(),1);
});

test('country text inside proper names and generic landmark cores are not discarded as location prefixes',async t=>{
 setup(t);let document={...doc,place_name:'민속촌',address_name:'경기 용인시',category_name:'음식점'};
 t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[document]}));
 const result=await verifyDomesticPlace({...place,name:'한국민속촌',region:'대한민국 경기 용인시',lat:undefined,lng:undefined},0);assert.equal(result.check.status,'mismatch');
 document={...doc,place_name:'역사박물관',address_name:'서울 종로구',category_name:'문화시설 > 박물관'};
 assert.equal((await verifyDomesticPlace({...place,name:'서울역사박물관',region:'대한민국 서울',lat:undefined,lng:undefined},0)).check.status,'mismatch');
});

test('GPS source always keeps its actual coordinate address rather than a generic or guessed landmark name',async t=>{
 setup(t);t.mock.method(globalThis,'fetch',async(raw:string|URL|Request)=>{assert.ok(new URL(String(raw)).pathname.endsWith('/coord2address.json'));return Response.json({documents:[{address:{address_name:'부산 사하구 감내2로 203',region_1depth_name:'부산'}}]});});
 for(const name of ['사진 촬영 위치','사진 속 이름을 잘못 추측한 명소','부산 사하구 감내2로 203']){
  const result=await verifyDomesticPlace({...place,name,coordinate_source:'gps'},0);
  assert.equal(result.check.status,'verified');assert.equal(result.check.resolved?.name,'부산 사하구 감내2로 203');assert.equal(result.check.resolved?.lat,place.lat);assert.equal(result.reference,undefined);assert.equal(result.allowSouvenirs,false);
 }
});

test('a foreign reverse-geocoded address is not accepted as a Korean GPS visit',async t=>{
 setup(t);t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[{address:{address_name:'Tokyo Shinjuku',region_1depth_name:'Tokyo'}}]}));
 const result=await verifyDomesticPlace({...place,name:'사진 촬영 위치',country_code:undefined,coordinate_source:'gps'},0);
 assert.equal(result.check.status,'unverified');assert.equal(result.check.resolved,undefined);
});

test('missing provider coordinates never become invented zeros during AI-coordinate correction',async t=>{
 setup(t);let x:unknown=null;t.mock.method(globalThis,'fetch',async()=>Response.json({documents:[{...doc,x}]}));
 for(const invalid of [null,'',false]){x=invalid;const result=await verifyDomesticPlace({...place,coordinate_source:'ai'},0);assert.equal(result.check.resolved,undefined);assert.equal(result.reference,undefined);}
});
