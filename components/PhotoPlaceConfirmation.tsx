import { koreanMapEmbedUrl, koreanMapSearchUrl } from '@/lib/map-links';
import type { PlaceGuess } from '@/lib/types';

export function PhotoPlaceConfirmation({ place, photoNumber, disabled, onEdit }: {
  place: PlaceGuess; photoNumber: number; disabled: boolean; onEdit: () => void;
}) {
  const located = Number.isFinite(place.lat) && Number.isFinite(place.lng) && Math.abs(place.lat!) <= 90 && Math.abs(place.lng!) <= 180;
  const query = located ? `${place.lat},${place.lng}` : `${place.region} ${place.name}`;
  return <div className="photo-location-options"><button type="button" disabled={disabled} onClick={onEdit}>장소 수정</button><details className="photo-location-map"><summary>지도 보기 (선택)</summary>
    {located && <iframe title={`사진 ${photoNumber}의 한국어 장소 지도: ${place.name}`} src={koreanMapEmbedUrl(place.lat!,place.lng!)} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />}
    <a href={koreanMapSearchUrl(query)} target="_blank" rel="noopener noreferrer">{located ? '선택 위치를 큰 지도에서 보기 ↗' : '장소 이름으로 지도 검색 ↗'}</a>
    {!located && <small>좌표는 일정 생성 시 조회합니다. 다른 장소라면 ‘장소 수정’으로 바꿀 수 있습니다.</small>}
  </details></div>;
}
