import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
export async function proxy(request: NextRequest){
 let response=NextResponse.next({request});
 if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)return response;
 const supabase=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{
  global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.any([...(init?.signal?[init.signal]:[]),AbortSignal.timeout(6000)])})},
  cookies:{getAll:()=>request.cookies.getAll(),setAll(values,headers){values.forEach(({name,value})=>request.cookies.set(name,value));response=NextResponse.next({request});values.forEach(({name,value,options})=>response.cookies.set(name,value,options));Object.entries(headers).forEach(([key,value])=>response.headers.set(key,value));}}
 });
 try{await supabase.auth.getClaims();}catch{/* Public travel remains available during an auth outage. */}
 response.headers.set('Cache-Control','private, no-store');
 return response;
}
export const config={matcher:['/','/my','/c/:path*','/api/courses','/auth/callback']};
