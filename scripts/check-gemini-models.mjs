import nextEnv from '@next/env';
const {loadEnvConfig}=nextEnv;
loadEnvConfig(process.cwd());
try {
 const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models',{headers:{'x-goog-api-key':process.env.GEMINI_API_KEY??''},signal:AbortSignal.timeout(10000)});
 const body=await response.json();
 console.info(JSON.stringify({status:response.status,errorCode:body.error?.status,models:body.models?.filter(m=>/hydrogen|3\.8-flash|2\.5-flash/.test(m.name)).map(m=>({name:m.name,methods:m.supportedGenerationMethods}))}));
}catch{console.error('모델 목록 연결 실패');process.exitCode=1;}
