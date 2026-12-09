'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Course } from '@/lib/types';
import { saveCourse } from '@/lib/save-course';
import { CourseView } from './CourseView';
import { CourseReplanner } from './CourseReplanner';
import { ShareButton } from './ShareButton';

export function EditableCourseView({ course }: { course: Course }) {
  const router=useRouter();
  const [current,setCurrent]=useState(course);
  const [revised,setRevised]=useState(false);
  const [revision,setRevision]=useState(0);
  const [saving,setSaving]=useState(false);
  const [replanning,setReplanning]=useState(false);
  const [error,setError]=useState('');
  const resultRef=useRef<HTMLDivElement>(null);
  function apply(next:Course){
    setCurrent(next);setRevised(true);setRevision(value=>value+1);setError('');
    resultRef.current?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function saveCopy(){
    if(saving||replanning)return;
    setSaving(true);setError('');
    try{const result=await saveCourse(current,null);router.push(`/c/${result.id}`);}
    catch(error){setError(error instanceof Error?error.message:'새 일정을 저장하지 못했습니다. 다시 시도해 주세요.');}
    finally{setSaving(false);}
  }
  return <div ref={resultRef}>
    {revised&&<p className="notice" role="status">경유지를 반영한 새 일정입니다. 저장하면 별도 공유 링크가 만들어지며 기존 일정은 유지됩니다.</p>}
    <CourseView course={current}>
      <CourseReplanner key={revision} onBusyChange={setReplanning} disabled={saving} course={current} onReplanned={apply}/>
      {revised?<div className="share-actions"><button type="button" className="primary-button" disabled={saving||replanning} onClick={()=>void saveCopy()}>{saving?'저장 중…':'새 일정으로 저장하고 공유하기'}</button><small>기존 일정의 비공개 사진은 새 일정으로 복사하지 않습니다.</small>{error&&<p className="notice" role="alert">{error}</p>}</div>:<ShareButton/>}
    </CourseView>
  </div>;
}
