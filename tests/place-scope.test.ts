import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyPlace,getTripScope} from '../lib/place-scope';
import {CourseInputSchema} from '../lib/course';
import {PlaceGuessSchema,type PlaceGuess} from '../lib/types';
const place:PlaceGuess={name:'명소',region:'지역 불명',confidence:0.5,reason:'사진'};
test('explicit country and region outrank coarse coordinate classification',()=>{
 assert.equal(classifyPlace({...place,country_code:'KR'}),'domestic');
 assert.equal(classifyPlace({...place,country_code:'JP',lat:34,lng:129}),'international');
 assert.equal(classifyPlace({...place,region:'일본 대마도',lat:34,lng:129}),'international');
 assert.equal(classifyPlace({...place,region:'대한민국 서울'}),'domestic');
 assert.equal(classifyPlace({...place,region:'해외 파리'}),'international');
 assert.equal(classifyPlace({...place,region:'프랑스 파리'}),'international');
 assert.equal(classifyPlace({...place,lat:35.1,lng:129.1}),'domestic');
 assert.equal(classifyPlace({...place,lat:48.8,lng:2.3}),'international');
 assert.equal(classifyPlace({...place,region:'도시'}),'unknown');
 assert.equal(classifyPlace({...place,country_code:'ZZ'}),'unknown');
 assert.equal(PlaceGuessSchema.safeParse({...place,country_code:'kr'}).success,false);
});
test('mixed and unknown trips never silently choose a provider lane',()=>{
 const domestic={...place,country_code:'KR'},foreign={...place,country_code:'FR'};
 assert.equal(getTripScope([domestic,foreign]),'mixed');
 assert.equal(getTripScope([domestic,place]),'unknown');
 assert.equal(getTripScope([domestic,foreign,place]),'mixed');
 assert.equal(getTripScope([]),'unknown');
 assert.equal(getTripScope([foreign]),'international');
 const normalized=CourseInputSchema.parse({places:[{...place,country_code:'ZZ'}],origin:'서울',departureTime:'07:00'});
 assert.equal(normalized.places[0].country_code,undefined);
});

test('unresolved GPS inside the coarse Korea rectangle requires country confirmation',()=>{
 const gps={name:'사진 촬영 위치',region:'사진에 기록된 위치',lat:34.2,lng:129.3,confidence:1,reason:'GPS coordinates only'};
 assert.equal(classifyPlace(gps),'unknown');
 assert.equal(getTripScope([gps,{...place,country_code:'JP'}]),'unknown');
 assert.equal(classifyPlace({...gps,country_code:'KR'}),'domestic');
});
