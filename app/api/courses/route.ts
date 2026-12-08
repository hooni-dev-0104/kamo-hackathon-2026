import { NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { readCourseBody, CourseInputTooLargeError } from '@/lib/course';
import { CourseSchema } from '@/lib/types';
export const maxDuration = 60;
export async function POST(request: Request) {
 const headers = { 'Cache-Control':'private, no-store' };
 try {
  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) return NextResponse.json({error:'올바른 페이지에서 다시 시도해 주세요.'},{status:403,headers});
  const text=await readCourseBody(request,AbortSignal.any([request.signal,AbortSignal.timeout(10000)]),500000);
  if(text.length>500000) return NextResponse.json({error:'코스 내용이 너무 큽니다.'},{status:413,headers});
  let course;
  try {course=CourseSchema.parse(JSON.parse(text).course);}catch{return NextResponse.json({error:'코스 내용을 다시 확인해 주세요.'},{status:400,headers});}
  const supabase=await createServerSupabase();
  if(!supabase)return NextResponse.json({error:'저장 서비스가 아직 연결되지 않았어요. 현재 화면에서 코스를 확인해 주세요.'},{status:503,headers});
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError && authError.name!=='AuthSessionMissingError') return NextResponse.json({error:'로그인 상태를 확인하지 못했어요. 잠시 후 다시 저장해 주세요.'},{status:503,headers});
  const {data,error}=await supabase.from('courses').insert({user_id:user?.id??null,place:course.place,course,is_public:true}).select('id').single();
  if(error||!data)throw Error('save');
  return NextResponse.json({id:data.id},{headers});
 }catch(error){if(error instanceof CourseInputTooLargeError)return NextResponse.json({error:'코스 내용이 너무 큽니다.'},{status:413,headers});return NextResponse.json({error:'코스를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'},{status:503,headers});}
}
