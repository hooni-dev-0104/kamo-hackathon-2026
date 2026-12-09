'use client';
import { useEffect, useRef } from 'react';
import type { Course } from '@/lib/types';

function LocalPhoto({ file, number }: { file: File; number: number }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // A local object URL is attached and revoked with this private preview's lifetime.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} alt={`코스 생성 시 선택한 사진 ${number}`} width={64} height={64} />;
}
export function PhotoCourseMapping({ course, files, indices }: { course: Course; files: File[]; indices: number[] }) {
  if (!files.length) return null;
  return <section className="photo-course-mapping" aria-label="사진별 일정 연결"><h3>사진 속 장소, 일정에서 찾아보기</h3><p>이 결과를 만들 때 선택한 사진입니다. 사진은 공유 페이지에 표시되지 않습니다.</p><ol>{files.map((file, index) => {
    const stopIndex = course.stops.findIndex(stop => stop.source_place_index === indices[index]);
    const stop = course.stops[stopIndex];
    const skipped = course.skipped_places?.find(place => place.source_place_index === indices[index]);
    return <li key={index}><LocalPhoto file={file} number={index + 1}/><div><strong>{index + 1}순위 · 사진 {index + 1}</strong>{stop ? <a href={`#course-stop-${stopIndex}`}>{stop.day ?? 1}일차 {stop.time} · {stop.name} <span aria-hidden="true">↓</span></a> : skipped ? <span className="photo-excluded"><b>이번 일정 제외 · {skipped.name}</b>{skipped.reason}</span> : <span>연결된 방문 일정을 확인해 주세요.</span>}</div></li>;
  })}</ol></section>;
}
