import { NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
export const maxDuration = 60;
export async function GET(request: Request){
 const url=new URL(request.url);const code=url.searchParams.get('code');
 try{const supabase=await createServerSupabase();if(code&&supabase){const {error}=await supabase.auth.exchangeCodeForSession(code);if(!error)return NextResponse.redirect(new URL('/my',url.origin));}}catch{}
 return NextResponse.redirect(new URL('/?auth=failed',url.origin));
}
