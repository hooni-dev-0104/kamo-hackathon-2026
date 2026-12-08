'use client';
import Link from 'next/link';
import { useState } from 'react';
import { createBrowserSupabase } from '@/lib/supabase';
import { Scenery } from './Scenery';
import { Icon } from './Icon';

export function LoginLanding({ authError = false }: { authError?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(authError ? '로그인을 완료하지 못했어요. 다시 시도해 주세요.' : '');
  async function login() {
    const supabase = createBrowserSupabase();
    if (!supabase) { setMessage('로그인 서비스 준비 중이에요. 로그인 없이 먼저 둘러보세요.'); return; }
    setBusy(true); setMessage('');
    try {
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/auth/callback` } });
      if (error) throw error;
    } catch { setMessage('로그인에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'); setBusy(false); }
  }
  return <main className="login-page">
    <section className="login-visual" aria-label="사진에서 시작하는 여행">
      <div className="login-visual-copy"><span className="eyebrow">A PHOTO. A PLACE. YOUR DAY.</span><h1>사진 한 장,<br/>여행의 시작.</h1><p>마음에 담아둔 풍경을<br/>나만의 하루 코스로 만나보세요.</p></div>
      <div className="login-postcard"><Scenery/><div><span>다음 여행은, 이곳에서.</span><Icon name="sparkle" size={20}/></div></div>
      <span className="login-stamp">COLLECT MOMENTS<br/>NOT JUST PLANS</span>
    </section>
    <section className="login-panel" aria-labelledby="login-title">
      <span className="login-welcome">당신의 다음 여행을 기다려요</span><h2 id="login-title">가볍게 로그인하고,<br/>떠날 준비를 해볼까요?</h2><p className="login-description">사진으로 찾은 장소와 하루의 코스를<br/>저장하고, 언제든 다시 꺼내보세요.</p>
      <button className="google-start" disabled={busy} onClick={()=>void login()}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.2 3-7.4Z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1a6 6 0 0 1-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.4 14a6 6 0 0 1 0-4V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14Z"/><path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.9 5.4L6.4 10A6 6 0 0 1 12 5.9Z"/></svg>{busy?'Google로 연결하는 중…':'Google로 시작하기'}</button>
      {message && <p className="login-error" role="alert">{message}</p>}
      <Link className="guest-start" href="/?guest=1">로그인 없이 둘러보기 <span aria-hidden="true">→</span></Link>
      <div className="login-benefits"><span><Icon name="pin" size={17}/> 사진 속 장소 찾기</span><span><Icon name="clock" size={17}/> 하루 코스 저장하기</span></div>
      <p className="login-privacy">여행 코스만 공유돼요.<br/>업로드한 사진은 비공개로 보관합니다.</p>
    </section>
  </main>;
}
