import test from 'node:test';
import assert from 'node:assert/strict';
import { textWaypoint, waypointValidationMessage } from '../lib/waypoint-input';

test('text waypoints preserve domestic/foreign intent without inventing coordinates',()=>{
  const domestic=textWaypoint('광장시장','domestic');
  const overseas=textWaypoint('프랑스 파리 루브르','international');
  assert.equal(domestic.country_code,'KR');
  assert.equal(overseas.region,'해외');
  assert.equal(overseas.country_code,undefined);
  assert.equal(domestic.lat,undefined);
  assert.equal(overseas.lng,undefined);
});
test('blank drafts and fourth text waypoint cannot silently enter generation',()=>{
  assert.ok(waypointValidationMessage([textWaypoint('  ','domestic')],[]));
  assert.ok(waypointValidationMessage(Array.from({length:4},(_,i)=>textWaypoint(`경유지${i}`,'domestic')),[]));
  assert.equal(waypointValidationMessage([],[]),null);
});
test('same normalized name and region cannot duplicate photos or text waypoints',()=>{
  const original=textWaypoint('광장 시장','domestic');
  const repeated=textWaypoint('  광장   시장 ','domestic');
  assert.ok(waypointValidationMessage([repeated],[original]));
  assert.ok(waypointValidationMessage([original,repeated],[]));
});
test('distinct venues at identical coordinates remain independent text waypoints',()=>{
  const first={...textWaypoint('박물관','domestic'),lat:37.5,lng:127};
  const second={...textWaypoint('박물관 카페','domestic'),lat:37.5,lng:127};
  assert.equal(waypointValidationMessage([second],[first]),null);
});
