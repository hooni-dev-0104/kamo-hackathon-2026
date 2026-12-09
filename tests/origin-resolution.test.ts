import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveOrigin, OriginResolutionError } from '../lib/kakao';
const document=(name:string,x='127.07175288086619',y='37.35178948947869')=>({id:'1667448318',place_name:name,address_name:'경기 용인시',road_address_name:'경기 용인시 수지구 호수로96번길 7',category_name:'기업',x,y});
test('campus origin uses searched Yongin coordinates and excludes its parking lot',async t=>{
 const prior=process.env.KAKAO_REST_KEY;process.env.KAKAO_REST_KEY='test';t.after(()=>{if(prior===undefined)delete process.env.KAKAO_REST_KEY;else process.env.KAKAO_REST_KEY=prior;});
 t.mock.method(globalThis,'fetch',async(input:string|URL|Request)=>{assert.equal(new URL(String(input)).searchParams.get('query'),'카카오 AI 캠퍼스');return Response.json({documents:[document('카카오 AI 캠퍼스'),document('카카오 AI 캠퍼스 주차장')]});});
 const origin=await resolveOrigin('카카오 AI 캠퍼스');assert.equal(origin.lat,37.35178948947869);assert.equal(origin.lng,127.07175288086619);assert.match(origin.address,/용인/);
});
test('ambiguous or missing origins never silently use the first result',async t=>{
 const prior=process.env.KAKAO_REST_KEY;process.env.KAKAO_REST_KEY='test';t.after(()=>{if(prior===undefined)delete process.env.KAKAO_REST_KEY;else process.env.KAKAO_REST_KEY=prior;});
 let docs=[document('중앙공원','127','37'),document('중앙공원','129','35')];t.mock.method(globalThis,'fetch',async()=>Response.json({documents:docs}));
 await assert.rejects(resolveOrigin('중앙공원'),OriginResolutionError);docs=[];await assert.rejects(resolveOrigin('없는 출발지'),OriginResolutionError);
});
