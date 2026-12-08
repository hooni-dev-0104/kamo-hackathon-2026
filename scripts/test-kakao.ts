import {loadEnvConfig} from '@next/env';
loadEnvConfig(process.cwd());
async function main(){
 const places=[{name:'해운대해수욕장',region:'대한민국 부산',country_code:'KR',lat:35.1587,lng:129.1604,confidence:1,reason:'수동 테스트'},{name:'동백섬',region:'대한민국 부산',country_code:'KR',lat:35.153,lng:129.152,confidence:1,reason:'수동 테스트'}];
 const response=await fetch('http://localhost:3000/api/course',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({places,origin:'부산역',departureTime:'09:00',dayCount:1}),signal:AbortSignal.timeout(60000)});
 const result=await response.json();
 console.info(JSON.stringify({status:response.status,isDemo:result.isDemo??false,source:result.course?.planning_source,title:result.course?.title,requestedDays:result.course?.requested_day_count,days:result.course?.day_count,extensionReason:result.course?.extension_reason,stops:result.course?.stops?.length,roadPoints:result.course?.route?.length,verifiedDrivingLegs:result.course?.stops?.filter((stop:{transport_to_next?:string})=>stop.transport_to_next?.includes('카카오 길찾기')).length,totalLegs:Math.max(0,(result.course?.stops?.length??0)-1),message:result.message??result.error}));
 if(!response.ok||result.isDemo||result.course?.planning_source!=='kakao')process.exitCode=1;
}
main().catch(e=>{console.error(e instanceof Error?e.message:'연결 실패');process.exitCode=1;});
