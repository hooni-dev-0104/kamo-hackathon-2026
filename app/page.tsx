import { TravelPlanner } from '@/components/TravelPlanner';
export default async function Home({searchParams}:{searchParams:Promise<{demo?:string;region?:string;auth?:string}>}) {
  const params=await searchParams;
  return <TravelPlanner initialDemo={params.demo==='1'} initialRegion={params.region||'jeju'} initialAuthError={params.auth==='failed'}/>;
}
