'use client';
import { createBrowserSupabase } from './supabase';
import { readApiResponse } from './api-response';
import { z } from 'zod';
import type { Course } from './types';
export async function saveCourse(course: Course, photo: File | File[] | null) {
 const photos=photo ? (Array.isArray(photo)?photo:[photo]) : [];
 const response=await fetch('/api/courses',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({course}),signal:AbortSignal.timeout(25000)});
 const parsed=z.object({id:z.string().uuid()}).safeParse(await readApiResponse(response,'일정 저장'));
 if(!parsed.success)throw new Error('저장 결과를 확인하지 못했습니다. 다시 시도해 주세요.');
 const result=parsed.data;

 let photoFailed=false;
 const supabase=createBrowserSupabase();
 if(supabase&&photos.length){
  try{
   const {data:{user},error:authError}=await supabase.auth.getUser();
   if(authError && authError.name!=='AuthSessionMissingError')throw authError;
   if(user){
    const paths:string[]=[];
    try {
     for(let index=0;index<photos.length;index++) {
      const path=`${user.id}/${result.id}/${index}.jpg`;
      const {error}=await supabase.storage.from('photos').upload(path,photos[index],{contentType:photos[index].type,upsert:false});
      if(error)throw error;
      paths.push(path);
     }
     const update=await supabase.from('courses').update({photo_path:paths[0]}).eq('id',result.id).eq('user_id',user.id).select('id').single();
     if(update.error)throw update.error;
    } catch(error) { if(paths.length)await supabase.storage.from('photos').remove(paths);throw error; }
   }
  }catch{photoFailed=true;}
 }
 return {id:result.id as string,photoFailed};
}
