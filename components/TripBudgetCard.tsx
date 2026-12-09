import type { Course } from '@/lib/types';
import { getTripBudget } from '@/lib/trip-budget';

function duration(minutes: number | null) {
  if (minutes === null) return '정보 없음';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}시간${rest ? ` ${rest}분` : ''}` : `${rest}분`;
}

export function TripBudgetCard({ course }: { course: Course }) {
  const budget = getTripBudget(course);
  const anchors = course.stops.filter(stop => (stop.source_place_index !== undefined || stop.source_waypoint_index !== undefined) && stop.place_reference);
  const parkingLinks = anchors.filter((stop, index) => anchors.findIndex(other => other.place_reference!.id === stop.place_reference!.id) === index);
  const hasCar = budget.verifiedDrivingLegCount > 0 || course.stops.some(stop => stop.transport_route_status === 'unavailable');
  return <section className="trip-budget-card" aria-label="일정 구성 근거">
    <h3>일정 구성 근거</h3>
    <dl className="trip-budget-grid">
      <div><dt>여행 기간</dt><dd>{budget.dayCount}일</dd></div>
      <div><dt>{budget.travelMinutesComplete ? '계획 이동시간' : '기록된 이동시간 합계'}</dt><dd>{duration(budget.totalTravelMinutes)}</dd></div>
      <div><dt>{budget.minimumVisitKnown ? '최소 체류시간' : '기록된 체류시간 합계'}</dt><dd>{duration(budget.totalVisitMinutes)}</dd></div>
    </dl>
    <p>카카오 조회 자동차 구간 {budget.verifiedDrivingLegCount}개 · {duration(budget.verifiedDrivingMinutes)}<br/>미검증 예상 구간 {budget.estimatedLegCount}개 · {duration(budget.estimatedTravelMinutes)}</p>
    {budget.unknownLegCount > 0 && <p>시간 정보가 없는 이동 {budget.unknownLegCount}개는 합계에 포함하지 않았습니다.</p>}
    {budget.unknownVisitCount > 0 && <p>체류시간 정보가 없는 방문 {budget.unknownVisitCount}개가 있습니다.</p>}
    {budget.conflictingEvidenceLegCount > 0 && <p>이동수단 또는 시간과 조회 근거가 일치하지 않는 구간은 미검증 예상으로 구분했습니다.</p>}
    <p>체류시간은 일정 구성에 사용한 계획값이며 실제 방문시간을 보장하지 않습니다. 이동 합계에 일정 밖의 귀가 이동·숙소 이동은 포함되지 않으며, 영업시간과 운행편 확인이 필요합니다.</p>
    <details><summary>일차별 시간 보기</summary><ul>{budget.days.map(day => <li key={day.day}>{day.day}일차 · 이동 {duration(day.totalTravelMinutes)} · 체류 {duration(day.totalVisitMinutes)}{day.unknownLegCount + day.unknownVisitCount > 0 ? ' · 일부 정보 없음' : ''}</li>)}</ul><p>이동시간은 출발 일정의 일차에 합산하며, 자정을 넘는 이동도 포함됩니다.</p></details>
    {hasCar && <details><summary>자동차 도착 전 확인</summary><p>주차 가능 여부와 빈자리 정보는 연결되지 않았습니다. 장소 상세에서 주차장 위치·운영시간을 확인해 주세요.</p>{parkingLinks.map(stop => <a className="place-detail-link" key={stop.place_reference!.id} href={`https://place.map.kakao.com/${encodeURIComponent(stop.place_reference!.id)}`} target="_blank" rel="noopener noreferrer">{stop.name} 장소 상세 ↗</a>)}</details>}
  </section>;
}
