import { loadEnvConfig } from '@next/env';
import { z } from 'zod';
import { generateJSON } from '../lib/llm';
loadEnvConfig(process.cwd());
async function main() {
 if(!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY를 .env.local에 입력해 주세요.');
 // An artificial single pixel tests image transport without uploading personal photos.
 const output=await generateJSON({prompt:'첨부된 이미지는 테스트용 단색 픽셀입니다. {"ok":true}를 반환하세요.',schema:z.object({ok:z.boolean()}),image:{mimeType:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9uoAAAAASUVORK5CYII='}});
 console.info(JSON.stringify({model:process.env.GEMINI_MODEL,visionAndJson:output.ok}));
}
main().catch((error)=>{console.error('진단:', error instanceof Error ? error.message.replaceAll(process.env.GEMINI_API_KEY || '__unset__', '[redacted]') : '알 수 없는 오류');console.error('Gemini 연결 검증 실패: 키, 모델 사용 권한 또는 무료 할당량을 확인해 주세요. 키 값은 출력하지 않습니다.');process.exitCode=1;});
