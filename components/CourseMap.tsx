'use client';
import { useEffect, useRef, useState } from 'react';
import type { Course } from '@/lib/types';

type LatLng = object;
type KakaoMaps = {
  load: (callback: () => void) => void;
  LatLng: new (lat: number, lng: number) => LatLng;
  Map: new (element: HTMLElement, options: {center:LatLng;level:number}) => { setBounds: (bounds: object) => void };
  LatLngBounds: new () => { extend: (point: LatLng) => void };
  CustomOverlay: new (options: {position:LatLng;content:HTMLElement;map:object;yAnchor:number}) => object;
  Polyline: new (options: {path:LatLng[];strokeWeight:number;strokeColor:string;strokeOpacity:number;strokeStyle:string;map:object}) => object;
};
declare global { interface Window { kakao?: { maps: KakaoMaps } } }
let sdkPromise: Promise<KakaoMaps> | undefined;
function loadMaps(key: string) {
  if (!sdkPromise) sdkPromise = new Promise<KakaoMaps>((resolve, reject) => {
    const existing = document.getElementById('kakao-map-sdk');
    const onLoad = () => window.kakao?.maps.load(() => resolve(window.kakao!.maps));
    if (window.kakao?.maps) { onLoad(); return; }
    const script = (existing || document.createElement('script')) as HTMLScriptElement;
    script.id = 'kakao-map-sdk';
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false`;
    script.onload = onLoad; script.onerror = () => reject(new Error('지도 불러오기 실패'));
    if (!existing) document.head.appendChild(script);
  });
  return sdkPromise;
}
function DomesticCourseMap({ course }: { course: Course }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
  useEffect(() => {
    if (!key) return;
    let active = true;
    const timer = setTimeout(() => { if (active) setFailed(true); }, 9000);
    loadMaps(key).then(maps => {
      if (!active || !mapRef.current) return;
      const first = course.stops[0];
      const map = new maps.Map(mapRef.current, { center:new maps.LatLng(first.lat,first.lng),level:5 });
      const bounds = new maps.LatLngBounds();
      course.stops.forEach((stop,index) => {
        const position = new maps.LatLng(stop.lat,stop.lng); bounds.extend(position);
        const content = document.createElement('span'); content.className='map-marker'; content.textContent=String(index+1); content.title=stop.name;
        new maps.CustomOverlay({position,content,map,yAnchor:1});
      });
      const points = course.route?.length ? course.route : course.stops;
      new maps.Polyline({path:points.map(point=>new maps.LatLng(point.lat,point.lng)),strokeWeight:4,strokeColor:'#22695f',strokeOpacity:.85,strokeStyle:course.route?.length?'solid':'shortdash',map});
      map.setBounds(bounds); setLoaded(true); setFailed(false); clearTimeout(timer);
    }).catch(()=> { if(active) setFailed(true); });
    return () => { active=false; clearTimeout(timer); };
  }, [course,key]);
  const points = course.stops.map((_,i)=>`${50+i*48},${i%2?130:75}`).join(' ');
  return <div className="map-shell">
    <div ref={mapRef} className={`live-map ${loaded?'visible':''}`} aria-label="카카오맵 여행 동선" />
    {!loaded && <div className="map-preview"><span className="map-water"/><span className="map-road road-one"/><span className="map-road road-two"/><svg viewBox="0 0 400 215" aria-hidden="true"><polyline points={points} fill="none" stroke="#34766c" strokeWidth="3" strokeDasharray="6 5"/>{course.stops.map((_,i)=><g key={i}><circle cx={50+i*48} cy={i%2?130:75} r="15" fill={i===0?'#d9794e':'#28695f'}/><text x={50+i*48} y={(i%2?130:75)+5} textAnchor="middle" fill="white" fontSize="12" fontWeight="bold">{i+1}</text></g>)}</svg><span className="map-label">{course.place.region} · {course.place.name}</span></div>}
    <p className="map-caption">{loaded ? (course.route?.length ? '이동 동선 · 구간별 이동수단과 조회 근거는 타임라인에서 확인하세요' : '장소 간 직선 동선 · 실제 길찾기 경로와 달라요') : failed ? '지도를 불러오지 못해 동선 미리보기를 표시했어요.' : key ? '지도를 불러오는 중…' : '동선 미리보기 · 실제 지도와 위치 비율이 달라요'}</p>
  </div>;
}

export function CourseMap({course}:{course:Course}) {
 const domestic=course.planning_source!=='llm'&&course.stops.every(point=>point.lat>=33&&point.lat<=39&&point.lng>=124&&point.lng<=132);
 if(domestic)return <DomesticCourseMap course={course}/>;
 const points=course.stops;
 const minLat=Math.max(-85,Math.min(...points.map(p=>p.lat))-.08),maxLat=Math.min(85,Math.max(...points.map(p=>p.lat))+.08);
 const minLng=Math.max(-180,Math.min(...points.map(p=>p.lng))-.08),maxLng=Math.min(180,Math.max(...points.map(p=>p.lng))+.08);
 const first=points.find(p=>p.source_place_index!==undefined)??points[0];
 const query=new URLSearchParams({bbox:`${minLng},${minLat},${maxLng},${maxLat}`,layer:'mapnik',marker:`${first.lat},${first.lng}`});
 return <div className="global-map"><div className="map-shell"><iframe title="해외 여행 지도" src={`https://www.openstreetmap.org/export/embed.html?${query}`} loading="lazy" referrerPolicy="no-referrer" className="world-map-frame"/><p className="map-caption">첫 방문 장소를 표시합니다. 위치·이동 시간은 AI 추정치입니다.</p></div><ol className="global-map-links">{(course.places??[course.place]).map((place,index)=>({place,index})).filter(({index})=>!course.skipped_places?.some(skipped=>skipped.source_place_index===index)).map(({place,index})=><li key={index}><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.name+' '+place.region)}`} target="_blank" rel="noreferrer">{index+1}. {place.name} ↗</a></li>)}</ol></div>;
}
