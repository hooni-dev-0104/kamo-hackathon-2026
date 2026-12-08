'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserSupabase } from '@/lib/supabase';
import { authenticateWithEmail } from '@/lib/email-auth';

export function EmailAuth() {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  function chooseMode(next: 'signin' | 'signup') { setMode(next); setMessage(''); setFailed(false); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const supabase = createBrowserSupabase();
    if (!supabase) { setMessage('로그인 서비스 준비 중이에요. 먼저 둘러보기를 이용해 주세요.'); setFailed(true); return; }
    setBusy(true); setMessage(''); setFailed(false);
    try {
      const result = await authenticateWithEmail(supabase.auth, { mode, email: String(fields.get('email') ?? ''), password: String(fields.get('password') ?? ''), confirmation: String(fields.get('confirmation') ?? ''), redirectTo: `${window.location.origin}/auth/callback` });
      form.reset();
      if (result.signedIn) { router.replace('/'); router.refresh(); }
      else setMessage(result.message);
    } catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : '연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  }
  return <div className={`email-auth ${mode==='signup'?'email-signup':''}`}><div className="email-auth-body">
    <h2 id="login-title">{mode==='signin'?'로그인':'회원가입'}</h2>
    <form key={mode} onSubmit={event=>void submit(event)} aria-label={mode==='signin'?'이메일 로그인':'이메일 회원가입'}>
      <label htmlFor="auth-email">이메일<input id="auth-email" name="email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" required disabled={busy}/></label>
      <label htmlFor="auth-password">비밀번호<input id="auth-password" name="password" type="password" autoComplete={mode==='signin'?'current-password':'new-password'} placeholder={mode==='signup'?'8자 이상 입력해 주세요':'비밀번호를 입력해 주세요'} minLength={mode==='signup'?8:undefined} required disabled={busy}/></label>
      {mode==='signup'&&<><label htmlFor="auth-confirmation">비밀번호 확인<input id="auth-confirmation" name="confirmation" type="password" autoComplete="new-password" placeholder="비밀번호를 한 번 더 입력해 주세요" minLength={8} required disabled={busy}/></label><p className="email-auth-hint">가입 확인 메일의 링크를 누르면 가입이 완료돼요.</p></>}
      <button type="submit" className="email-submit" disabled={busy}>{busy?'처리 중…':mode==='signin'?'로그인':'회원가입'}</button>
    </form>
    {message&&<p className={failed?'email-auth-feedback error':'email-auth-feedback'} role={failed?'alert':'status'}>{message}</p>}
    <p className="email-switch">{mode==='signin'?'아직 계정이 없으신가요?':'이미 계정이 있으신가요?'} <button type="button" disabled={busy} onClick={()=>chooseMode(mode==='signin'?'signup':'signin')}>{mode==='signin'?'회원가입':'로그인으로 돌아가기'}</button></p>
  </div></div>;
}
