import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase-server';
import { CourseSchema } from '@/lib/types';
import { EditableCourseView } from '@/components/EditableCourseView';
import { CourseView } from '@/components/CourseView';
import { ShareButton } from '@/components/ShareButton';
import { getSample } from '@/lib/samples';
export const dynamic='force-dynamic';
export default async function SharedCourse({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{photo?:string}>}) {
 const {id}=await params;
 const photoFailed=(await searchParams).photo==='failed';
 if(['demo-jeju','demo-busan','demo-gangneung'].includes(id))return <main className="page-container"><CourseView course={getSample(id)} isDemo><ShareButton/></CourseView><Link href="/">나도 여행 만들기 →</Link></main>;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))notFound();
 const supabase=await createServerSupabase();
 if(!supabase)return <main className="page-container"><h1>공유 코스를 불러올 수 없어요.</h1><p>저장 서비스가 연결되면 다시 방문해 주세요.</p><Link href="/">새 여행 만들기</Link></main>;
 // Never fetch or serialize photo_path or user_id on a public share page.
 const {data,error}=await supabase.from('courses').select('course').eq('id',id).eq('is_public',true).maybeSingle();
 if(error)return <main className="page-container"><h1>잠시 후 다시 방문해 주세요.</h1><p>코스를 불러오는 중 연결이 끊겼어요.</p><Link href="/">홈으로</Link></main>;
 if(!data)notFound();
 const course=CourseSchema.safeParse(data.course);if(!course.success)notFound();
 return <main className="page-container">{photoFailed&&<p className="notice">코스는 저장했지만 사진을 저장하지 못했어요. 공유 코스는 정상적으로 사용할 수 있어요.</p>}<EditableCourseView key={id} course={course.data}/><Link href="/">사진 한 장으로 나도 여행 만들기 →</Link></main>;
}
