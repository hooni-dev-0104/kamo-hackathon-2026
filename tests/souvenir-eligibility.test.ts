import assert from 'node:assert/strict';
import test from 'node:test';
import { collectDomesticPlaces, isTouristAttractionCategory, isVerifiedAttraction, searchNearbyPlaces } from '../lib/kakao';

const attraction = { name: '감천문화마을', region: '대한민국 부산', lat: 35.0975, lng: 129.0106, confidence: 0.9, reason: '사진' };
const office = { ...attraction, name: '일반 사무실', lat: 35.16, lng: 129.06 };
const document = { id: 'attraction', place_name: attraction.name, address_name: '부산광역시 사하구', category_name: '여행 > 관광명소 > 체험여행', category_group_code: 'AT4', x: attraction.lng, y: attraction.lat, distance: 0 };

test('only actual attraction categories permit souvenirs, never ordinary food or residences', () => {
  for (const category of ['여행 > 관광명소 > 체험여행', '여행 > 관광,명소 > 문화유적', '문화,예술 > 문화시설 > 박물관', '문화,예술 > 미술관']) {
    assert.equal(isTouristAttractionCategory(category), true, category);
  }
  assert.equal(isTouristAttractionCategory('여행 > 역사문화', 'AT4'), true);
  assert.equal(isTouristAttractionCategory('여행 > 관광,명소', ''), true);
  for (const category of ['음식점 > 한식', '음식점 > 카페', '부동산 > 주거시설 > 아파트', '서비스 > 회사', '쇼핑 > 기념품', '', '박물관 카페']) {
    assert.equal(isTouristAttractionCategory(category), false, category);
  }
  assert.equal(isTouristAttractionCategory('음식점 > 카페', 'AT4'), false);
});

test('attraction evidence requires normalized name match and actual nearby coordinates', () => {
  assert.equal(isVerifiedAttraction(attraction, document), true);
  assert.equal(isVerifiedAttraction({ ...attraction, name: '감천 문화마을' }, document), true);
  assert.equal(isVerifiedAttraction({ ...attraction, name: '감천문화마을 입구' }, document), false);
  assert.equal(isVerifiedAttraction({ ...attraction, name: '감천문화마을 카페' }, document), false);
  assert.equal(isVerifiedAttraction(attraction, { ...document, place_name: '다른 관광지' }), false);
  assert.equal(isVerifiedAttraction(attraction, { ...document, y: attraction.lat + 0.003 }), false);
  assert.equal(isVerifiedAttraction(attraction, { ...document, category_name: '음식점 > 카페', category_group_code: 'CE7' }), false);
});

function mockSearch(handler: (url: URL) => unknown[]) {
  const previousKey = process.env.KAKAO_REST_KEY;
  const previousFetch = global.fetch;
  const urls: URL[] = [];
  process.env.KAKAO_REST_KEY = 'test';
  global.fetch = async input => { const url = new URL(String(input)); urls.push(url); return Response.json({ documents: handler(url) }); };
  return { urls, restore() { global.fetch = previousFetch; if (previousKey === undefined) delete process.env.KAKAO_REST_KEY; else process.env.KAKAO_REST_KEY = previousKey; } };
}
function nearby(url: URL) {
  const kind = url.searchParams.get('category_group_code') ?? 'souvenir';
  return [{ ...document, id: kind, place_name: `주변 ${kind}`, distance: 100 }];
}

test('unverified anchors skip souvenir keyword calls and return no souvenir candidates', async () => {
  const mock = mockSearch(url => url.pathname.includes('/keyword') ? [] : nearby(url));
  try {
    const result = await collectDomesticPlaces([office]);
    assert.equal(result.allowSouvenirs, false);
    assert.equal(result.candidates.some(place => place.type === 'souvenir'), false);
    assert.equal(mock.urls.some(url => ['특산품', '기념품', '전통시장'].includes(url.searchParams.get('query') ?? '')), false);
  } finally { mock.restore(); }
});

test('one verified attraction permits souvenirs only around that anchor and preserves origin', async () => {
  const mock = mockSearch(url => {
    const query = url.searchParams.get('query');
    if (query === '부산역') return [{ ...document, id: 'origin', place_name: '부산역', x: 129.0403, y: 35.1152 }];
    if (query?.includes(attraction.name)) return [document];
    if (query?.includes(office.name)) return [{ ...document, id: 'office', place_name: office.name, x: office.lng, y: office.lat, category_name: '서비스 > 회사', category_group_code: '' }];
    return nearby(url);
  });
  try {
    const result = await collectDomesticPlaces([office, attraction], undefined, '부산역');
    assert.equal(result.allowSouvenirs, true);
    assert.equal(result.origin?.name, '부산역');
    assert.equal(result.origin?.lat, 35.1152);
    assert.equal(result.candidates.some(place => place.type === 'souvenir'), true);
    const souvenirRequests = mock.urls.filter(url => ['특산품', '기념품', '전통시장'].includes(url.searchParams.get('query') ?? ''));
    assert.equal(souvenirRequests.length, 3);
    assert.ok(souvenirRequests.every(url => url.searchParams.get('x') === String(attraction.lng) && url.searchParams.get('y') === String(attraction.lat)));
  } finally { mock.restore(); }
});

test('coordinate resolution reuses category evidence from the same keyword result', async () => {
  const mock = mockSearch(url => url.searchParams.get('query')?.includes(attraction.name) ? [document] : nearby(url));
  try {
    const result = await collectDomesticPlaces([{ ...attraction, lat: undefined, lng: undefined }]);
    assert.equal(result.allowSouvenirs, true);
    assert.equal(result.places[0].lat, attraction.lat);
    assert.equal(mock.urls.filter(url => url.searchParams.get('query')?.includes(attraction.name)).length, 1);
  } finally { mock.restore(); }
});

test('nearby search defaults to no souvenir calls without explicit eligibility', async () => {
  const mock = mockSearch(nearby);
  try {
    const places = await searchNearbyPlaces(attraction);
    assert.equal(mock.urls.length, 3);
    assert.equal(places.some(place => place.type === 'souvenir'), false);
  } finally { mock.restore(); }
});


test('a selected city or district is never a souvenir attraction even with an AT4 group', async () => {
  const city = { ...office, name: '일산', region: '대한민국 경기도 고양시', lat: 37.658, lng: 126.77 };
  const cityDocument = { ...document, place_name: city.name, x: city.lng, y: city.lat, category_name: '지명 > 행정구역 > 도시', category_group_code: 'AT4' };
  assert.equal(isVerifiedAttraction(city, cityDocument), false);
  const mock = mockSearch(url => url.searchParams.get('query')?.includes(city.name) ? [cityDocument] : nearby(url));
  try {
    const result = await collectDomesticPlaces([city]);
    assert.equal(result.allowSouvenirs, false);
    assert.equal(result.candidates.some(place => place.type === 'souvenir'), false);
    assert.equal(mock.urls.some(url => ['특산품', '기념품', '전통시장'].includes(url.searchParams.get('query') ?? '')), false);
  } finally { mock.restore(); }
});

test('a nearby attraction does not grant souvenir eligibility to an office anchor', async () => {
  const officeDocument = { ...document, place_name: office.name, x: office.lng, y: office.lat, category_name: '서비스 > 회사', category_group_code: '' };
  const neighboringAttraction = { ...document, place_name: '사무실 옆 박물관', x: office.lng, y: office.lat };
  const mock = mockSearch(url => url.searchParams.get('query')?.includes(office.name) ? [officeDocument, neighboringAttraction] : nearby(url));
  try {
    const result = await collectDomesticPlaces([office]);
    assert.equal(result.allowSouvenirs, false);
    assert.equal(result.candidates.some(place => place.type === 'souvenir'), false);
    assert.equal(mock.urls.some(url => ['특산품', '기념품', '전통시장'].includes(url.searchParams.get('query') ?? '')), false);
  } finally { mock.restore(); }
});


test('a city keyword returning only other named attractions remains ineligible', async () => {
  const city = { ...office, name: '일산', region: '대한민국 고양시', lat: undefined, lng: undefined };
  const mock = mockSearch(url => url.searchParams.get('query')?.includes(city.name)
    ? ['식사동 구제거리', 'DMZ 평화의 길4-1', '노래하는분수대'].map((name, index) => ({ ...document, id: `tourism-${index}`, place_name: name, category_name: '여행 > 관광,명소', category_group_code: index === 2 ? '' : 'AT4' }))
    : nearby(url));
  try {
    const result = await collectDomesticPlaces([city]);
    assert.equal(result.allowSouvenirs, false);
    assert.equal(result.candidates.some(place => place.type === 'souvenir'), false);
    assert.equal(mock.urls.some(url => ['특산품', '기념품', '전통시장'].includes(url.searchParams.get('query') ?? '')), false);
  } finally { mock.restore(); }
});
