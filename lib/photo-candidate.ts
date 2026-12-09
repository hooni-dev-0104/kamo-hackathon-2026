import { classifyPlace } from './place-scope';
import type { PlaceGuess } from './types';

function hasKnownCountry(place: PlaceGuess): boolean {
  if(place.country_code && !['ZZ','XX'].includes(place.country_code)) return true;
  if(/^(해외|국외)(?:\s|$)/i.test(place.region.trim())) return false;
  // AI coordinates alone are not country evidence.
  return classifyPlace({...place,country_code:undefined,lat:undefined,lng:undefined})!=='unknown';
}
export function isUsablePhotoCandidate(place: PlaceGuess): boolean {
  if(!Number.isFinite(place.confidence)||place.confidence<=0||!hasKnownCountry(place)) return false;
  const name=place.name.trim();
  const gpsPoint=/^(사진 촬영 위치|사진에 기록된 위치|촬영 위치|GPS 위치)$/i.test(name);
  if(gpsPoint) return false;
  return name.length>0&&!/알\s*수\s*없|미확인|불명|미상|특정\s*불가|unknown|unidentified/i.test(name)&&!/^(풍경|여행지|장소|해변|거리|건물|도시|산|해외|국내|사진|바다|해안|공원|강|명소|location|landscape|beach|street|building|city|place)$/i.test(name);
}
export function selectPhotoCandidate(candidates: readonly PlaceGuess[]): PlaceGuess|null {
  return candidates.reduce<PlaceGuess|null>((best,place)=>isUsablePhotoCandidate(place)&&(!best||place.confidence>best.confidence)?place:best,null);
}
