'use client';
import { createBrowserSupabase } from './supabase';
import type { Course } from './types';
export async function saveCourse(course: Course, photo: File | null) {
 const response=await fetch('/api/courses',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({course}),signal:AbortSignal.timeout(25000)});
 const result=await response.json();
 if(!response.ok||!result.id)throw Error(result.error||'코스를 저장하지 못했어요.');
 let photoFailed=false;
 const supabase=createBrowserSupabase();
 if(supabase&&photo){
  try{
   const {data:{user},error:authError}=await supabase.auth.getUser();
   if(authError && authError.name!=='AuthSessionMissingError')throw authError;
   if(user){
    const path=`${user.id}/${result.id}.jpg`;
    const {error}=await supabase.storage.from('photos').upload(path,photo,{contentType:photo.type,upsert:false});
    if(error)throw error;
    const update=await supabase.from('courses').update({photo_path:path}).eq('id',result.id).eq('user_id',user.id).select('id').single();
    if(update.error){await supabase.storage.from('photos').remove([path]);throw update.error;}
   }
  }catch{photoFailed=true;}
 }
 return {id:result.id as string,photoFailed};
}
