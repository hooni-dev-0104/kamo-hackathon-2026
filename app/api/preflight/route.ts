import { NextResponse } from 'next/server';
import { CourseInputSchema, CourseInputTooLargeError, readCourseBody } from '@/lib/course';
import { runPreflight } from '@/lib/preflight';

export const maxDuration = 60;
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(45000)]);
  const headers = { 'Cache-Control': 'no-store' };
  let input;
  try { input = CourseInputSchema.parse(JSON.parse(await readCourseBody(request, signal))); }
  catch (error) {
    if (error instanceof CourseInputTooLargeError) return NextResponse.json({ error: '입력 내용이 너무 깁니다.' }, { status: 413, headers });
    if (signal.aborted) return NextResponse.json({ error: '확인 시간이 초과되었습니다. 다시 시도해 주세요.' }, { status: 408, headers });
    return NextResponse.json({ error: '여행지 1~4곳, 출발지, 출발 시간(HH:MM), 여행 기간(1~7일)을 확인해 주세요.' }, { status: 400, headers });
  }
  try { return NextResponse.json(await runPreflight(input, signal), { headers }); }
  catch { return NextResponse.json({ error: '사전 점검을 완료하지 못했어요. 잠시 후 다시 확인해 주세요.' }, { status: signal.aborted ? 408 : 503, headers }); }
}
