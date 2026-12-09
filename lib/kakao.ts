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
  road_address_name: z.string().optional(), category_name: z.string(), category_group_code: z.string().optional(),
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

export class OriginResolutionError extends Error {}
export type ResolvedOrigin = { name: string; address: string; lat: number; lng: number };

export async function resolveOrigin(origin: string, signal?: AbortSignal): Promise<ResolvedOrigin> {
  const documents = await search('keyword', { query: origin.trim(), size: '15' }, signal);
  const normalize = (text: string) => text.replace(/\s+/g, '').toLowerCase();
  const exact = documents.filter(place => normalize(place.place_name) === normalize(origin));
  const matches = exact.length ? exact : documents;
  if (matches.length !== 1) throw new OriginResolutionError('출발지 위치를 하나로 확인하지 못했습니다. 지역과 정확한 장소명을 함께 입력해 주세요.');
  const match = matches[0];
  return { name: match.place_name, address: match.road_address_name || match.address_name, lat: match.y, lng: match.x };
}

export function isTouristAttractionCategory(category: string, groupCode?: string): boolean {
  // Food/retail/office/residential labels are never tourism evidence on their own.
  if (/음식점|카페|커피|주택|아파트|오피스텔|사무실|회사|행정구역|행정동|법정동|시군구|읍면동/.test(category)) return false;
  if (category.split('>').some(part => /^(지명|도시|지역|국가)$/.test(part.trim()))) return false;
  return groupCode === 'AT4' || category.split('>').some(part => /^(관광(?:명소)?|관광,\s*명소|명소|문화유적|박물관|미술관)$/.test(part.trim()));
}

function normalizePlaceName(name: string): string {
  return name.toLowerCase().replace(/[\s\p{P}]/gu, '');
}

type PlaceDocument = z.infer<typeof DocumentSchema>;
export function isVerifiedAttraction(anchor: PlaceGuess & { lat: number; lng: number }, document: Pick<PlaceDocument, 'place_name' | 'x' | 'y' | 'category_name' | 'category_group_code'>): boolean {
  const name = normalizePlaceName(anchor.name);
  if (!name || name !== normalizePlaceName(document.place_name) || !isTouristAttractionCategory(document.category_name, document.category_group_code)) return false;
  const radians = Math.PI / 180;
  const latDelta = (document.y - anchor.lat) * radians;
  const lngDelta = (document.x - anchor.lng) * radians;
  const a = Math.sin(latDelta / 2) ** 2 + Math.cos(anchor.lat * radians) * Math.cos(document.y * radians) * Math.sin(lngDelta / 2) ** 2;
  const distanceMeters = 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  return distanceMeters <= 200;
}

async function resolveCourseAnchor(place: PlaceGuess, signal?: AbortSignal) {
  const hasCoordinates = place.lat !== undefined && place.lng !== undefined;
  const params: Record<string, string> = { query: `${place.region} ${place.name}`.trim(), size: '15' };
  if (hasCoordinates) Object.assign(params, { x: String(place.lng), y: String(place.lat), radius: '200', sort: 'distance' });
  let documents: PlaceDocument[] = [];
  try { documents = await search('keyword', params, signal); }
  catch (error) { if (!hasCoordinates) throw error; }
  const matching = documents.filter(document => normalizePlaceName(document.place_name) === normalizePlaceName(place.name));
  const match = matching[0] ?? documents[0];
  if (!hasCoordinates && !match) throw new Error('장소의 위치를 확인하지 못했습니다. 다른 후보를 선택해 주세요.');
  const resolved = { ...place, lat: hasCoordinates ? place.lat! : match.y, lng: hasCoordinates ? place.lng! : match.x };
  // Without input coordinates, multiple name matches do not establish one attraction.
  const allowSouvenirs = (hasCoordinates || matching.length === 1) && documents.some(document => isVerifiedAttraction(resolved, document));
  return { place: resolved, allowSouvenirs };
}

export async function resolveCoursePlace(place: PlaceGuess, signal?: AbortSignal): Promise<PlaceGuess & { lat: number; lng: number }> {
  if (place.lat !== undefined && place.lng !== undefined) return { ...place, lat: place.lat, lng: place.lng };
  return (await resolveCourseAnchor(place, signal)).place;
}

export async function searchNearbyPlaces(place: PlaceGuess & { lat: number; lng: number }, signal?: AbortSignal, allowSouvenirs = false): Promise<NearbyPlace[]> {
  const center = { x: String(place.lng), y: String(place.lat), radius: '2000', sort: 'distance', size: '8' };
  const searches: { path: 'category' | 'keyword'; params: Record<string, string>; type: NearbyPlace['type'] }[] = [
    { path: 'category', params: { category_group_code: 'FD6' }, type: 'food' },
    { path: 'category', params: { category_group_code: 'AT4' }, type: 'sight' },
    { path: 'category', params: { category_group_code: 'CE7' }, type: 'cafe' },
    ...(allowSouvenirs ? ['특산품', '기념품', '전통시장'].map(query => ({ path: 'keyword' as const, params: { query }, type: 'souvenir' as const })) : []),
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

export async function collectDomesticPlaces(places: PlaceGuess[], signal?: AbortSignal, originName?: string) {
  const origin = originName ? await resolveOrigin(originName, signal) : undefined;
  const resolved: (PlaceGuess & { lat: number; lng: number })[] = new Array(places.length);
  const pools: NearbyPlace[][] = new Array(places.length);
  const souvenirEligibility: boolean[] = new Array(places.length).fill(false);
  let cursor = 0;
  // Two anchor jobs: one verification request then at most six nearby searches each.
  await Promise.all(Array.from({ length: Math.min(2, places.length) }, async () => {
    while (cursor < places.length) {
      const index = cursor++;
      const anchor = await resolveCourseAnchor(places[index], signal);
      resolved[index] = anchor.place;
      souvenirEligibility[index] = anchor.allowSouvenirs;
      const candidates = await searchNearbyPlaces(resolved[index], signal, anchor.allowSouvenirs);
      pools[index] = (['food', 'sight', 'cafe', 'souvenir'] as const).flatMap(type => candidates.filter(place => place.type === type).slice(0, 2));
    }
  }));
  const unique = new Map<string, NearbyPlace>();
  for (const place of pools.flat()) unique.set(`${place.id}:${place.type}`, place);
  if (!unique.size) throw new Error('국내 주변 장소 정보를 불러오지 못했습니다.');
  const allowSouvenirs = souvenirEligibility.some(Boolean);
  return { places: resolved, candidates: [...unique.values()].filter(place => allowSouvenirs || place.type !== 'souvenir'), origin, allowSouvenirs };
}
