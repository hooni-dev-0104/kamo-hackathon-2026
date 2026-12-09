import type { PlaceGuess } from '@/lib/types';

export function PhotoPlaceConfirmation({ place, photoNumber, confirmed, disabled, onConfirm, onEdit }: {
  place: PlaceGuess; photoNumber: number; confirmed: boolean; disabled: boolean; onConfirm: () => void; onEdit: () => void;
}) {
  const located = Number.isFinite(place.lat) && Number.isFinite(place.lng) && Math.abs(place.lat!) <= 90 && Math.abs(place.lng!) <= 180;
  const query = located ? `${place.lat},${place.lng}` : `${place.region} ${place.name}`;
  const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  const mapParams = located ? new URLSearchParams({
    bbox: `${Math.max(-180, place.lng! - .012)},${Math.max(-90, place.lat! - .008)},${Math.min(180, place.lng! + .012)},${Math.min(90, place.lat! + .008)}`,
    layer: 'mapnik', marker: `${place.lat},${place.lng}`,
  }) : null;
  return <div className={`photo-confirmation ${confirmed ? 'is-confirmed' : ''}`}>
    {mapParams && <iframe title={`사진 ${photoNumber}의 선택 장소 지도: ${place.name}`} src={`https://www.openstreetmap.org/export/embed.html?${mapParams}`} loading="lazy" referrerPolicy="no-referrer" />}
    <div className="photo-confirmation-copy"><p>{confirmed ? '이 사진의 방문 장소를 확인했습니다.' : '사진 속 장소와 지도 위치가 맞는지 확인해 주세요.'}</p>
      <a href={mapLink} target="_blank" rel="noopener noreferrer">{located ? '선택 위치를 큰 지도에서 확인 ↗' : '좌표 미확인 · 장소 이름으로 지도 검색 ↗'}</a>
      {!located && <small>입력한 이름으로 검색합니다. 정확한 위치가 맞는지 확인한 뒤 확정해 주세요.</small>}
      <div className="photo-confirmation-actions"><button type="button" className="primary-button" disabled={disabled || confirmed} onClick={onConfirm} aria-label={`사진 ${photoNumber} 장소 확인`}>{confirmed ? '✓ 장소 확인 완료' : '이 장소가 맞아요'}</button><button type="button" disabled={disabled} onClick={onEdit}>장소 수정</button></div>
    </div>
  </div>;
}
