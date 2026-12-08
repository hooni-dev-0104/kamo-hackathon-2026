'use client';
import type { Course } from '@/lib/types';
import { CourseMap } from './CourseMap';
import { Icon } from './Icon';
const labels={transport:'이동',food:'식사',sight:'방문',cafe:'카페',souvenir:'기념품'};
export function CourseView({course,isDemo=false,children}:{course:Course;isDemo?:boolean;children?:React.ReactNode}){
 const days=[...new Set(course.stops.map(stop=>stop.day??1))].sort((a,b)=>a-b);
 const places=course.places??[course.place];
 const extended=!isDemo&&Boolean(course.requested_day_count&&course.day_count&&course.day_count>course.requested_day_count);
 return <section className="course-view" aria-label="여행 코스 결과">
  <div className="course-heading"><div><h2>{course.title}</h2><p>{course.summary}</p></div><span className="region-badge">{course.day_count??1}일 일정</span></div>
  {(course.origin||course.departure_time)&&<dl className="departure-summary">{course.origin&&<div><dt>출발지</dt><dd>{course.origin}</dd></div>}{course.departure_time&&<div><dt>출발시간</dt><dd>{course.departure_time}</dd></div>}<div><dt>방문 장소</dt><dd>{places.length}곳</dd></div></dl>}
  {extended&&<p className="schedule-extension" role="status">희망 {course.requested_day_count}일 → 추천 {course.day_count}일<br/>{course.extension_reason||'모든 장소의 이동·방문 시간을 확보하도록 일정을 늘렸습니다.'}</p>}
  {course.planning_source&&<p className="planning-source">{course.planning_source==='kakao'?'국내 · 카카오 장소 및 자동차 경로 기반':'해외 · AI 추천 일정 및 예상 이동시간'}</p>}
  {course.time_basis&&<p className="time-basis">시간 기준: {course.time_basis}</p>}
  {isDemo&&<div className="demo-note"><span>샘플 일정입니다. 업로드한 사진의 인식 결과가 아니며 장소·시간은 방문 전에 확인하세요.</span></div>}
  {course.places&&<div className="included-places" aria-label={isDemo?'샘플 방문 장소':'사진에서 선택한 장소'}>{places.map((place,index)=><span key={index}><Icon name="pin" size={14}/>{place.name}</span>)}</div>}
  <nav className="course-jumps" aria-label="코스 바로가기">{days.map(day=><a href={`#course-day-${day}`} key={day}>{day}일차</a>)}<a href="#course-map">지도 보기 ↓</a></nav>
  <div className="course-grid"><div className="timeline-panel" id="course-timeline"><div className="panel-heading"><h3>여행 일정</h3><span>{course.stops.length}개 일정</span></div>
   {days.map(day=><section className="day-section" id={`course-day-${day}`} key={day}><h4 className="day-heading">{day}일차</h4><ol className="timeline">{course.stops.filter(stop=>(stop.day??1)===day).map(stop=>{const index=course.stops.indexOf(stop);return <li key={index}><div className="timeline-rail"><span className={`stop-icon ${stop.type}`}><Icon name={stop.type} size={18}/></span></div><div className="stop-content"><div className="stop-meta"><time>{stop.time}</time><span>{labels[stop.type]}</span>{stop.source_place_index!==undefined&&<span className="photo-anchor-tag">{isDemo?'샘플 장소':'선택 장소'} {stop.source_place_index+1}</span>}</div><h4><span className="stop-number">{index+1}.</span> {stop.name}</h4><p>{stop.description}</p><span className="stop-address">{stop.address}</span>{stop.transport_to_next&&<div className="next-transport"><Icon name="arrow" size={13}/>{stop.transport_to_next}</div>}</div></li>;})}</ol></section>)}
  </div><aside className="route-panel" id="course-map"><div className="panel-heading"><h3>여행 지도</h3><Icon name="pin" size={18}/></div><CourseMap course={course}/><div className="transport-summary"><span className="small-icon"><Icon name="transport"/></span><div><h4>이동 안내</h4><p>{course.transport_overview}</p></div></div>{children}</aside></div>
 </section>;
}
