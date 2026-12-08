import 'server-only';
import { z } from 'zod';
import type { CourseStop, PlaceGuess } from './types';

export type NearbyPlace = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  type: Exclude<CourseStop['type'], 'transport'>;
  category: string;
  distance: number;
};

const DocumentSchema = z.object({
  id: z.string(), place_name: z.string().min(1), address_name: z.string(),
  road_address_name: z.string().optional(), category_name: z.string(),
  x: z.coerce.number().min(-180).max(180), y: z.coerce.number().min(-90).max(90),
  distance: z.coerce.number().nonnegative().optional(),
});

async function search(path: 'keyword' | 'category', params: Record<string, string>, signal?: AbortSignal) {
  if (!process.env.KAKAO_REST_KEY) throw new Error('장소 검색 설정이 필요합니다.');
  const response = await fetch(`https://dapi.kakao.com/v2/local/search/${path}.json?${new URLSearchParams(params)}`, {
    headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_KEY}` },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('주변 장소를 불러오지 못했습니다.');
  return z.object({ documents: z.array(DocumentSchema) }).parse(await response.json()).documents;
}

export async function resolveCoursePlace(place: PlaceGuess, signal?: AbortSignal): Promise<PlaceGuess & { lat: number; lng: number }> {
  if (place.lat !== undefined && place.lng !== undefined) return { ...place, lat: place.lat, lng: place.lng };
  const [match] = await search('keyword', { query: `${place.region} ${place.name}`.trim(), size: '1' }, signal);
  if (!match) throw new Error('장소의 위치를 확인하지 못했습니다. 다른 후보를 선택해 주세요.');
  return { ...place, lat: match.y, lng: match.x };
}

export async function searchNearbyPlaces(place: PlaceGuess & { lat: number; lng: number }, signal?: AbortSignal): Promise<NearbyPlace[]> {
  const center = { x: String(place.lng), y: String(place.lat), radius: '2000', sort: 'distance', size: '8' };
  const searches: { path: 'category' | 'keyword'; params: Record<string, string>; type: NearbyPlace['type'] }[] = [
    { path: 'category', params: { category_group_code: 'FD6' }, type: 'food' },
    { path: 'category', params: { category_group_code: 'AT4' }, type: 'sight' },
    { path: 'category', params: { category_group_code: 'CE7' }, type: 'cafe' },
    ...['특산품', '기념품', '전통시장'].map(query => ({ path: 'keyword' as const, params: { query }, type: 'souvenir' as const })),
  ];
  const results = await Promise.allSettled(searches.map(async ({ path, params, type }) =>
    (await search(path, { ...center, ...params }, signal)).filter(document => document.distance !== undefined && document.distance <= 2000).map(document => ({
      id: document.id, name: document.place_name, address: document.road_address_name || document.address_name,
      lat: document.y, lng: document.x, type, category: document.category_name, distance: document.distance!,
    }))));
  const unique = new Map<string, NearbyPlace>();
  for (const result of results) if (result.status === 'fulfilled') {
    for (const place of result.value) unique.set(`${place.id}:${place.type}`, place);
  }
  const candidates = [...unique.values()];

  return candidates;
}

export async function collectDomesticPlaces(places: PlaceGuess[], signal?: AbortSignal) {
  const resolved: (PlaceGuess & { lat: number; lng: number })[] = new Array(places.length);
  const pools: NearbyPlace[][] = new Array(places.length);
  let cursor = 0;
  // Two anchor jobs, each with at most six category/keyword requests, bound fan-out.
  await Promise.all(Array.from({ length: Math.min(2, places.length) }, async () => {
    while (cursor < places.length) {
      const index = cursor++;
      resolved[index] = await resolveCoursePlace(places[index], signal);
      const candidates = await searchNearbyPlaces(resolved[index], signal);
      pools[index] = (['food', 'sight', 'cafe', 'souvenir'] as const).flatMap(type => candidates.filter(place => place.type === type).slice(0, 2));
    }
  }));
  const unique = new Map<string, NearbyPlace>();
  for (const place of pools.flat()) unique.set(`${place.id}:${place.type}`, place);
  if (!unique.size) throw new Error('국내 주변 장소 정보를 불러오지 못했습니다.');
  return { places: resolved, candidates: [...unique.values()] };
}
