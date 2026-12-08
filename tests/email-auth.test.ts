import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {authenticateWithEmail} from '../lib/email-auth';
const base={email:'traveler@example.com',password:'a-test-password',redirectTo:'https://example.com/auth/callback'};
function client(response: unknown,status=200,inspect?:(url:string,body:Record<string,unknown>)=>void){return createClient('https://auth.example.com','public-test-key',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(url,init)=>{inspect?.(String(url),JSON.parse(String(init?.body)));return Response.json(response,{status,headers:{'X-Supabase-Api-Version':'2024-01-01'}});}}}).auth;}
test('password mismatch blocks signup before any request',async()=>{let called=false;await assert.rejects(authenticateWithEmail(client({},200,()=>{called=true}),{...base,mode:'signup',confirmation:'different'}),/일치/);assert.equal(called,false);});
test('signup sends confirmation redirect and does not treat unconfirmed user as signed in',async()=>{const auth=client({id:'test-id',email:base.email,identities:[]},200,(url,body)=>{assert.ok(url.includes('redirect_to='));assert.equal(body.email,base.email);});const result=await authenticateWithEmail(auth,{...base,mode:'signup',confirmation:base.password});assert.equal(result.signedIn,false);assert.match(result.message,/가입 확인 메일/);});
test('invalid login gives a friendly error without exposing upstream text',async()=>{await assert.rejects(authenticateWithEmail(client({code:'invalid_credentials',msg:'upstream details'},400),{...base,mode:'signin'}),/이메일 또는 비밀번호/);});
test('confirmed email account establishes a session',async()=>{const auth=client({access_token:'test-access',token_type:'bearer',expires_in:3600,refresh_token:'test-refresh',user:{id:'test-user',email:base.email}});const result=await authenticateWithEmail(auth,{...base,mode:'signin'});assert.equal(result.signedIn,true);});
test('unconfirmed email remains blocked',async()=>{await assert.rejects(authenticateWithEmail(client({code:'email_not_confirmed',msg:'Email not confirmed'},400),{...base,mode:'signin'}),/확인 메일/);});
test('resend targets signup confirmation and preserves the callback URL',async()=>{
 const {resendSignupEmail}=await import('../lib/email-auth');let sent=false;
 await resendSignupEmail(client({},200,(url,body)=>{sent=true;assert.ok(url.includes('/resend'));assert.ok(url.includes('redirect_to='));assert.equal(body.type,'signup');assert.equal(body.email,base.email);}),base.email,base.redirectTo);assert.equal(sent,true);
});
test('resend rate limits remain errors instead of a sent confirmation',async()=>{
 const {resendSignupEmail}=await import('../lib/email-auth');await assert.rejects(resendSignupEmail(client({code:'over_email_send_rate_limit',msg:'rate limited'},429),base.email,base.redirectTo),/메일 요청이 많아요/);
});
test('unconfirmed login exposes a distinct pending-confirmation transition',async()=>{
 const {EmailConfirmationRequiredError}=await import('../lib/email-auth');await assert.rejects(authenticateWithEmail(client({code:'email_not_confirmed'},400),{...base,mode:'signin'}),EmailConfirmationRequiredError);
});
