'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { z } from 'zod';
import { ApiResponseError, readApiResponse } from '@/lib/api-response';
import { CourseSchema, type Course, type PlaceGuess } from '@/lib/types';
import { PreflightResponseSchema, type PreflightResponse } from '@/lib/preflight-types';
import { getTripScope } from '@/lib/place-scope';
import { mapResolvedPhotoPlaces } from '@/lib/photo-places';
import { waypointValidationMessage } from '@/lib/waypoint-input';
import { MAX_TRAVEL_PHOTOS } from '@/lib/travel-limits';
import { WaypointInput } from './WaypointInput';
import { TripPreflight } from './TripPreflight';
import { GenerationErrorPanel, type GenerationError } from './GenerationErrorPanel';

const ResponseSchema=z.object({course:CourseSchema,isDemo:z.boolean().optional()});
function message(error:unknown) {
  if(error instanceof Error&&(error.name==='TimeoutError'||error.name==='AbortError'))return '응답 시간이 초과되었습니다. 기존 일정은 유지됩니다. 잠시 후 다시 시도해 주세요.';
  if(error instanceof TypeError)return '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
  return error instanceof Error?error.message:'다시 계획하지 못했습니다. 기존 일정은 유지됩니다.';
}
export function CourseReplanner({course,onReplanned,disabled=false,onBusyChange}:{course:Course;onReplanned:(course:Course)=>void;disabled?:boolean;onBusyChange?:(busy:boolean)=>void}) {
  const version=JSON.stringify({places:course.places??[course.place],waypoints:course.waypoints,origin:course.origin,time:course.departure_time,days:course.requested_day_count,mode:course.duration_mode,pace:course.pace,photoIndices:course.photo_place_indices});
  return <ReplannerForm key={version} course={course} onReplanned={onReplanned} disabled={disabled} onBusyChange={onBusyChange}/>;
}
function ReplannerForm({course,onReplanned,disabled,onBusyChange}:{course:Course;onReplanned:(course:Course)=>void;disabled:boolean;onBusyChange?:(busy:boolean)=>void}) {
  const id=useId();
  const [places,setPlaces]=useState(()=>course.places??[course.place]);
  const [waypoints,setWaypoints]=useState<PlaceGuess[]>(()=>course.waypoints??[]);
  const [origin,setOrigin]=useState(course.origin??'');
  const [departureTime,setDepartureTime]=useState(course.departure_time??'');
  const [dayCount,setDayCount]=useState(course.requested_day_count??Math.min(course.day_count??1,7));
  const [durationMode,setDurationMode]=useState<'fixed'|'extend'>(course.duration_mode??'fixed');
  const [busy,setBusy]=useState<'preflight'|'course'|null>(null);
  const [error,setError]=useState<GenerationError|null>(null);
  const [assessment,setAssessment]=useState<{signature:string;data:PreflightResponse}|null>(null);
  const requestId=useRef(0);
  const onBusyChangeRef=useRef(onBusyChange);
  useEffect(()=>{onBusyChangeRef.current=onBusyChange;},[onBusyChange]);
  const checkButton=useRef<HTMLButtonElement>(null);
  const daysSelect=useRef<HTMLSelectElement>(null);
  useEffect(()=>()=>{requestId.current++;onBusyChangeRef.current?.(false);},[]);
  const photoIndices=course.photo_place_indices??places.map((_,index)=>index);
  const scope=getTripScope([...places,...waypoints]);
  const validation=waypointValidationMessage(waypoints,places);
  const legacyOversize=places.length>MAX_TRAVEL_PHOTOS||photoIndices.length>MAX_TRAVEL_PHOTOS;
  const ready=Boolean(origin.trim()&&departureTime&&!validation&&!legacyOversize&&(scope==='domestic'||scope==='international'));
  const input={places,waypoints,origin:origin.trim(),departureTime,dayCount,durationMode,pace:course.pace??'balanced',photo_place_indices:photoIndices};
  const signature=JSON.stringify(input);
  const current=assessment?.signature===signature?assessment.data:null;
  function invalidate(){requestId.current++;setAssessment(null);setError(null);}
  function changeWaypoints(next:PlaceGuess[]){invalidate();setWaypoints(next);}
  async function check() {
    if(!ready||busy||disabled)return;
    const token=++requestId.current;
    onBusyChangeRef.current?.(true);setBusy('preflight');setError(null);setAssessment(null);
    try {
      const response=await fetch('/api/preflight',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(60000)});
      const parsed=PreflightResponseSchema.safeParse(await readApiResponse(response,'경유지 이동·방문 확인'));
      if(!parsed.success)throw new Error('경유지 확인 결과를 읽지 못했습니다. 다시 확인해 주세요.');
      const data=parsed.data;
      const checks=[...data.places,...(data.waypoints??[])];
      if(data.places.length!==places.length||(data.waypoints??[]).length!==waypoints.length||data.places.some((item,index)=>item.index!==index)||(data.waypoints??[]).some((item,index)=>item.index!==index)||(data.status==='ready'&&checks.some(item=>item.status!=='verified'||!item.resolved)))throw new Error('선택한 장소와 확인 결과가 일치하지 않습니다. 다시 확인해 주세요.');
      if(token===requestId.current)setAssessment({signature,data});
    }catch(caught){if(token===requestId.current)setError({message:message(caught),firstPlaceName:places[0].name});}
    finally{if(token===requestId.current){setBusy(null);onBusyChangeRef.current?.(false);}}
  }
  async function regenerate() {
    if(!ready||busy||disabled||!current||!['ready','unsupported'].includes(current.status))return;
    const token=++requestId.current;onBusyChangeRef.current?.(true);setBusy('course');setError(null);
    try {
      const canonicalPhotos=current.status==='ready'?current.places.map(item=>item.resolved!):places;
      const canonicalWaypoints=current.status==='ready'?(current.waypoints??[]).map(item=>item.resolved!):waypoints;
      const mapped=mapResolvedPhotoPlaces(canonicalPhotos,photoIndices);
      const duplicate=waypointValidationMessage(canonicalWaypoints,mapped.places);
      if(duplicate)throw new Error(duplicate);
      const response=await fetch('/api/course',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,places:mapped.places,waypoints:canonicalWaypoints,photo_place_indices:mapped.indices}),signal:AbortSignal.timeout(60000)});
      const parsed=ResponseSchema.safeParse(await readApiResponse(response,'경유지를 추가한 일정 생성'));
      if(!parsed.success)throw new Error('새 일정 결과를 읽지 못했습니다. 기존 일정은 유지됩니다.');
      if(parsed.data.isDemo)throw new Error('실제 재계획 결과를 받지 못했습니다. 기존 일정은 유지됩니다.');
      if(token===requestId.current){setAssessment(null);onReplanned(parsed.data.course);}
    }catch(caught){if(token===requestId.current)setError({message:message(caught),code:caught instanceof ApiResponseError?caught.code:undefined,firstPlaceName:places[0].name});}
    finally{if(token===requestId.current){setBusy(null);onBusyChangeRef.current?.(false);}}
  }
  return <section className="course-replanner" aria-label="경유지를 추가해 다시 계획"><h3>경유지를 추가해 다시 계획</h3><p>기존 사진 장소와 우선순위를 유지하며 경유지를 반영합니다. 실패하면 기존 일정은 그대로 남고, 성공한 새 일정은 저장 전까지 이 화면에서만 표시됩니다.</p>
    <div className="replanner-conditions"><label htmlFor={`${id}-origin`}>출발지<input id={`${id}-origin`} value={origin} maxLength={100} disabled={Boolean(busy)||disabled} placeholder="출발지 입력" onChange={event=>{invalidate();setOrigin(event.target.value);}}/></label><label htmlFor={`${id}-time`}>출발시간<input id={`${id}-time`} type="time" value={departureTime} disabled={Boolean(busy)||disabled} onChange={event=>{invalidate();setDepartureTime(event.target.value);}}/></label><label htmlFor={`${id}-days`}>{durationMode==='fixed'?'최대':'최소'} 여행일수<select ref={daysSelect} id={`${id}-days`} value={dayCount} disabled={Boolean(busy)||disabled} onChange={event=>{invalidate();setDayCount(Number(event.target.value));}}>{Array.from({length:7},(_,i)=><option key={i+1} value={i+1}>{i+1}일</option>)}</select></label><label htmlFor={`${id}-mode`}>기간 조정<select id={`${id}-mode`} value={durationMode} disabled={Boolean(busy)||disabled} onChange={event=>{invalidate();setDurationMode(event.target.value as 'fixed'|'extend');}}><option value="fixed">입력한 일수 안에서 우선순위대로</option><option value="extend">모두 방문하도록 기간 늘리기</option></select></label></div>
    <WaypointInput waypoints={waypoints} photoPlaces={places} onChange={changeWaypoints} disabled={Boolean(busy)||disabled} defaultScope={getTripScope(places)==='international'?'international':'domestic'}/>
    {legacyOversize&&<p className="notice">이전 버전의 사진 5장 코스는 이 화면에서 재계획할 수 없습니다. 새 코스에서 사진을 최대 {MAX_TRAVEL_PHOTOS}장으로 선택해 주세요.</p>}
    {(scope==='mixed'||scope==='unknown')&&<p className="notice">사진 장소와 텍스트 경유지의 국내·해외 범위를 확인해 주세요. 국내와 해외를 함께 넣을 수 없습니다.</p>}
    <button ref={checkButton} type="button" className="primary-button" disabled={!ready||Boolean(busy)||disabled} onClick={()=>void check()}>{busy==='preflight'?'장소·이동 확인 중…':busy==='course'?'새 일정 생성 중…':'추가한 경유지와 이동시간 확인'}</button>
    {current&&<TripPreflight assessment={current} durationMode={durationMode} requestedDays={dayCount} disabled={Boolean(busy)||disabled} onSelectPlace={(index,place)=>{invalidate();setPlaces(currentPlaces=>currentPlaces.map((item,itemIndex)=>itemIndex===index?place:item));}} onSelectWaypoint={(index,place)=>changeWaypoints(waypoints.map((item,itemIndex)=>itemIndex===index?place:item))} onRetry={()=>void check()} onGenerate={()=>void regenerate()}/>}
    {error&&!busy&&!disabled&&<GenerationErrorPanel error={error} onChangeDays={()=>{daysSelect.current?.focus({preventScroll:true});daysSelect.current?.scrollIntoView({behavior:'smooth',block:'center'});}} onExtend={()=>{invalidate();setDurationMode('extend');checkButton.current?.focus({preventScroll:true});checkButton.current?.scrollIntoView({behavior:'smooth',block:'center'});}} onRetry={()=>current?void regenerate():void check()}/>}
  </section>;
}
