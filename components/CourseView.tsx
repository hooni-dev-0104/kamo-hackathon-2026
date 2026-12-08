'use client';
import type { Course } from '@/lib/types';
import { CourseMap } from './CourseMap';
import { Icon } from './Icon';
const labels = {transport:'이동',food:'맛집',sight:'볼거리',cafe:'카페',souvenir:'기념품'};
export function CourseView({ course, isDemo = false, children }: { course: Course; isDemo?: boolean; children?: React.ReactNode }) {
  return <section className="course-view" aria-label="여행 코스 결과">
    <div className="course-heading"><div><h2>{course.title}</h2><p>{course.summary}</p></div><span className="region-badge"><Icon name="pin" size={16}/>{course.place.region}</span></div>
    {(course.origin || course.departure_time) && <dl className="departure-summary">{course.origin&&<div><dt>출발지</dt><dd>{course.origin}</dd></div>}{course.departure_time&&<div><dt>출발시간</dt><dd>{course.departure_time}</dd></div>}</dl>}
    {isDemo && <div className="demo-note"><Icon name="sparkle" size={16}/><span>미리 준비한 샘플 코스예요. 장소·영업시간·이동편은 방문 전에 확인해 주세요.</span></div>}
    <nav className="course-jumps" aria-label="코스 바로가기"><a href="#course-timeline">타임라인</a><a href="#course-map">지도 보기 ↓</a></nav><div className="course-grid"><div className="timeline-panel" id="course-timeline"><div className="panel-heading"><h3>여행 일정</h3><span>{course.stops.length}개 장소</span></div><ol className="timeline">{course.stops.map((stop,i)=><li key={`${stop.name}-${i}`}><div className="timeline-rail"><span className={`stop-icon ${stop.type}`}><Icon name={stop.type} size={18}/></span></div><div className="stop-content"><div className="stop-meta"><time>{stop.time}</time><span>{labels[stop.type]}</span></div><h4><span className="stop-number">{i+1}.</span> {stop.name}</h4><p>{stop.description}</p><span className="stop-address">{stop.address}</span>{stop.transport_to_next && <div className="next-transport"><Icon name="arrow" size={13}/>{stop.transport_to_next}</div>}</div></li>)}</ol></div><aside className="route-panel" id="course-map"><div className="panel-heading"><h3>한눈에 보는 동선</h3><Icon name="pin" size={18}/></div><CourseMap course={course}/><div className="transport-summary"><span className="small-icon"><Icon name="transport"/></span><div><h4>이렇게 이동해요</h4><p>{course.transport_overview}</p></div></div>{children}</aside></div>
  </section>;
}
