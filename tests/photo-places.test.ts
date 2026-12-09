import test from 'node:test';
import assert from 'node:assert/strict';
import { mapPhotoPlaces, mapResolvedPhotoPlaces } from '../lib/photo-places';
import { getTripScope } from '../lib/place-scope';
import type { PlaceGuess } from '../lib/types';
const base: PlaceGuess = { name: '같은 명소', region: '같은 지역', country_code: 'KR', lat: 37.5, lng: 127, confidence: .9, reason: '사진' };

test('same-name KR and CN photos remain separate and mixed before any deduplication', () => {
  const selected = [base, { ...base, country_code: 'CN' }];
  assert.equal(getTripScope(selected), 'mixed');
  const result = mapPhotoPlaces(selected);
  assert.deepEqual(result.indices, [0, 1]);
  assert.equal(getTripScope(result.places), 'mixed');
});
test('same-name places with distinct coordinates stay separate', () => {
  assert.deepEqual(mapPhotoPlaces([base, { ...base, lat: 37.51 }]).indices, [0, 1]);
});
test('duplicate photos retain original-order indices [0,0,1]', () => {
  const result = mapPhotoPlaces([base, { ...base, name: '  같은   명소 ' }, { ...base, name: '다른 명소' }]);
  assert.equal(result.places.length, 2);
  assert.deepEqual(result.indices, [0, 0, 1]);
});
test('nearby same-country coordinates merge only inside 100 meters', () => {
  assert.deepEqual(mapPhotoPlaces([base, { ...base, lat: 37.5005 }]).indices, [0, 0]);
  assert.deepEqual(mapPhotoPlaces([base, { ...base, lat: 37.501 }]).indices, [0, 1]);
});
test('missing or partial coordinates never merge with located photos', () => {
  assert.deepEqual(mapPhotoPlaces([base, { ...base, lat: undefined, lng: undefined }, { ...base, lng: undefined }]).indices, [0, 1, 2]);
});
test('unknown places do not merge and null retains its photo position', () => {
  const unknown = { ...base, country_code: undefined, lat: undefined, lng: undefined };
  const result = mapPhotoPlaces([unknown, null, unknown]);
  assert.deepEqual(result.indices, [0, -1, 1]);
  assert.equal(getTripScope(result.places), 'unknown');
});
test('different foreign countries and absent country evidence are conservative', () => {
  assert.deepEqual(mapPhotoPlaces([{ ...base, country_code: 'CN' }, { ...base, country_code: 'JP' }]).indices, [0, 1]);
  assert.deepEqual(mapPhotoPlaces([base, { ...base, country_code: undefined }]).indices, [0, 1]);
});
test('manual duplicate places without coordinates can share one visit', () => {
  const manual = { ...base, lat: undefined, lng: undefined };
  assert.deepEqual(mapPhotoPlaces([manual, manual]).indices, [0, 0]);
});

test('canonical lookup merges originally different regions while preserving every photo', () => {
  const originals = [base, { ...base, region: '다른 지역 표기' }, { ...base, name: '다른 명소' }];
  const originalMapping = mapPhotoPlaces([originals[0], originals[1], originals[0], originals[2]]);
  assert.deepEqual(originalMapping.indices, [0, 1, 0, 2]);
  const canonicalPlaces = [base, { ...base }, originals[2]];
  const result = mapResolvedPhotoPlaces(canonicalPlaces, originalMapping.indices);
  assert.equal(result.places.length, 2);
  assert.deepEqual(result.indices, [0, 0, 0, 1]);
  assert.equal(result.indices.length, originalMapping.indices.length);
});
test('canonical mapping preserves selected photo order rather than lookup array order', () => {
  const result = mapResolvedPhotoPlaces([base, { ...base, name: '다른 명소' }], [1, 0, 1]);
  assert.equal(result.places[0].name, '다른 명소');
  assert.deepEqual(result.indices, [0, 1, 0]);
});
test('canonical mapping rejects broken photo references', () => {
  assert.throws(() => mapResolvedPhotoPlaces([base], [1]));
  assert.throws(() => mapResolvedPhotoPlaces([base], [-1]));
});
test('photo priority order determines each unique place priority and preserves duplicate photos', () => {
  const other = { ...base, name: '두 번째 장소' };
  const original = mapPhotoPlaces([base, other, base]);
  assert.equal(original.places[0].name, base.name);
  const reprioritized = mapPhotoPlaces([other, base, base]);
  assert.equal(reprioritized.places[0].name, other.name);
  assert.deepEqual(reprioritized.indices, [0, 1, 1]);
  const canonical = mapResolvedPhotoPlaces(reprioritized.places, reprioritized.indices);
  assert.equal(canonical.places[0].name, other.name);
  assert.deepEqual(canonical.indices, [0, 1, 1]);
});
