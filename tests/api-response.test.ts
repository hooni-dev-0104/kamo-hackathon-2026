import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiResponseError, readApiResponse } from '../lib/api-response';

test('HTML platform errors never expose a raw JSON parsing error or markup', async () => {
 for (const status of [200, 404, 413, 429, 502, 504]) {
  const response=new Response('<!DOCTYPE html><html>private server details</html>',{status,headers:{'content-type':'text/html'}});
  await assert.rejects(readApiResponse(response,'사진 분석'),error=>error instanceof Error && error.message.startsWith('사진 분석:') && !/Unexpected token|DOCTYPE|private/.test(error.message));
 }
});
test('truncated and mislabeled JSON yields a recoverable Korean error',async()=>{
 for(const body of ['','{"course":','<!DOCTYPE html>'])await assert.rejects(readApiResponse(new Response(body,{headers:{'content-type':'application/json'}})),/새로고침/);
});
test('JSON API errors preserve actionable validation messages and success data remains unchanged',async()=>{
 await assert.rejects(readApiResponse(Response.json({error:'출발지를 확인해 주세요.'},{status:422}),'일정 생성'),/출발지를 확인/);
 assert.deepEqual(await readApiResponse(Response.json({ok:true})),{ok:true});
 assert.deepEqual(await readApiResponse(new Response('{"ok":true}',{headers:{'content-type':'application/vnd.api+json; charset=utf-8'}})),{ok:true});
});

test('structured generation error code survives parsing for actionable UI recovery', async()=>{
 await assert.rejects(readApiResponse(Response.json({error:'여행일수를 늘려 주세요.',code:'priority_unreachable'},{status:422}),'일정 생성'),error=>error instanceof ApiResponseError&&error.status===422&&error.code==='priority_unreachable'&&error.message.includes('여행일수'));
});
