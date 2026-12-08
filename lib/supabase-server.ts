import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
export async function createServerSupabase() {
 if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
 const jar = await cookies();
 return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{
  global: { fetch: (input, init) => fetch(input, {...init, signal: AbortSignal.any([...(init?.signal ? [init.signal] : []), AbortSignal.timeout(8000)])}) },
  cookies:{getAll:()=>jar.getAll(),setAll(values){try {values.forEach(({name,value,options})=>jar.set(name,value,options));}catch{/* Server components rely on proxy refresh. */}}}
 });
}
