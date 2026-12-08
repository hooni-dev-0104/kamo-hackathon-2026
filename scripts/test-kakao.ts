import {loadEnvConfig} from '@next/env';
import {resolveCoursePlace,searchNearbyPlaces} from '../lib/kakao';
import {enrichDirections} from '../lib/directions';
import {getSample} from '../lib/samples';
loadEnvConfig(process.cwd());
async function main(){
 const place=await resolveCoursePlace({...getSample('busan').place,lat:undefined,lng:undefined});
 const candidates=await searchNearbyPlaces(place);
 const course=await enrichDirections(getSample('busan'));
 console.info(JSON.stringify({place:place.name,categories:[...new Set(candidates.map(c=>c.type))],candidates:candidates.length,roadPoints:course.route?.length,verifiedLegs:course.stops.filter(s=>s.transport_to_next?.includes('카카오 길찾기')).length,totalLegs:course.stops.length-1}));
 const response=await fetch('http://localhost:3000/api/course',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({place,origin:'서울',departureTime:'07:00'}),signal:AbortSignal.timeout(60000)});
 const result=await response.json();
 console.info(JSON.stringify({status:response.status,isDemo:result.isDemo??false,title:result.course?.title,stops:result.course?.stops?.length,roadPoints:result.course?.route?.length,message:result.message??result.error}));
 if(!response.ok||result.isDemo)process.exitCode=1;
}
main().catch(e=>{console.error(e instanceof Error?e.message:'연결 실패');process.exitCode=1;});
