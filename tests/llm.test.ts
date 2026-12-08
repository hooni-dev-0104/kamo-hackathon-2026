import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { generateJSON } from '../lib/llm';

const envKeys = ['GEMINI_API_KEY','GEMINI_MODEL','FALLBACK_BASE_URL','FALLBACK_API_KEY','FALLBACK_MODEL','FALLBACK_SUPPORTS_VISION'];
function setup() {
 const previous = Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
 Object.assign(process.env,{GEMINI_API_KEY:'test',GEMINI_MODEL:'test',FALLBACK_BASE_URL:'https://fallback.example/v1',FALLBACK_API_KEY:'test',FALLBACK_MODEL:'test'});
 delete process.env.FALLBACK_SUPPORTS_VISION;
 const fetchBefore=global.fetch;
 return ()=>{global.fetch=fetchBefore;for(const k of envKeys) { if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k]; }};
}
test('429 switches provider, optional schema fields use null and validation removes them',async()=>{
 const restore=setup();let calls=0;
 try {
 global.fetch=async(_url,init)=>{calls++;if(calls===1)return new Response('',{status:429});const request=JSON.parse(init!.body as string);assert.deepEqual(request.response_format.json_schema.schema.required,['name','lat']);assert.equal(request.response_format.json_schema.strict,true);return Response.json({choices:[{message:{content:JSON.stringify({name:'제주',lat:null})}}]});};
 assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({name:z.string(),lat:z.number().optional()})}),{name:'제주'});assert.equal(calls,2);
 }finally{restore();}
});
test('invalid JSON retries once on primary provider',async()=>{
 const restore=setup();let calls=0;
 try{global.fetch=async()=>Response.json({candidates:[{content:{parts:[{text:++calls===1?'bad':'{"ok":true}'}]}}]});assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({ok:z.boolean()})}),{ok:true});assert.equal(calls,2);}finally{restore();}
});
test('text-only fallback never receives a vision request',async()=>{
 const restore=setup();let calls=0;
 try{global.fetch=async()=>{calls++;return new Response('',{status:429});};await assert.rejects(generateJSON({prompt:'test',schema:z.object({ok:z.boolean()}),image:{data:'eA==',mimeType:'image/jpeg'}}));assert.equal(calls,1);}finally{restore();}
});
test('semantic validation participates in bounded retry',async()=>{
 const restore=setup();let calls=0;
 try{global.fetch=async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify({name:++calls===1?'invented':'known'})}]}}]});assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({name:z.string()}),validate:v=>{if(v.name!=='known')throw Error('Unknown place');return v;}}),{name:'known'});assert.equal(calls,2);}finally{restore();}
});
test('provider schema avoids oversized grammar while local Zod bounds remain enforced',async()=>{
 const restore=setup();let calls=0;
 try{global.fetch=async(_url,init)=>{const request=JSON.parse(init!.body as string);assert.equal(request.generationConfig.responseJsonSchema.properties.name.maxLength,undefined);calls++;return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({name:calls===1?'too-long':'ok'})}]}}]});};assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({name:z.string().max(2)})}),{name:'ok'});assert.equal(calls,2);}finally{restore();}
});
