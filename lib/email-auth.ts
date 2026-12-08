import type { SupabaseClient } from '@supabase/supabase-js';

type EmailClient = Pick<SupabaseClient['auth'], 'signInWithPassword' | 'signUp'>;
type EmailInput = { mode: 'signin' | 'signup'; email: string; password: string; confirmation?: string; redirectTo: string };
const messages: Record<string, string> = {
      invalid_credentials: '이메일 또는 비밀번호가 올바르지 않아요.',
      email_not_confirmed: '가입 확인 메일의 링크를 먼저 눌러 주세요.',
      weak_password: '더 안전한 비밀번호를 입력해 주세요. 8자 이상으로 문자와 숫자를 섞어 주세요.',
      over_email_send_rate_limit: '메일 요청이 많아요. 잠시 후 다시 시도해 주세요.',
      over_request_rate_limit: '요청이 많아요. 잠시 후 다시 시도해 주세요.',
      email_address_not_authorized: '현재 이 이메일로 가입 메일을 보낼 수 없어요. Google 로그인을 이용해 주세요.',
    };
export class EmailConfirmationRequiredError extends Error { constructor() { super(messages.email_not_confirmed); } }
export async function authenticateWithEmail(client: EmailClient, input: EmailInput) {
  const email = input.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('올바른 이메일 주소를 입력해 주세요.');
  if (!input.password) throw new Error('비밀번호를 입력해 주세요.');
  if (input.mode === 'signup') {
    if (input.password.length < 8) throw new Error('비밀번호는 8자 이상으로 입력해 주세요.');
    if (input.password !== input.confirmation) throw new Error('비밀번호가 서로 일치하지 않아요.');
  }
  const { data, error } = input.mode === 'signin'
    ? await client.signInWithPassword({ email, password: input.password })
    : await client.signUp({ email, password: input.password, options: { emailRedirectTo: input.redirectTo } });
  if (error) {
    if(error.code==='email_not_confirmed') throw new EmailConfirmationRequiredError();
    throw new Error(messages[error.code ?? ''] ?? '이메일 인증을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  if (input.mode === 'signin' && !data.session) throw new Error('로그인 상태를 확인하지 못했어요. 다시 시도해 주세요.');
  return { signedIn: Boolean(data.session), message: data.session ? '' : '가입 확인 메일의 링크를 눌러 가입을 완료해 주세요. 메일이 없다면 기존 계정으로 로그인해 주세요.' };
}

export async function resendSignupEmail(client: Pick<SupabaseClient['auth'], 'resend'>, email: string, redirectTo: string) {
  const {error}=await client.resend({type:'signup',email,options:{emailRedirectTo:redirectTo}});
  if(error)throw new Error(messages[error.code ?? ''] ?? '확인 메일을 다시 보내지 못했습니다. 잠시 후 시도해 주세요.');
}
