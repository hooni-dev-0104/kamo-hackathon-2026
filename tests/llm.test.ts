import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { generateJSON } from '../lib/llm';

const envKeys = ['AI_PROVIDER','OPENAI_API_KEY','OPENAI_MODEL','GEMINI_API_KEY','GEMINI_MODEL','FALLBACK_BASE_URL','FALLBACK_API_KEY','FALLBACK_MODEL','FALLBACK_SUPPORTS_VISION'];
function setup() {
 const previous = Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
 Object.assign(process.env,{GEMINI_API_KEY:'test',GEMINI_MODEL:'test',FALLBACK_BASE_URL:'https://fallback.example/v1',FALLBACK_API_KEY:'test',FALLBACK_MODEL:'test'});
 delete process.env.FALLBACK_SUPPORTS_VISION;
 delete process.env.OPENAI_API_KEY;delete process.env.OPENAI_MODEL;delete process.env.AI_PROVIDER;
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

const completed = (text: string) => Response.json({status:'completed',output:[{type:'reasoning',summary:[]},{type:'message',content:[{type:'output_text',text}]}]});
test('OpenAI key selects Responses first with strict optional fields, image input and no storage',async()=>{
 const restore=setup();process.env.OPENAI_API_KEY='openai-test';let calls=0;
 try {
 global.fetch=async(url,init)=>{calls++;assert.equal(url,'https://api.openai.com/v1/responses');const request=JSON.parse(init!.body as string);
 assert.equal(request.model,'gpt-6.1-terra');assert.equal(request.store,false);assert.equal(request.reasoning.effort,'low');assert.equal(request.max_output_tokens,8192);
 assert.equal(request.text.format.type,'json_schema');assert.equal(request.text.format.strict,true);assert.deepEqual(request.text.format.schema.required,['name','lat']);assert.equal(request.text.format.schema.additionalProperties,false);
 assert.deepEqual(request.input[0].content[1],{type:'input_image',image_url:'data:image/jpeg;base64,eA==',detail:'auto'});
 return completed('{"name":"서울","lat":null}');};
 assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({name:z.string(),lat:z.number().optional()}),image:{data:'eA==',mimeType:'image/jpeg'}}),{name:'서울'});assert.equal(calls,1);
 }finally{restore();}
});
test('OpenAI custom model and semantic validation retry once before success',async()=>{
 const restore=setup();process.env.OPENAI_API_KEY='openai-test';process.env.OPENAI_MODEL='configured-model';let calls=0;
 try{global.fetch=async(_url,init)=>{assert.equal(JSON.parse(init!.body as string).model,'configured-model');return completed(JSON.stringify({name:++calls===1?'invented':'known'}));};
 assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({name:z.string()}),validate:value=>{if(value.name!=='known')throw Error('Unknown place');return value;}}),{name:'known'});assert.equal(calls,2);
 }finally{restore();}
});
test('OpenAI rate limit falls back to Gemini once without retrying quota error',async()=>{
 const restore=setup();process.env.OPENAI_API_KEY='openai-test';const urls:string[]=[];
 try{global.fetch=async url=>{urls.push(String(url));return urls.length===1?new Response('',{status:429}):Response.json({candidates:[{content:{parts:[{text:'{"ok":true}'}]}}]});};
 assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({ok:z.boolean()})}),{ok:true});assert.equal(urls.length,2);assert.match(urls[1],/generativelanguage/);
 }finally{restore();}
});
test('OpenAI refusal, incomplete and empty outputs never count as valid answers',async()=>{
 for(const invalid of [{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'no'},{type:'output_text',text:'{"ok":true}'}]}]},{status:'incomplete',output:[{type:'message',content:[{type:'output_text',text:'{"ok":true}'}]}]},{status:'completed',output:[]}]) {
 const restore=setup();process.env.OPENAI_API_KEY='openai-test';delete process.env.GEMINI_API_KEY;delete process.env.FALLBACK_API_KEY;let calls=0;
 try{global.fetch=async()=>{calls++;return Response.json(invalid);};await assert.rejects(generateJSON({prompt:'test',schema:z.object({ok:z.boolean()})}));assert.equal(calls,1);}finally{restore();}
 }
});
test('provider HTML and all configured secrets are excluded from thrown messages',async()=>{
 for(const html of [false,true]) {
 const restore=setup();process.env.OPENAI_API_KEY='openai-secret';process.env.GEMINI_API_KEY='gemini-secret';process.env.FALLBACK_API_KEY='fallback-secret';
 try{global.fetch=async()=>html?new Response('<html>private upstream details</html>',{status:502}):Response.json({error:{message:'openai-secret gemini-secret fallback-secret'}},{status:500});
 await assert.rejects(generateJSON({prompt:'test',schema:z.object({ok:z.boolean()})}),error=>{assert.ok(error instanceof Error);assert.doesNotMatch(error.message,/openai-secret|gemini-secret|fallback-secret|<html>|private upstream/);return true;});
 }finally{restore();}
 }
});
test('explicit Gemini selection skips OpenAI, and missing explicit OpenAI key fails without calls',async()=>{
 const restore=setup();let calls=0;
 try{process.env.OPENAI_API_KEY='openai-test';process.env.AI_PROVIDER='gemini';global.fetch=async url=>{calls++;assert.match(String(url),/generativelanguage/);return Response.json({candidates:[{content:{parts:[{text:'{"ok":true}'}]}}]});};
 await generateJSON({prompt:'test',schema:z.object({ok:z.boolean()})});assert.equal(calls,1);
 process.env.AI_PROVIDER='openai';delete process.env.OPENAI_API_KEY;await assert.rejects(generateJSON({prompt:'test',schema:z.object({ok:z.boolean()})}),/OpenAI API 설정/);assert.equal(calls,1);
 }finally{restore();}
});
test('already-aborted and mid-request aborted signals prevent additional provider attempts',async()=>{
 const restore=setup();process.env.OPENAI_API_KEY='openai-test';let calls=0;
 try{const controller=new AbortController();global.fetch=async(_url,init)=>{calls++;assert.ok(init?.signal);controller.abort();throw new Error('cancelled');};
 await assert.rejects(generateJSON({prompt:'test',schema:z.object({ok:z.boolean()}),signal:AbortSignal.abort()}),/취소/);assert.equal(calls,0);
 await assert.rejects(generateJSON({prompt:'test',schema:z.object({ok:z.boolean()}),signal:controller.signal}),/취소/);assert.equal(calls,1);
 }finally{restore();}
});


test('transport timeout and HTTP provider errors immediately use Gemini without a second OpenAI attempt',async()=>{
 for(const failure of ['abort','network',401,403,500,503] as const) {
 const restore=setup();process.env.OPENAI_API_KEY='openai-test';const urls:string[]=[];
 try{global.fetch=async url=>{urls.push(String(url));if(urls.length===1){if(failure==='abort')throw new DOMException('timed out','AbortError');if(failure==='network')throw new TypeError('fetch failed');return Response.json({error:{message:'provider failure'}},{status:failure});}return Response.json({candidates:[{content:{parts:[{text:'{"ok":true}'}]}}]});};
 assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({ok:z.boolean()})}),{ok:true});assert.equal(urls.length,2);assert.match(urls[0],/api.openai.com/);assert.match(urls[1],/generativelanguage/);
 }finally{restore();}
 }
});
test('malformed OpenAI JSON is an output error and retries once on the same provider',async()=>{
 const restore=setup();process.env.OPENAI_API_KEY='openai-test';let calls=0;
 try{global.fetch=async url=>{assert.equal(url,'https://api.openai.com/v1/responses');return completed(++calls===1?'bad':'{"ok":true}');};assert.deepEqual(await generateJSON({prompt:'test',schema:z.object({ok:z.boolean()})}),{ok:true});assert.equal(calls,2);}finally{restore();}
});
