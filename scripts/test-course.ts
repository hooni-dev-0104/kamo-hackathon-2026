import {loadEnvConfig} from '@next/env';
import {resolveCoursePlace,searchNearbyPlaces} from '../lib/kakao';
import {generateJSON} from '../lib/llm';
import {coursePrompt,validateCourse} from '../lib/course';
import {CourseSchema} from '../lib/types';
import {getSample} from '../lib/samples';
loadEnvConfig(process.cwd());
async function main(){
 const place=await resolveCoursePlace(getSample('busan').place);
 const candidates=await searchNearbyPlaces(place);
 const course=await generateJSON({prompt:coursePrompt(place,candidates,'서울'),schema:CourseSchema.omit({route:true}),validate:result=>{try{return validateCourse(result,place,candidates,'서울');}catch(e){console.info(JSON.stringify({semanticError:e instanceof Error?e.message:'invalid',stopTypes:result.stops.map(s=>s.type)}));throw e;}}});
 console.info(JSON.stringify({title:course.title,stops:course.stops.length}));
}
main().catch(e=>{console.error(String(e instanceof Error?e.message:e).replaceAll(process.env.GEMINI_API_KEY||'__unset__','[redacted]'));process.exitCode=1;});
