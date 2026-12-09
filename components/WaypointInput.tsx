import { useId } from 'react';
import type { PlaceGuess } from '@/lib/types';
import { MAX_TEXT_WAYPOINTS, textWaypoint, waypointScope, waypointValidationMessage } from '@/lib/waypoint-input';

export function WaypointInput({ waypoints, photoPlaces, onChange, disabled=false, defaultScope='domestic' }: {
  waypoints: PlaceGuess[]; photoPlaces: PlaceGuess[]; onChange: (places: PlaceGuess[]) => void; disabled?: boolean; defaultScope?: 'domestic'|'international';
}) {
  const id=useId();
  const error=waypointValidationMessage(waypoints,photoPlaces);
  return <fieldset className="waypoint-input" disabled={disabled}><legend>텍스트 경유지 추가 <span>선택 · 최대 3곳</span></legend><p>사진 없이도 들르고 싶은 장소를 추가하세요. 추가한 경유지는 필수 방문으로 반영하며, 여행 기간 안에 담을 수 없으면 조건 변경을 안내합니다.</p>
    {waypoints.map((place,index)=><div className="waypoint-row" key={index}><label htmlFor={`${id}-${index}`}><strong>경유지 {index+1}</strong><input id={`${id}-${index}`} value={place.name} maxLength={200} placeholder="예: 대한민국 서울 광장시장" onChange={event=>onChange(waypoints.map((item,itemIndex)=>itemIndex===index?textWaypoint(event.target.value,waypointScope(item)):item))}/></label><div><select aria-label={`경유지 ${index+1} 국내 또는 해외`} value={waypointScope(place)} onChange={event=>onChange(waypoints.map((item,itemIndex)=>itemIndex===index?textWaypoint(item.name,event.target.value as 'domestic'|'international'):item))}><option value="domestic">국내</option><option value="international">해외</option></select><button type="button" onClick={()=>onChange(waypoints.filter((_,itemIndex)=>itemIndex!==index))} aria-label={`경유지 ${index+1} 제거`}>제거</button></div></div>)}
    {error&&<p className="waypoint-input-error" role="status">{error}</p>}
    <button type="button" className="waypoint-add" disabled={disabled||waypoints.length>=MAX_TEXT_WAYPOINTS} onClick={()=>onChange([...waypoints,textWaypoint('',defaultScope)])}>+ 경유지 추가 ({waypoints.length}/{MAX_TEXT_WAYPOINTS})</button>
  </fieldset>;
}
