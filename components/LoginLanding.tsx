'use client';
import Link from 'next/link';
import { useState } from 'react';
import { createBrowserSupabase } from '@/lib/supabase';
import { Scenery } from './Scenery';
import { EmailAuth } from './EmailAuth';

export function LoginLanding({ authError = false }: { authError?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(authError ? '인증 링크를 확인하지 못했습니다. 가입한 브라우저에서 링크를 다시 열거나 이메일·비밀번호로 로그인해 주세요.' : '');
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
      <div className="login-visual-copy"><h1>사진으로<br/>여행 코스 만들기</h1></div>
      <div className="login-postcard"><Scenery/></div>
    </section>
    <section className="login-panel" aria-labelledby="login-title">
      <EmailAuth/>
      <div className="login-divider"><span>또는</span></div>
      <button className="google-start" disabled={busy} onClick={()=>void login()}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.2 3-7.4Z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1a6 6 0 0 1-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.4 14a6 6 0 0 1 0-4V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14Z"/><path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.9 5.4L6.4 10A6 6 0 0 1 12 5.9Z"/></svg>{busy?'Google로 연결하는 중…':'Google로 로그인'}</button>
      {message && <p className="login-error" role="alert">{message}</p>}
      <Link className="guest-start" href="/?guest=1">로그인 없이 둘러보기 <span aria-hidden="true">→</span></Link>
      <p className="login-privacy">사진은 공유 페이지에 표시되지 않습니다.</p>
    </section>
  </main>;
}
