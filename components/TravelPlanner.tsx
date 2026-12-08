'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveCourse } from '@/lib/save-course';
import { hasSupabase } from '@/lib/supabase';
import { AnalyzeResponseSchema, CourseSchema, type Course, type PlaceGuess } from '@/lib/types';
import { getSample } from '@/lib/samples';
import { prepareImage } from '@/lib/image';
import { CourseView } from './CourseView';
import { Scenery } from './Scenery';
import { Icon } from './Icon';
const destinations = [{id:'jeju',name:'제주',caption:'바다와 오름 사이',tag:'느긋한 하루'},{id:'busan',name:'부산',caption:'파도와 도시의 리듬',tag:'도시 산책'},{id:'gangneung',name:'강릉',caption:'커피 향이 머무는 곳',tag:'감성 충전'}];
const stages = ['장소 찾는 중…','맛집 모으는 중…','코스 짜는 중…'];
export function TravelPlanner({ initialDemo = false, initialRegion = 'jeju', initialAuthError = false }: { initialDemo?: boolean; initialRegion?: string; initialAuthError?: boolean }) {
  const router=useRouter();
  const [saving,setSaving]=useState(false);
  const [course, setCourse] = useState<Course | null>(()=>initialDemo?getSample(initialRegion):null);
  const [isDemo,setIsDemo] = useState(initialDemo);
  const [origin,setOrigin] = useState('');
  const [departureTime,setDepartureTime] = useState('');
  const readyToCreate = Boolean(origin.trim() && departureTime);
  const [busy,setBusy] = useState(false);
  const [stage,setStage] = useState(0);
  const [candidates,setCandidates] = useState<PlaceGuess[]>([]);
  const [message,setMessage] = useState(initialAuthError ? '로그인을 완료하지 못했어요. 다시 시도하거나 로그인 없이 여행을 만들어 주세요.' : '');
  const [photoUrl,setPhotoUrl] = useState('');
  const [selectedRegion,setSelectedRegion] = useState(initialRegion);
  const fileRef=useRef<HTMLInputElement>(null);
  const resizedPhoto=useRef<File|null>(null);
  const resultRef=useRef<HTMLDivElement>(null);
  useEffect(()=>()=>{if(photoUrl) URL.revokeObjectURL(photoUrl);},[photoUrl]);
  useEffect(()=> {
    if(!busy || stage===0) return;
    const timer=setTimeout(()=>setStage(2),2000); return ()=>clearTimeout(timer);
  },[busy,stage]);
  function showDemo(region:string,notice='') {
    setCourse(getSample(region));setSelectedRegion(region);setIsDemo(true);setCandidates([]);setMessage(notice);setBusy(false);
    setTimeout(()=>resultRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),80);
  }
  async function persist(nextCourse:Course) {
    setSaving(true);
    try {const saved=await saveCourse(nextCourse,resizedPhoto.current);router.push(`/c/${saved.id}${saved.photoFailed?'?photo=failed':''}`);}
    catch(error){setMessage(error instanceof Error?error.message:'저장에 실패했어요. 아래에서 다시 저장할 수 있어요.');}
    finally{setSaving(false);}
  }
  async function makeCourse(place:PlaceGuess) {
    if(!readyToCreate){setMessage('출발지와 출발시간을 입력해 주세요.');return;}
    setCandidates([]);setBusy(true);setStage(1);setMessage('');
    try {
      const response=await fetch('/api/course',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({place,origin:origin.trim(),departureTime}),signal:AbortSignal.timeout(60000)});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'코스를 만들지 못했어요.');
      const nextCourse=CourseSchema.parse(data.course);
      // Persistence is integrated here after generation; demos must never be auto-saved.
      setCourse(nextCourse);setIsDemo(Boolean(data.isDemo));setMessage(data.message||'');
      setTimeout(()=>resultRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),80);
      if(!data.isDemo && hasSupabase()) await persist(nextCourse);
    } catch { showDemo(place.region,'여행 서비스를 잠시 연결하지 못했어요. 대신 준비된 샘플 코스를 보여드릴게요.'); }
    finally {setBusy(false);}
  }
  async function analyze(file?:File) {
    if(!file) return;
    if(!readyToCreate){setMessage('출발지와 출발시간을 입력해 주세요.');return;}
    setBusy(true);setStage(0);setMessage('');setCandidates([]);setCourse(null);
    try {
      const prepared=await prepareImage(file);resizedPhoto.current=prepared.file;
      setPhotoUrl(URL.createObjectURL(prepared.file));
      const form=new FormData();form.append('image',prepared.file);if(prepared.gps) form.append('gps',JSON.stringify(prepared.gps));
      let response:Response;
      try { response=await fetch('/api/analyze',{method:'POST',body:form,signal:AbortSignal.timeout(60000)}); }
      catch { showDemo('jeju','사진 분석에 연결하지 못했어요. 업로드한 사진의 분석 결과 대신 제주 샘플을 보여드려요.');return; }
      const data=await response.json();
      if(!response.ok) {
        if(response.status>=500||response.status===429){showDemo('jeju','사진을 분석하지 못해 제주 샘플을 보여드려요. 업로드한 사진의 인식 결과가 아니에요.');return;}
        throw new Error(data.error||'사진을 확인하고 다시 시도해 주세요.');
      }
      const result=AnalyzeResponseSchema.parse(data);
      if(result.isDemo){showDemo(result.candidates[0].region,result.message||'사진 인식 대신 준비된 샘플을 보여드려요.');return;}
      if(Math.max(...result.candidates.map(item=>item.confidence))<.7){setCandidates(result.candidates);setBusy(false);return;}
      await makeCourse([...result.candidates].sort((a,b)=>b.confidence-a.confidence)[0]);
    } catch(error) {setMessage(error instanceof Error?error.message:'사진을 다시 선택해 주세요.');setBusy(false);}
    finally { if(fileRef.current) fileRef.current.value=''; }
  }
  return <>
    <main className="page-container planner-page">
      <section className="hero"><div className="hero-copy"><h1>사진으로<br/><span>여행 코스 만들기</span></h1><p>여행지 사진을 올리면 주변 장소와 이동 경로를 추천합니다.</p><div className="hero-details"><span><Icon name="pin" size={15}/>사진으로 장소 찾기</span><span className="detail-dot">·</span><span><Icon name="clock" size={15}/>나만의 하루 코스</span></div></div><div className="hero-postcards"><div className="postcard-back"/><div className="postcard-main"><Scenery/><div className="postcard-caption"><span>여행 코스 예시</span><Icon name="sparkle" size={18}/></div></div><span className="floating-note"><Icon name="pin" size={16}/> 사진 속, 그곳으로</span></div></section>
      <section className="upload-section" aria-label="사진 업로드"><div className="upload-intro"><span className="section-index">01 — 시작하기</span><h2>어떤 풍경으로 떠날까요?</h2><p>여행지 사진을 선택하세요.</p></div><div className="upload-controls"><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="visually-hidden" id="travel-photo" disabled={busy||saving||!readyToCreate} onChange={event=>void analyze(event.target.files?.[0])}/><div className="upload-options"><label htmlFor="origin"><Icon name="transport" size={16}/><span>출발지</span><input id="origin" placeholder="예: 서울역, 강남역" required value={origin} maxLength={100} disabled={busy||saving} onChange={event=>setOrigin(event.target.value)}/></label><label htmlFor="departure-time"><Icon name="clock" size={16}/><span>출발시간</span><input id="departure-time" type="time" required value={departureTime} disabled={busy||saving} onInput={event=>setDepartureTime(event.currentTarget.value)} onChange={event=>setDepartureTime(event.target.value)}/></label><span>{readyToCreate?'사진은 공유 페이지에 공개되지 않습니다.':'출발지와 출발시간을 입력한 뒤 사진을 선택하세요.'}</span></div><button className="upload-box" disabled={busy||saving||!readyToCreate} onClick={()=>fileRef.current?.click()}><span className="upload-icon"><Icon name="camera" size={26}/></span><span><strong>{busy?'여행을 준비하고 있어요':'사진으로 코스 만들기'}</strong><small>JPG, PNG, WEBP · 원본 5MB 이하, 자동 리사이즈</small></span><span className="upload-arrow"><Icon name="arrow"/></span></button></div></section>
      {message && <p className="notice" role="status">{message}</p>}
      {busy && <section className="loading-card" role="status" aria-live="polite"><span className="loading-spinner"/><div><h3>{stages[stage]}</h3><p>장소와 이동 경로를 확인하고 있습니다.</p><div className="loading-steps">{stages.map((label,i)=><span className={i<=stage?'active':''} key={label}>{i<stage?'✓':`0${i+1}`} {label.replace('…','')}</span>)}</div></div></section>}
      {candidates.length>0 && <section className="candidate-section"><span className="section-index">사진 속 장소 확인</span><h2>어느 곳에 가까운가요?</h2><p>사진만으로는 확신하기 어려워요. 여행하고 싶은 장소를 골라주세요.</p><div className="candidate-grid">{candidates.map((place,i)=><button key={`${place.name}-${i}`} className="candidate-card" onClick={()=>void makeCourse(place)}><span><Icon name="pin"/>{place.region}</span><h3>{place.name}</h3><p>{place.reason}</p><small>사진 인식 확신도 {Math.round(place.confidence*100)}%</small><b>이곳으로 떠나기 <Icon name="arrow" size={15}/></b></button>)}</div></section>}
      {!busy && !candidates.length && <section className="sample-section"><div className="section-title-row"><div><span className="section-index">{course?'다른 여행도 둘러보기':'02 — 먼저 떠나보기'}</span><h2>{course?'다른 샘플 코스':'샘플 코스'}</h2></div><span className="sample-disclaimer">미리 준비한 3가지 샘플 여행</span></div><div className="destination-grid" aria-label="샘플 여행지">{destinations.map(destination=><button className={`destination-card ${isDemo&&course&&selectedRegion===destination.id?'selected':''}`} key={destination.id} onClick={()=>showDemo(destination.id)}><div className="destination-art"><Scenery region={destination.id}/><span>{destination.tag}</span></div><div className="destination-copy"><div><h3>{destination.name}</h3><p>{destination.caption}</p></div><span className="destination-arrow"><Icon name="arrow" size={19}/></span></div></button>)}</div></section>}
      <div ref={resultRef} className="result-anchor">{course && <CourseView course={course} isDemo={isDemo}>{!isDemo && <div className="share-actions"><button className="primary-button" disabled={saving} onClick={()=>void persist(course)}>{saving?'저장하는 중…':'코스 저장하고 공유하기'}</button><small>공유 링크에는 코스만 공개돼요. 사진은 로그인한 사용자만 비공개 저장해요.</small></div>}</CourseView>}</div>
      {photoUrl && !isDemo && <p className="photo-private-note">선택한 사진은 이 브라우저에서만 미리 확인할 수 있어요. <a href={photoUrl} target="_blank" rel="noreferrer">사진 확인</a></p>}
      <footer className="site-footer"><span className="footer-brand"><Icon name="sparkle" size={18}/> 한컷여행</span></footer>
    <div className="mobile-upload-dock"><button disabled={busy||saving||!readyToCreate} onClick={()=>fileRef.current?.click()}><Icon name="camera" size={20}/>{busy?stages[stage]:saving?'저장하는 중…':course?'새 사진으로 여행 만들기':'사진으로 코스 만들기'}</button></div>
    </main>
    </>;
}
