import { classifyPlace } from './place-scope';
import { MAX_TEXT_WAYPOINTS } from './travel-limits';
export { MAX_TEXT_WAYPOINTS } from './travel-limits';
import type { PlaceGuess } from './types';

const normalizedKey = (place: PlaceGuess) => `${place.name.trim().toLowerCase().replace(/\s+/g,' ')}\n${place.region.trim().toLowerCase().replace(/\s+/g,' ')}`;
export function waypointValidationMessage(waypoints: readonly PlaceGuess[], photoPlaces: readonly PlaceGuess[]): string | null {
  if (waypoints.length > MAX_TEXT_WAYPOINTS) return '텍스트 경유지는 최대 3곳까지 추가할 수 있습니다.';
  if (waypoints.some(place => !place.name.trim())) return '추가한 경유지의 장소 이름을 입력해 주세요.';
  const seen = new Set(photoPlaces.map(normalizedKey));
  for (const place of waypoints) {
    const key = normalizedKey(place);
    if (seen.has(key)) return `‘${place.name}’이 이미 포함되어 있습니다. 같은 경유지는 한 번만 추가해 주세요.`;
    seen.add(key);
  }
  return null;
}
export function textWaypoint(name: string, scope: 'domestic'|'international'): PlaceGuess {
  return { name, region: scope === 'domestic' ? '대한민국' : '해외', ...(scope === 'domestic' ? {country_code:'KR'} : {}), confidence:1, reason:'사용자가 직접 입력한 필수 경유지입니다.' };
}
export function waypointScope(place: PlaceGuess): 'domestic'|'international' {
  return classifyPlace(place) === 'domestic' ? 'domestic' : 'international';
}
