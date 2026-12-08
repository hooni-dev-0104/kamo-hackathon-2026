import {loadEnvConfig} from '@next/env';
import {generateJSON} from '../lib/llm';
import {CourseInputSchema,CourseGenerationSchema,coursePrompt,validateCourse} from '../lib/course';
loadEnvConfig(process.cwd());
async function main(){
 const input=CourseInputSchema.parse({places:[{name:'에펠탑',region:'프랑스 파리',lat:48.8584,lng:2.2945,confidence:1,reason:'수동 테스트'},{name:'타워 브리지',region:'영국 런던',lat:51.5055,lng:-0.0754,confidence:1,reason:'수동 테스트'}],origin:'파리',departureTime:'07:00',dayCount:2});
 const generated=await generateJSON({prompt:coursePrompt(input),schema:CourseGenerationSchema,signal:AbortSignal.timeout(52000),validate:result=>{validateCourse(result,input);return result;}});
 const course=validateCourse(generated,input);
 console.info(JSON.stringify({isDemo:false,title:course.title,origin:course.origin,departureTime:course.departure_time,requestedDays:course.requested_day_count,days:course.day_count,extensionReason:course.extension_reason,stops:course.stops.length,visited:course.stops.filter(stop=>stop.source_place_index!==undefined).map(stop=>stop.name)}));
}
main().catch(e=>{console.error(String(e instanceof Error?e.message:e).replaceAll(process.env.GEMINI_API_KEY||'__unset__','[redacted]'));process.exitCode=1;});
