'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createBrowserSupabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
export function AuthHeader(){
 const [signedIn,setSignedIn]=useState(false);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const router=useRouter();
 useEffect(()=>{const supabase=createBrowserSupabase();if(!supabase)return;let active=true;supabase.auth.getUser().then(({data})=>{if(active)setSignedIn(Boolean(data.user));}).catch(()=>{});const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>setSignedIn(Boolean(session?.user)));return()=>{active=false;subscription.unsubscribe();};},[]);
 async function auth(){const supabase=createBrowserSupabase();if(!supabase){setMessage('로그인 서비스 준비 중이에요. 로그인 없이 여행을 만들 수 있어요.');return;}setBusy(true);setMessage('');try{
  if(signedIn){const {error}=await supabase.auth.signOut();if(error)throw error;setSignedIn(false);router.refresh();}
  else{const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:`${window.location.origin}/auth/callback`}});if(error)throw error;}
 }catch{setMessage('로그인 연결에 실패했어요. 잠시 후 다시 시도해 주세요.');}finally{setBusy(false);}}
 return <><header className="app-header"><Link className="app-brand" href="/" aria-label="한 장의 여행 홈"><span>✳</span> 한 장의 여행</Link><nav aria-label="주 메뉴"><Link href="/my">내 여행</Link><button disabled={busy} onClick={()=>void auth()}>{busy?'연결 중…':signedIn?'로그아웃':'Google 로그인'}</button></nav></header>{message&&<p className="notice header-notice" role="status">{message}</p>}</>;
}
