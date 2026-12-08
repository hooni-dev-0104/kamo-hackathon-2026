import type { PlaceGuess } from './types';

export type PlaceScope = 'domestic' | 'international' | 'unknown';
export type TripScope = PlaceScope | 'mixed';

// Country metadata and explicit region names outrank the coarse coordinate fallback.
export function classifyPlace(place: PlaceGuess): PlaceScope {
  if (place.country_code && place.country_code !== 'ZZ') return place.country_code === 'KR' ? 'domestic' : 'international';
  const region = place.region.trim();
  if (/^(대한민국|한국|South Korea|Republic of Korea)(?:\s|,|$)/i.test(region)) return 'domestic';
  if (/^(해외|일본|중국|대만|홍콩|마카오|태국|베트남|싱가포르|인도네시아|말레이시아|필리핀|인도|네팔|미국|캐나다|멕시코|브라질|아르헨티나|칠레|페루|영국|프랑스|독일|이탈리아|스페인|포르투갈|네덜란드|벨기에|스위스|오스트리아|그리스|체코|폴란드|헝가리|노르웨이|스웨덴|핀란드|덴마크|아이슬란드|아일랜드|튀르키예|터키|호주|뉴질랜드|이집트|모로코|남아프리카공화국|케냐|아랍에미리트|사우디아라비아|Japan|China|Taiwan|Thailand|Vietnam|Singapore|Indonesia|Malaysia|Philippines|India|USA|United States|Canada|Mexico|Brazil|UK|United Kingdom|France|Germany|Italy|Spain|Portugal|Netherlands|Switzerland|Austria|Greece|Australia|New Zealand|Egypt|Morocco|Turkey)(?:\s|,|$)/i.test(region)) return 'international';
  // Unresolved photo GPS does not establish a country near service-area borders.
  if (region === '사진에 기록된 위치') return 'unknown';
  if (place.lat !== undefined && place.lng !== undefined && Number.isFinite(place.lat) && Number.isFinite(place.lng)) {
    return place.lat >= 33 && place.lat <= 38.7 && place.lng >= 124 && place.lng <= 132 ? 'domestic' : 'international';
  }
  return 'unknown';
}

export function getTripScope(places: PlaceGuess[]): TripScope {
  const scopes = new Set(places.map(classifyPlace));
  if (scopes.has('domestic') && scopes.has('international')) return 'mixed';
  if (!places.length || scopes.has('unknown')) return 'unknown';
  return scopes.has('domestic') ? 'domestic' : 'international';
}
