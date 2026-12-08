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
test('course demo uses selected cached region',async()=>{const response=await course(new Request('http://localhost/api/course?demo=1',{method:'POST',body:JSON.stringify({place:getSample('busan').place})}));const result=await response.json();assert.equal(result.isDemo,true);assert.equal(result.course.place.region,'부산');});
test('invalid course input is rejected before providers',async()=>{const response=await course(new Request('http://localhost/api/course',{method:'POST',body:JSON.stringify({place:{lat:999}})}));assert.equal(response.status,400);});
test('save rejects cross-origin writes and invalid course',async()=>{const cross=await save(new Request('http://localhost/api/courses',{method:'POST',headers:{origin:'https://evil.example'},body:'{}'}));assert.equal(cross.status,403);const invalid=await save(new Request('http://localhost/api/courses',{method:'POST',body:'{}'}));assert.equal(invalid.status,400);});
