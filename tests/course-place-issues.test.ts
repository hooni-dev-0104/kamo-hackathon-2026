import test from 'node:test';
import assert from 'node:assert/strict';
import {POST} from '../app/api/course/route';
import {PreflightPlaceCheckSchema} from '../lib/preflight-types';

test('unverified domestic photo places return structured 422 issues before LLM generation',async t=>{
 const previous=process.env.KAKAO_REST_KEY;process.env.KAKAO_REST_KEY='test-key';
 t.after(()=>{if(previous===undefined)delete process.env.KAKAO_REST_KEY;else process.env.KAKAO_REST_KEY=previous;});
 t.mock.method(globalThis,'fetch',async(input:string|URL|Request)=>{
  const url=new URL(String(input));assert.equal(url.hostname,'dapi.kakao.com');
  if(url.searchParams.get('query')==='서울역')return Response.json({documents:[{id:'origin-1',place_name:'서울역',address_name:'서울 용산구',category_name:'교통 > 기차역',x:'126.97',y:'37.55'}]});
  return Response.json({documents:[]});
 });
 const response=await POST(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({places:[{name:'없는 방문 장소',region:'대한민국 서울',country_code:'KR',lat:37.5,lng:127,confidence:1,reason:'수동 선택'}],origin:'서울역',departureTime:'09:00',dayCount:1})}));
 const result=await response.json();assert.equal(response.status,422);assert.equal(result.isDemo,undefined);
 assert.match(result.error,/사진 장소/);assert.equal(result.issues.length,1);assert.equal(result.issues[0].index,0);
 assert.ok(PreflightPlaceCheckSchema.safeParse(result.issues[0]).success);assert.equal(result.issues[0].status,'unverified');
});
