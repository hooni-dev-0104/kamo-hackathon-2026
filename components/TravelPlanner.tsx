'use client';
import Image from 'next/image';
import { MAX_TRAVEL_PHOTOS } from '@/lib/travel-limits';
import { z } from 'zod';
import { ApiResponseError, readApiResponse } from '@/lib/api-response';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveCourse } from '@/lib/save-course';
import { classifyPlace, getTripScope } from '@/lib/place-scope';
import { mapPhotoPlaces, mapResolvedPhotoPlaces } from '@/lib/photo-places';
import { isUsablePhotoCandidate, selectPhotoCandidate } from '@/lib/photo-candidate';
import { AnalyzeResponseSchema, CourseSchema, type Course, type PlaceGuess } from '@/lib/types';
import { getSample } from '@/lib/samples';
import { prepareImage } from '@/lib/image';
import { CourseView } from './CourseView';
import { Scenery } from './Scenery';
import { Icon } from './Icon';
import { PhotoPlaceConfirmation } from './PhotoPlaceConfirmation';
import { PhotoCourseMapping } from './PhotoCourseMapping';
import { TRAVEL_PACES, type TravelPace } from '@/lib/travel-pace';
import { PreflightResponseSchema, type PreflightResponse } from '@/lib/preflight-types';
import { TripPreflight } from './TripPreflight';
import { GenerationErrorPanel, type GenerationError } from './GenerationErrorPanel';
import { WaypointInput } from './WaypointInput';
import { CourseReplanner } from './CourseReplanner';
import { waypointValidationMessage } from '@/lib/waypoint-input';

type TravelPhoto = { id: string; file: File; preview: string; candidates: PlaceGuess[]; selected: PlaceGuess | null; needsManual?: boolean; gps?: {latitude:number;longitude:number}; error?: string };
function requestErrorMessage(error:unknown,fallback:string) {
  if(error instanceof Error&&(error.name==='TimeoutError'||error.name==='AbortError'))return '요청 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.';
  if(error instanceof TypeError)return '서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
  return error instanceof Error?error.message:fallback;
}
const CourseResponseSchema=z.object({course:CourseSchema,isDemo:z.boolean().optional(),message:z.string().optional()});
const destinations = [{id:'jeju',name:'제주',caption:'성산 주변 하루 코스'},{id:'busan',name:'부산',caption:'해운대 주변 하루 코스'},{id:'gangneung',name:'강릉',caption:'강릉 하루 코스'},{id:'world',name:'파리 · 런던',caption:'해외 3일 코스'}];

export function TravelPlanner({ initialDemo = false, initialRegion = 'jeju', initialAuthError = false }: { initialDemo?: boolean; initialRegion?: string; initialAuthError?: boolean }) {
  const router = useRouter();
  const [course,setCourse] = useState<Course|null>(()=>initialDemo?getSample(initialRegion):null);
  const [isDemo,setIsDemo] = useState(initialDemo);
  const [origin,setOrigin] = useState('');
  const [departureTime,setDepartureTime] = useState('');
  const [dayCount,setDayCount] = useState(1);
  const [durationMode,setDurationMode] = useState<'fixed'|'extend'>('fixed');
  const [pace,setPace] = useState<TravelPace>('balanced');
  const [resultPhotos,setResultPhotos] = useState<{files:File[];indices:number[]}>({files:[],indices:[]});
  const [waypoints,setWaypoints] = useState<PlaceGuess[]>([]);
  const [photos,setPhotos] = useState<TravelPhoto[]>([]);
  const [manualNames,setManualNames] = useState<Record<string,string>>({});
  const [manualScopes,setManualScopes] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState<'analyze'|'preflight'|'course'|null>(null);
  const [preflight,setPreflight] = useState<{signature:string;assessment:PreflightResponse}|null>(null);
  const preflightRequest = useRef(0);
  const activeGeneration = useRef<AbortController|null>(null);
  const preflightResultRef = useRef<HTMLDivElement>(null);
  const [generationError,setGenerationError] = useState<GenerationError|null>(null);
  const [saving,setSaving] = useState(false);
  const [replannerBusy,setReplannerBusy] = useState(false);
  const [progress,setProgress] = useState({current:0,total:0});
  const [message,setMessage] = useState(initialAuthError?'인증을 완료하지 못했습니다. 다시 로그인해 주세요.':'');
  const [selectedRegion,setSelectedRegion] = useState(initialRegion);
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const previewUrls = useRef(new Set<string>());
  const readyToUpload = Boolean(origin.trim() && departureTime);
  const allSelectedPlaces = photos.flatMap(photo=>photo.selected?[photo.selected]:[]);
  const tripScope=getTripScope([...allSelectedPlaces,...waypoints]);
  const waypointError=waypointValidationMessage(waypoints,allSelectedPlaces);
  const {places:selectedPlaces,indices:photoPlaceIndices}=mapPhotoPlaces(photos.map(photo=>photo.selected));
  const readyToCreate = readyToUpload && !waypointError && photos.length>0 && photos.every(photo=>photo.selected) && (tripScope==='domestic'||tripScope==='international');
  const inputSignature=JSON.stringify({origin,departureTime,dayCount,durationMode,pace,waypoints,places:selectedPlaces,indices:photoPlaceIndices,photos:photos.map(photo=>photo.id)});
  const currentPreflight=readyToCreate&&preflight?.signature===inputSignature?preflight.assessment:null;
  useEffect(()=>{const urls=previewUrls.current;const requests=preflightRequest;const generation=activeGeneration;return()=>{requests.current++;generation.current?.abort();for(const url of urls)URL.revokeObjectURL(url);urls.clear();};},[]);
  useEffect(()=>{if(!busy&&currentPreflight&&!['ready','unsupported'].includes(currentPreflight.status)){preflightResultRef.current?.focus({preventScroll:true});preflightResultRef.current?.scrollIntoView({behavior:'smooth',block:'start'});}},[busy,currentPreflight]);

  function invalidatePreflight() {
    preflightRequest.current++;activeGeneration.current?.abort();activeGeneration.current=null;setPreflight(null);setGenerationError(null);setBusy(current=>current==='preflight'||current==='course'?null:current);
  }
  function showDemo(region:string) {
    setGenerationError(null);setCourse(getSample(region));setResultPhotos({files:[],indices:[]});setSelectedRegion(region);setIsDemo(true);setMessage('');
    setTimeout(()=>resultRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),80);
  }
  function removePhoto(id:string) {
    invalidatePreflight();
    const photo=photos.find(item=>item.id===id);
    if(photo){URL.revokeObjectURL(photo.preview);previewUrls.current.delete(photo.preview);}
    setPhotos(current=>current.filter(item=>item.id!==id));
  }
  function movePhoto(id:string,direction:-1|1) {
    if(busy||saving||replannerBusy)return;
    invalidatePreflight();
    setPhotos(current=>{
      const index=current.findIndex(photo=>photo.id===id);
      const nextIndex=index+direction;
      if(index<0||nextIndex<0||nextIndex>=current.length)return current;
      const reordered=[...current];
      [reordered[index],reordered[nextIndex]]=[reordered[nextIndex],reordered[index]];
      return reordered;
    });
  }
  function selectPlace(id:string,place:PlaceGuess) {
    invalidatePreflight();
    setPhotos(current=>current.map(photo=>photo.id===id?{...photo,selected:place,needsManual:false,error:undefined}:photo));
  }
  async function analyzePhoto(id:string,file:File,gps?:{latitude:number;longitude:number}) {
    try {
      const form=new FormData();form.append('image',file);
      if(gps)form.append('gps',JSON.stringify(gps));
      const response=await fetch('/api/analyze',{method:'POST',body:form,signal:AbortSignal.timeout(60000)});
      const parsed=AnalyzeResponseSchema.safeParse(await readApiResponse(response,'사진 분석'));
      if(!parsed.success)throw new Error('사진 분석 결과를 읽지 못했습니다. 다시 분석하거나 장소를 직접 입력해 주세요.');
      const result=parsed.data;
      if(result.isDemo)throw new Error('사진의 장소를 확인하지 못했습니다. 장소를 직접 입력해 주세요.');
      const candidates=result.candidates.filter(isUsablePhotoCandidate).sort((a,b)=>b.confidence-a.confidence);
      const selected=selectPhotoCandidate(candidates);
      setPhotos(current=>current.map(photo=>photo.id===id?{...photo,candidates,selected,needsManual:!selected,error:selected?undefined:'사진만으로 장소를 특정하지 못했어요. 장소명을 입력해 주세요.'}:photo));
    } catch(error) {
      setPhotos(current=>current.map(photo=>photo.id===id?{...photo,needsManual:true,error:requestErrorMessage(error,'사진 분석 연결에 실패했습니다. 장소를 직접 입력해 주세요.')}:photo));
    }
  }
  async function retryPhoto(photo:TravelPhoto) {
    if(busy||saving||replannerBusy)return;
    invalidatePreflight();setBusy('analyze');setProgress({current:1,total:1});
    setPhotos(current=>current.map(item=>item.id===photo.id?{...item,selected:null,needsManual:false,error:undefined}:item));
    try {await analyzePhoto(photo.id,photo.file,photo.gps);}finally{setBusy(null);}
  }
  async function addPhotos(files:File[]) {
    if(busy||saving||replannerBusy||!files.length)return;
    if(!readyToUpload){setMessage('출발지와 출발시간을 입력해 주세요.');return;}
    if(photos.length+files.length>MAX_TRAVEL_PHOTOS){setMessage(`사진은 최대 ${MAX_TRAVEL_PHOTOS}장까지 선택할 수 있습니다.`);if(fileRef.current)fileRef.current.value='';return;}
    invalidatePreflight();
    setBusy('analyze');setMessage('');setProgress({current:0,total:files.length});
    for(let index=0;index<files.length;index++) {
      setProgress({current:index+1,total:files.length});
      const id=crypto.randomUUID();
      try {
        const prepared=await prepareImage(files[index]);
        const preview=URL.createObjectURL(prepared.file);previewUrls.current.add(preview);
        setPhotos(current=>[...current,{id,file:prepared.file,preview,candidates:[],selected:null,gps:prepared.gps}]);
        await analyzePhoto(id,prepared.file,prepared.gps);
      } catch(error) {setMessage(`${files[index].name}: ${error instanceof Error?error.message:'사진을 읽지 못했습니다.'}`);}
    }
    setBusy(null);if(fileRef.current)fileRef.current.value='';
  }
  async function persist(nextCourse:Course) {
    if(busy||saving||replannerBusy)return;
    setSaving(true);
    try{const saved=await saveCourse(nextCourse,resultPhotos.files);router.push(`/c/${saved.id}${saved.photoFailed?'?photo=failed':''}`);}
    catch(error){setMessage(requestErrorMessage(error,'저장에 실패했습니다. 다시 시도해 주세요.'));}
    finally{setSaving(false);}
  }
  async function checkTrip(signal:AbortSignal):Promise<PreflightResponse> {
    const response=await fetch('/api/preflight',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({places:selectedPlaces,waypoints,origin:origin.trim(),departureTime,dayCount,durationMode,pace,photo_place_indices:photoPlaceIndices}),signal});
    const parsed=PreflightResponseSchema.safeParse(await readApiResponse(response,'이동·방문 시간 확인'));
    if(!parsed.success)throw new Error('이동·방문 시간 확인 결과를 읽지 못했습니다. 다시 시도해 주세요.');
    const assessment=parsed.data;
    if((assessment.waypoints??[]).length!==waypoints.length||(assessment.waypoints??[]).some((item,index)=>item.index!==index)||(assessment.status==='ready'&&(assessment.waypoints??[]).some(item=>item.status!=='verified'||!item.resolved))||assessment.places.length!==selectedPlaces.length||assessment.places.some((item,index)=>item.index!==index)||(assessment.status==='ready'&&assessment.places.some(item=>item.status!=='verified'||!item.resolved)))throw new Error('선택한 장소와 조회 결과가 일치하지 않습니다. 다시 시도해 주세요.');
    return assessment;
  }
  function choosePreflightPlace(index:number,place:PlaceGuess) {
    const matchingPhotos=photos.filter((_,photoIndex)=>photoPlaceIndices[photoIndex]===index);
    matchingPhotos.forEach(photo=>selectPlace(photo.id,place));
    setMessage('장소를 선택했습니다. ‘일정 만들기’를 누르면 선택한 장소로 계속합니다.');
    if(matchingPhotos[0])document.getElementById(`photo-${matchingPhotos[0].id}`)?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function makeCourse() {
    if(busy||saving||replannerBusy||activeGeneration.current)return;
    if(!readyToCreate){setMessage('출발 정보를 입력하고 사진별 장소를 선택해 주세요.');return;}
    const requestId=++preflightRequest.current;
    const controller=new AbortController();activeGeneration.current=controller;
    const signature=inputSignature;
    const firstPlaceName=selectedPlaces[0]?.name??'선택한 장소';
    setPreflight(null);setGenerationError(null);setBusy('preflight');setMessage('');
    try {
      const assessment=await checkTrip(AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]));
      if(requestId!==preflightRequest.current||controller.signal.aborted)return;
      setPreflight({signature,assessment});
      if(!['ready','unsupported'].includes(assessment.status))return;
      setBusy('course');
      const resolvedPlaces=assessment.status==='ready'?assessment.places.map(item=>item.resolved!):selectedPlaces;
      const {places,indices}=mapResolvedPhotoPlaces(resolvedPlaces,photoPlaceIndices);
      const canonicalWaypoints=assessment.status==='ready'?(assessment.waypoints??[]).map(item=>item.resolved!):waypoints;
      const waypointIssue=waypointValidationMessage(canonicalWaypoints,places);
      if(waypointIssue)throw new Error(waypointIssue);
      const snapshot={files:photos.map(photo=>photo.file),indices};
      const response=await fetch('/api/course',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({places,waypoints:canonicalWaypoints,origin:origin.trim(),departureTime,dayCount,durationMode,pace,photo_place_indices:snapshot.indices}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60000)])});
      const parsed=CourseResponseSchema.safeParse(await readApiResponse(response,'일정 생성'));
      if(!parsed.success)throw new Error('생성된 일정 정보를 읽지 못했습니다. 다시 시도해 주세요.');
      if(requestId!==preflightRequest.current||controller.signal.aborted)return;
      const data=parsed.data;
      if(course&&!isDemo&&data.isDemo)throw new Error('실제 재생성 결과를 받지 못했습니다.');
      setCourse(data.course);setResultPhotos(data.isDemo?{files:[],indices:[]}:snapshot);setIsDemo(Boolean(data.isDemo));setMessage(data.message||'');
      setTimeout(()=>resultRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),80);
    } catch(error) {
      if(requestId===preflightRequest.current&&!controller.signal.aborted)setGenerationError({message:`${requestErrorMessage(error,'일정 생성 연결에 실패했습니다.')}${course?' 기존 일정과 사진 연결은 변경하지 않았습니다.':''}`,code:error instanceof ApiResponseError?error.code:undefined,firstPlaceName});
    } finally {
      if(requestId===preflightRequest.current){activeGeneration.current=null;setBusy(null);}
    }
  }
  function changeGenerationDays() {
    const select=document.getElementById('trip-days');
    select?.focus({preventScroll:true});select?.scrollIntoView({behavior:'smooth',block:'center'});
  }
  function changeGenerationPriority() {
    const card=photos[0]?document.getElementById(`photo-${photos[0].id}`):null;
    const button=card?.querySelector<HTMLButtonElement>('.photo-priority-controls button:not(:disabled)');
    (button??card)?.focus({preventScroll:true});card?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function extendGenerationDuration() {
    invalidatePreflight();setDurationMode('extend');
    setMessage('모두 방문하도록 기간을 늘리는 모드로 변경했습니다. ‘일정 만들기’를 눌러 주세요.');
    const trigger=document.getElementById('trip-preflight-trigger');
    trigger?.focus({preventScroll:true});trigger?.scrollIntoView({behavior:'smooth',block:'center'});
  }
  const working=Boolean(busy||saving||replannerBusy);
  const loadingText=saving?'일정 저장 중…':replannerBusy?'기존 일정 재계획 중…':busy==='analyze'?`사진 ${progress.current}/${progress.total} 분석 중…`:busy==='preflight'?'장소·자동차 이동시간 확인 중…':'일정 구성 중…';
  return <main className="page-container planner-page">
    <section className="hero"><div className="hero-copy"><h1>사진으로<br/><span>여행 일정 만들기</span></h1><p>가고 싶은 사진의 우선순위와 여행 기간에 맞춰 일정을 만듭니다.</p><div className="hero-details"><span><Icon name="camera" size={15}/>사진 최대 {MAX_TRAVEL_PHOTOS}장</span><span><Icon name="clock" size={15}/>여행 기간 직접 선택</span></div></div><div className="hero-postcards"><div className="postcard-main"><Scenery/><div className="postcard-caption">국내·해외 여행 일정</div></div></div></section>
    <section className="upload-section" aria-label="여행 정보와 사진"><div className="upload-intro"><span className="section-index">01 — 여행 정보</span><h2>출발 정보</h2><p>시간은 출발지 현지 시각 기준으로 입력하세요.</p></div><div className="upload-controls">
      <div className="upload-options"><label htmlFor="origin"><Icon name="transport" size={16}/><span>출발지</span><input id="origin" placeholder="예: 대한민국 서울역" required maxLength={100} value={origin} disabled={working} onChange={event=>{invalidatePreflight();setOrigin(event.target.value);}}/></label><label htmlFor="departure-time"><Icon name="clock" size={16}/><span>출발시간</span><input id="departure-time" type="time" required value={departureTime} disabled={working} onInput={event=>{invalidatePreflight();setDepartureTime(event.currentTarget.value);}} onChange={event=>{invalidatePreflight();setDepartureTime(event.target.value);}}/></label><label htmlFor="trip-days"><span>{durationMode==='fixed'?'최대 여행일수':'최소 여행일수'}</span><select id="trip-days" value={dayCount} disabled={working} onChange={event=>{invalidatePreflight();setDayCount(Number(event.target.value));}}>{Array.from({length:7},(_,i)=><option key={i+1} value={i+1}>{i+1}일</option>)}</select></label><span>출발지·출발시간은 필수입니다. 기간을 유지할지, 모두 방문하도록 늘릴지 선택하세요.</span></div>
      <fieldset className="duration-mode-selector" disabled={working}><legend>여행 기간 조정</legend><label className={durationMode==='fixed'?'selected':''}><input type="radio" name="duration-mode" value="fixed" checked={durationMode==='fixed'} onChange={()=>{invalidatePreflight();setDurationMode('fixed');}}/><span><strong>입력한 일수 안에서 우선순위대로</strong><small>입력한 일수를 넘기지 않고, 시간이 부족한 장소는 제외해요.</small></span></label><label className={durationMode==='extend'?'selected':''}><input type="radio" name="duration-mode" value="extend" checked={durationMode==='extend'} onChange={()=>{invalidatePreflight();setDurationMode('extend');}}/><span><strong>모두 방문하도록 일수 늘리기</strong><small>입력한 일수 이상으로 계획하고, 필요하면 최대 14일까지 늘려요.</small></span></label></fieldset>
      <fieldset className="pace-selector" disabled={working}><legend>여행 속도</legend><div>{TRAVEL_PACES.map(option=><label key={option.value} className={pace===option.value?'selected':''}><input type="radio" name="pace" value={option.value} checked={pace===option.value} onChange={()=>{invalidatePreflight();setPace(option.value);}}/><strong>{option.label}</strong><small>{option.description}</small></label>)}</div></fieldset>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="visually-hidden" id="travel-photo" disabled={working||!readyToUpload||photos.length>=MAX_TRAVEL_PHOTOS} onChange={event=>void addPhotos(Array.from(event.target.files??[]))}/>
      <button className="upload-box" disabled={working||!readyToUpload||photos.length>=MAX_TRAVEL_PHOTOS} onClick={()=>fileRef.current?.click()}><span className="upload-icon"><Icon name="camera" size={26}/></span><span><strong>{photos.length?`사진 추가 (${photos.length}/${MAX_TRAVEL_PHOTOS})`:'여행지 사진 선택'}</strong><small>JPG, PNG, WEBP · 사진당 5MB 이하 · 여러 장 선택 가능</small></span><span className="upload-arrow"><Icon name="arrow"/></span></button>
    </div></section>
    <WaypointInput waypoints={waypoints} photoPlaces={selectedPlaces} disabled={working} defaultScope={getTripScope(allSelectedPlaces)==='international'?'international':'domestic'} onChange={next=>{invalidatePreflight();setWaypoints(next);}}/>
    {message&&<p className="notice" role="status">{message}</p>}
    {working&&<section className="loading-card" role="status" aria-live="polite"><span className="loading-spinner"/><div><h3>{loadingText}</h3><p>{busy==='analyze'?'사진별 장소를 순서대로 확인합니다.':'선택한 장소와 이동·방문 시간을 반영하고 있습니다.'}</p></div></section>}
    {photos.length>0&&<section className="photo-selection" aria-label="사진별 방문 장소"><div className="section-title-row"><div><span className="section-index">02 — 방문 장소</span><h2>방문할 장소와 우선순위</h2></div><span className="sample-disclaimer">{photos.filter(photo=>photo.selected).length}/{photos.length}장 장소 선택됨</span></div><p className="photo-selection-note">위에 있는 사진일수록 먼저 방문하고 싶은 장소입니다. ↑ ↓ 버튼으로 우선순위를 바꿀 수 있어요.</p><div className="photo-list">{photos.map((photo,index)=><article className="photo-place-card" id={`photo-${photo.id}`} tabIndex={-1} key={photo.id}>
      <div className="photo-place-header"><Image src={photo.preview} alt={`여행 사진 ${index+1}`} width={80} height={80} unoptimized/><div><span>{index+1}순위 · 사진 {index+1}</span><h3>{photo.selected?.name??'장소 선택 필요'}</h3><p>{photo.selected?.region??'사진의 장소를 선택하거나 직접 입력하세요.'}{photo.selected&&photo.selected.region!=='해외'&&` · ${classifyPlace(photo.selected)==='domestic'?'국내':classifyPlace(photo.selected)==='international'?'해외':'국가 확인 필요'}`}</p></div><button type="button" className="remove-photo" disabled={working} onClick={()=>removePhoto(photo.id)} aria-label={`사진 ${index+1} 제거`}>제거</button></div>
      <div className="photo-priority-controls" aria-label={`사진 ${index+1} 방문 우선순위 조정`}><button type="button" disabled={working||index===0} onClick={()=>movePhoto(photo.id,-1)} aria-label={`${index+1}순위 사진 우선순위 올리기`}>↑ 우선순위 올리기</button><button type="button" disabled={working||index===photos.length-1} onClick={()=>movePhoto(photo.id,1)} aria-label={`${index+1}순위 사진 우선순위 내리기`}>↓ 우선순위 내리기</button></div>
      {photo.error&&<div className="photo-analysis-error"><p className="photo-place-error">{photo.error}</p><button type="button" disabled={working} onClick={()=>void retryPhoto(photo)} aria-label={`사진 ${index+1} 다시 분석`}>사진 다시 분석</button><span>또는 아래에서 장소를 직접 입력해 주세요.</span></div>}
      {photo.candidates.length>0&&<div className="photo-candidates">{photo.candidates.map((place,i)=><button key={i} type="button" disabled={working} aria-pressed={photo.selected===place} onClick={()=>selectPlace(photo.id,place)}><strong>{place.name}</strong><span>{place.region} · {place.coordinate_source==='gps'?'사진 GPS':place.coordinate_source==='kakao'?'장소 검색 후보':'AI 추정 후보'} · 확신도 {Math.round(place.confidence*100)}%</span></button>)}</div>}
      {photo.selected&&photo.selected.confidence<.7&&photo.candidates.includes(photo.selected)&&<p className="photo-selection-note">사진에서 추정한 후보를 자동 선택했어요. 다른 장소라면 ‘장소 수정’으로 바꿔 주세요.</p>}
      {photo.selected&&<PhotoPlaceConfirmation place={photo.selected} photoNumber={index+1} disabled={working} onEdit={()=>{const details=document.getElementById(`manual-${photo.id}`) as HTMLDetailsElement|null;if(details)details.open=true;document.getElementById(`place-${photo.id}`)?.focus();}}/>}
      <details id={`manual-${photo.id}`} className="manual-place" open={photo.needsManual}><summary>장소 직접 입력</summary><div><label htmlFor={`place-${photo.id}`} className="visually-hidden">사진 {index+1}의 장소</label><select aria-label={`사진 ${index+1} 장소 범위`} disabled={working} value={manualScopes[photo.id]??''} onChange={event=>{invalidatePreflight();setManualScopes(current=>({...current,[photo.id]:event.target.value}));setPhotos(current=>current.map(item=>item.id===photo.id?{...item,selected:null}:item));}}><option value="">국내 / 해외 선택</option><option value="domestic">국내</option><option value="international">해외</option></select><input id={`place-${photo.id}`} value={manualNames[photo.id]??''} maxLength={200} placeholder="예: 프랑스 파리 에펠탑" disabled={working} onChange={event=>{invalidatePreflight();setManualNames(current=>({...current,[photo.id]:event.target.value}));setPhotos(current=>current.map(item=>item.id===photo.id?{...item,selected:null}:item));}}/><button type="button" disabled={working||!manualNames[photo.id]?.trim()||!manualScopes[photo.id]} onClick={()=>selectPlace(photo.id,{name:manualNames[photo.id].trim(),region:manualScopes[photo.id]==='domestic'?'대한민국':'해외',...(manualScopes[photo.id]==='domestic'?{country_code:'KR'}:{}),confidence:1,reason:'사용자가 직접 입력한 장소입니다. 위치는 일정 생성 시 추정합니다.'})}>적용</button></div></details>
    </article>)}</div>{tripScope==='mixed'&&<p className="notice" role="alert">사진 장소와 텍스트 경유지의 국내·해외 범위를 맞춰 주세요. 국내와 해외를 함께 넣을 수 없습니다.</p>}{tripScope==='unknown'&&selectedPlaces.length>0&&<p className="notice" role="status">국가를 확인하지 못한 장소가 있습니다. ‘장소 직접 입력’에서 국내 또는 해외를 선택해 주세요.</p>}{photos.every(photo=>photo.selected)&&selectedPlaces.length<photos.length&&<p className="photo-selection-note">같은 장소는 한 번 방문하며, 연결된 사진 번호는 모두 유지합니다.</p>}<p className="photo-selection-note">{durationMode==='fixed'?'입력한 일수 안에서 높은 우선순위부터 반영하며, 시간 부족으로 제외한 장소는 결과에서 알려드립니다.':'모든 장소를 방문할 수 있도록 필요하면 여행일수를 늘립니다.'} 국내는 카카오 장소·자동차 경로를 참고하고, 해외는 AI 추천과 예상 이동시간을 사용합니다. 실제 운행편·영업시간은 방문 전에 확인하세요.</p><button id="trip-preflight-trigger" className="primary-button create-course-button" disabled={working||!readyToCreate} onClick={()=>void makeCourse()}>{busy==='preflight'?'장소·이동 확인 중…':busy==='course'?'일정 생성 중…':'일정 만들기'}</button>{currentPreflight&&<div ref={preflightResultRef} tabIndex={-1} className="automatic-preflight-result">{['ready','unsupported'].includes(currentPreflight.status)?<details><summary>장소·이동 조회 내용 보기 (선택)</summary><TripPreflight showActions={false} durationMode={durationMode} requestedDays={dayCount} assessment={currentPreflight} disabled={working} onSelectPlace={choosePreflightPlace} onRetry={()=>void makeCourse()} onGenerate={()=>void makeCourse()}/></details>:<TripPreflight showActions={false} durationMode={durationMode} requestedDays={dayCount} assessment={currentPreflight} disabled={working} onSelectPlace={choosePreflightPlace} onSelectWaypoint={(index,place)=>{invalidatePreflight();setWaypoints(current=>current.map((item,itemIndex)=>itemIndex===index?place:item));}} onRetry={()=>void makeCourse()} onGenerate={()=>void makeCourse()}/>}</div>} {generationError&&!working&&<GenerationErrorPanel error={generationError} onChangeDays={changeGenerationDays} onChangePriority={changeGenerationPriority} onExtend={extendGenerationDuration} onRetry={()=>void makeCourse()}/>}</section>}
    {!working&&<section className="sample-section"><div className="section-title-row"><div><span className="section-index">샘플 미리보기</span><h2>샘플 일정</h2></div><span className="sample-disclaimer">업로드한 사진과 무관한 예시입니다.</span></div><div className="destination-grid" aria-label="샘플 여행지">{destinations.map(destination=><button className={`destination-card ${isDemo&&course&&selectedRegion===destination.id?'selected':''}`} key={destination.id} onClick={()=>showDemo(destination.id)}><div className="destination-art"><Scenery region={destination.id}/><span>{destination.id==='world'?'해외 · 3일':'국내 · 1일'}</span></div><div className="destination-copy"><div><h3>{destination.name}</h3><p>{destination.caption}</p></div><span className="destination-arrow"><Icon name="arrow" size={19}/></span></div></button>)}</div></section>}
    <div ref={resultRef} className="result-anchor">{course&&!isDemo&&<PhotoCourseMapping course={course} files={resultPhotos.files} indices={resultPhotos.indices}/>} {course&&<CourseView course={course} isDemo={isDemo}>{!isDemo&&<div className="share-actions"><button className="primary-button" disabled={working} onClick={()=>void persist(course)}>{saving?'저장 중…':'일정 저장하고 공유하기'}</button><small>공유 페이지에는 사진을 표시하지 않습니다. 로그인한 사용자의 사진만 비공개 저장합니다.</small></div>}<CourseReplanner course={course} disabled={Boolean(busy||saving)} onBusyChange={setReplannerBusy} onReplanned={next=>{setCourse(next);setIsDemo(false);setResultPhotos(current=>({...current,indices:next.photo_place_indices??current.indices}));setTimeout(()=>resultRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),80);}}/></CourseView>}</div>
    <footer className="site-footer"><span className="footer-brand">네컷여행</span></footer>
    <div className="mobile-upload-dock"><button disabled={working||!readyToUpload||(photos.length>0&&!readyToCreate)} onClick={()=>photos.length?void makeCourse():fileRef.current?.click()}><Icon name="camera" size={20}/>{working?loadingText:photos.length?'일정 만들기':'여행지 사진 선택'}</button></div>
  </main>;
}
