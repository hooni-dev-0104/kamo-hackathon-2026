import test from 'node:test';
import assert from 'node:assert/strict';
import { isUsablePhotoCandidate, selectPhotoCandidate } from '../lib/photo-candidate';
import type { PlaceGuess } from '../lib/types';
const known:PlaceGuess={name:'에펠탑',region:'프랑스 파리',country_code:'FR',confidence:.4,reason:'사진의 철제 구조로 추정'};

test('selects strongest usable candidate even below old 0.7 confirmation threshold',()=>{
  const lower={...known,name:'도쿄타워',region:'일본 도쿄',country_code:'JP',confidence:.2};
  assert.equal(selectPhotoCandidate([lower,known]),known);
  assert.equal(known.confidence,.4);
});
test('zero confidence and generic names never displace a usable named candidate',()=>{
  for(const name of ['위치를 알 수 없는 풍경','미확인','Unknown location','풍경','해변','   ']) {
    assert.equal(isUsablePhotoCandidate({...known,name,confidence:1}),false);
  }
  assert.equal(selectPhotoCandidate([{...known,name:'다른 곳',confidence:0},known]),known);
  assert.equal(selectPhotoCandidate([{...known,confidence:0}]),null);
});
test('does not infer country from coordinates or generic overseas region',()=>{
  assert.equal(selectPhotoCandidate([{...known,country_code:undefined,region:'위치 불명',lat:48.858,lng:2.294}]),null);
  assert.equal(selectPhotoCandidate([{...known,country_code:'ZZ',region:'해외',lat:48.858,lng:2.294}]),null);
  assert.ok(selectPhotoCandidate([{...known,country_code:undefined}]));
});
test('generic photo-point labels are never selected while an actual GPS address is usable',()=>{
  const gps:PlaceGuess={...known,name:'사진 촬영 위치',region:'대한민국 서울',country_code:'KR',coordinate_source:'gps',lat:37.5,lng:127,confidence:1};
  assert.equal(selectPhotoCandidate([gps]),null);
  const address={...gps,name:'서울특별시 중구 태평로1가'};assert.equal(selectPhotoCandidate([address]),address);
  assert.equal(selectPhotoCandidate([{...gps,coordinate_source:'ai'}]),null);
  assert.equal(selectPhotoCandidate([{...gps,coordinate_source:undefined}]),null);
  assert.equal(selectPhotoCandidate([{...gps,country_code:undefined}]),null);
  assert.equal(selectPhotoCandidate([{...gps,lat:undefined}]),null);
});
test('candidate selection does not reorder or mutate source candidates',()=>{
  const higher={...known,confidence:.8};const list=[known,higher];
  assert.equal(selectPhotoCandidate(list),higher);
  assert.deepEqual(list,[known,higher]);
});
