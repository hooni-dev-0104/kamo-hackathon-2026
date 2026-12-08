import Link from 'next/link';
import { createServerSupabase } from '@/lib/supabase-server';
import { CourseSchema } from '@/lib/types';
export const dynamic='force-dynamic';
export default async function MyCourses(){
 const supabase=await createServerSupabase();
 if(!supabase)return <main className="page-container empty-state"><span className="eyebrow">MY LITTLE GETAWAYS</span><h1>나의 여행 보관함</h1><p>로그인 서비스 준비 중이에요. 지금은 샘플 여행을 둘러보세요.</p><Link href="/?demo=1">샘플 여행 보기 →</Link></main>;
 let user;
 try{const result=await supabase.auth.getUser();user=result.data.user;}catch{return <main className="page-container empty-state"><h1>연결을 잠시 쉬고 있어요.</h1><p>잠시 후 다시 방문해 주세요.</p></main>;}
 if(!user)return <main className="page-container empty-state"><span className="eyebrow">MY LITTLE GETAWAYS</span><h1>마음에 든 여행을 모아보세요.</h1><p>위의 Google 로그인 버튼으로 로그인하면 내 코스를 보관할 수 있어요.</p><Link href="/">로그인 없이 여행 만들기 →</Link></main>;
 const {data,error}=await supabase.from('courses').select('id,course,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(50);
 return <main className="page-container empty-state"><span className="eyebrow">MY LITTLE GETAWAYS</span><h1>나의 여행 보관함</h1>{error?<p role="status">여행 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>:data?.length?<div className="saved-grid">{data.map(row=>{const parsed=CourseSchema.safeParse(row.course);if(!parsed.success)return null;return <Link className="saved-card" href={`/c/${row.id}`} key={row.id}><span>{parsed.data.place.region}</span><h2>{parsed.data.title}</h2><p>{parsed.data.place.name}</p><time>{new Date(row.created_at).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})}</time></Link>;})}</div>:<p>아직 저장한 여행이 없어요. 첫 여행을 만들어 볼까요?</p>}<Link href="/">새 여행 만들기 →</Link></main>;
}
