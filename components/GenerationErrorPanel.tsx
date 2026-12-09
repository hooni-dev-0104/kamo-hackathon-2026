'use client';
import { useEffect, useId, useRef } from 'react';

export type GenerationError = { message: string; code?: string; firstPlaceName: string };
export function GenerationErrorPanel({ error, onChangeDays, onChangePriority, onExtend, onRetry }: {
  error: GenerationError; onChangeDays: () => void; onChangePriority?: () => void; onExtend: () => void; onRetry: () => void;
}) {
  const titleId=useId();
  const panelRef = useRef<HTMLElement>(null);
  const priorityUnreachable = error.code === 'priority_unreachable';
  const waypointUnreachable = error.code === 'waypoint_unreachable';
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);
  return <section ref={panelRef} className="generation-error-panel" role="alert" tabIndex={-1} aria-labelledby={titleId}>
    <h3 id={titleId}>{priorityUnreachable ? '선택한 기간에 1순위 장소를 방문하기 어려워요' : waypointUnreachable ? '선택한 기간에 필수 경유지를 방문하기 어려워요' : '일정을 만들지 못했어요'}</h3>
    {priorityUnreachable && <p><strong>1순위 · {error.firstPlaceName}</strong><br/>현재 출발 정보와 기간으로는 이 장소의 이동·방문 시간을 확보하지 못했습니다.</p>}
    <p>{error.message}</p>
    <p className="generation-error-preserved">사진과 선택한 장소는 그대로 유지했습니다. 조건을 바꾼 뒤에는 이동·방문 시간을 다시 확인해 주세요.</p>
    <div className="generation-error-actions">{priorityUnreachable||waypointUnreachable ? <>
      <button type="button" onClick={onChangeDays}>여행일수 변경</button>
      {priorityUnreachable&&onChangePriority&&<button type="button" onClick={onChangePriority}>우선순위 변경</button>}
      <button type="button" className="generation-error-primary" onClick={onExtend}>모두 방문하도록 기간 늘리기</button>
    </> : <button type="button" className="generation-error-primary" onClick={onRetry}>일정 생성 다시 시도</button>}</div>
  </section>;
}
