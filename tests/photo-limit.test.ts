import assert from 'node:assert/strict';
import test from 'node:test';
import { CourseInputSchema } from '../lib/course';
import { CourseSchema } from '../lib/types';
import { getSample } from '../lib/samples';
import { POST as course } from '../app/api/course/route';
import { POST as preflight } from '../app/api/preflight/route';

const place=getSample('busan').place;
const input={origin:'서울역',departureTime:'09:00',places:Array.from({length:4},()=>place),photo_place_indices:[0,1,2,3]};
test('new trips accept four photos and reject a fifth even when photos share one place',async t=>{
 assert.equal(CourseInputSchema.safeParse(input).success,true);
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new Error('No provider calls for invalid photo count');});
 for(const payload of [{...input,places:[...input.places,place],photo_place_indices:[0,1,2,3,4]},{...input,places:[place],photo_place_indices:[0,0,0,0,0]}]){
  assert.equal(CourseInputSchema.safeParse(payload).success,false);
  for(const handler of [course,preflight]){
   const response=await handler(new Request('http://localhost/api/test',{method:'POST',body:JSON.stringify(payload)}));
   assert.equal(response.status,400);assert.match((await response.json()).error,/1~4/);
  }
 }
 assert.equal(fetch.mock.callCount(),0);
});
test('previously saved five-photo trips remain readable',()=>{
 const legacy={...getSample('busan'),places:Array.from({length:5},()=>place),photo_place_indices:[0,1,2,3,4]};
 assert.equal(CourseSchema.safeParse(legacy).success,true);
});
