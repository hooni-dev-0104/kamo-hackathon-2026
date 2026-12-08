import { TravelPlanner } from '@/components/TravelPlanner';
import { LoginLanding } from '@/components/LoginLanding';
import { createServerSupabase } from '@/lib/supabase-server';
export default async function Home({searchParams}:{searchParams:Promise<{demo?:string;region?:string;auth?:string;guest?:string}>}) {
  const params=await searchParams;
  if(params.demo!=='1' && params.guest!=='1') {
    const supabase=await createServerSupabase();
    let signedIn=false;
    if(supabase) {
      try {const {data:{user}}=await supabase.auth.getUser();signedIn=Boolean(user);}catch{/* Keep the login and guest entry available during an auth outage. */}
    }
    if(!signedIn)return <LoginLanding authError={params.auth==='failed'}/>;
  }
  return <TravelPlanner initialDemo={params.demo==='1'} initialRegion={params.region||'jeju'} initialAuthError={params.auth==='failed'}/>;
}
