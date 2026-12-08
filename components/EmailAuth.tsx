'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserSupabase } from '@/lib/supabase';
import { authenticateWithEmail, EmailConfirmationRequiredError, resendSignupEmail } from '@/lib/email-auth';

export function EmailAuth() {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const pendingHeading = useRef<HTMLHeadingElement>(null);
  const coolingDown = cooldown > 0;
  useEffect(() => {
    if (!coolingDown) return;
    const timer = setInterval(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [coolingDown]);
  useEffect(() => {
    if (!pendingEmail) return;
    pendingHeading.current?.focus();
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) { router.replace('/'); router.refresh(); }
    });
    // Recheck when returning from a confirmation link opened in another tab.
    const onFocus = () => { void supabase.auth.getUser().then(({data}) => { if (data.user) { router.replace('/'); router.refresh(); } }).catch(() => {}); };
    window.addEventListener('focus', onFocus);
    return () => { subscription.unsubscribe(); window.removeEventListener('focus', onFocus); };
  }, [pendingEmail, router]);
  function chooseMode(next: 'signin' | 'signup') { setMode(next); setPendingEmail(null); setMessage(''); setFailed(false); }
  async function resend() {
    if (!pendingEmail || busy || cooldown > 0) return;
    const supabase = createBrowserSupabase();
    if (!supabase) { setMessage('메일 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'); setFailed(true); return; }
    setBusy(true); setMessage(''); setFailed(false);
    try { await resendSignupEmail(supabase.auth, pendingEmail, `${window.location.origin}/auth/callback`); setMessage('확인 메일을 다시 요청했습니다. 가장 최근 메일의 링크를 사용해 주세요.'); }
    catch(error) { setFailed(true); setMessage(error instanceof Error ? error.message : '메일 재전송에 실패했습니다.'); }
    finally { setCooldown(60); setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const address = String(fields.get('email') ?? '').trim();
    setEmail(address);
    const supabase = createBrowserSupabase();
    if (!supabase) { setMessage('로그인 서비스 준비 중이에요. 먼저 둘러보기를 이용해 주세요.'); setFailed(true); return; }
    setBusy(true); setMessage(''); setFailed(false);
    try {
      const result = await authenticateWithEmail(supabase.auth, { mode, email: address, password: String(fields.get('password') ?? ''), confirmation: String(fields.get('confirmation') ?? ''), redirectTo: `${window.location.origin}/auth/callback` });
      form.reset();
      if (result.signedIn) { router.replace('/'); router.refresh(); }
      else { setPendingEmail(address); setCooldown(60); }
    } catch (error) {
      if (error instanceof EmailConfirmationRequiredError) { setPendingEmail(address); }
      else { setFailed(true); setMessage(error instanceof Error ? error.message : '연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.'); }
    } finally { setBusy(false); }
  }
  if (pendingEmail) return <section className="email-auth email-pending" aria-labelledby="login-title">
    <h2 id="login-title" ref={pendingHeading} tabIndex={-1}>이메일 확인</h2>
    <p className="pending-address">{pendingEmail}</p>
    <p className="pending-description">가입 확인 메일의 링크를 눌러 주세요.<br/>이메일 확인 전에는 로그인할 수 없습니다.</p>
    <ol className="pending-steps"><li>받은 편지함과 스팸함 확인</li><li>가장 최근 가입 메일에서 확인 링크 선택</li><li>이 화면으로 돌아와 로그인</li></ol>
    <button className="email-submit" disabled={busy} onClick={()=>chooseMode('signin')}>이메일 확인 후 로그인</button>
    <button className="resend-email" disabled={busy || cooldown>0} onClick={()=>void resend()}>{busy?'메일 요청 중…':cooldown>0?`메일 재전송 (${cooldown}초 후)`:'확인 메일 재전송'}</button>
    {message&&<p className={failed?'email-auth-feedback error':'email-auth-feedback'} role={failed?'alert':'status'}>{message}</p>}
    <p className="pending-note">이미 가입한 이메일이면 새 가입 메일이 오지 않을 수 있습니다. 기존 계정으로 로그인해 주세요.</p>
    <button className="change-email" disabled={busy} onClick={()=>{setEmail('');chooseMode('signup');}}>다른 이메일로 가입</button>
  </section>;
  return <div className={`email-auth ${mode==='signup'?'email-signup':''}`}><div className="email-auth-body">
    <h2 id="login-title">{mode==='signin'?'로그인':'회원가입'}</h2>
    <form key={mode} onSubmit={event=>void submit(event)} aria-label={mode==='signin'?'이메일 로그인':'이메일 회원가입'}>
      <label htmlFor="auth-email">이메일<input id="auth-email" name="email" type="email" autoComplete="email" inputMode="email" defaultValue={email} placeholder="you@example.com" required disabled={busy}/></label>
      <label htmlFor="auth-password">비밀번호<input id="auth-password" name="password" type="password" autoComplete={mode==='signin'?'current-password':'new-password'} placeholder={mode==='signup'?'8자 이상 입력해 주세요':'비밀번호를 입력해 주세요'} minLength={mode==='signup'?8:undefined} required disabled={busy}/></label>
      {mode==='signup'&&<><label htmlFor="auth-confirmation">비밀번호 확인<input id="auth-confirmation" name="confirmation" type="password" autoComplete="new-password" placeholder="비밀번호를 한 번 더 입력해 주세요" minLength={8} required disabled={busy}/></label><p className="email-auth-hint">가입 확인 메일의 링크를 누르면 가입이 완료됩니다.</p></>}
      <button type="submit" className="email-submit" disabled={busy}>{busy?'처리 중…':mode==='signin'?'로그인':'회원가입'}</button>
    </form>
    {message&&<p className={failed?'email-auth-feedback error':'email-auth-feedback'} role={failed?'alert':'status'}>{message}</p>}
    <p className="email-switch">{mode==='signin'?'아직 계정이 없으신가요?':'이미 계정이 있으신가요?'} <button type="button" disabled={busy} onClick={()=>chooseMode(mode==='signin'?'signup':'signin')}>{mode==='signin'?'회원가입':'로그인으로 돌아가기'}</button></p>
  </div></div>;
}
