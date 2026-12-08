import { NextResponse } from 'next/server';
import { getSample } from '@/lib/samples';
import { enrichDirections } from '@/lib/directions';
import { z } from 'zod';
import { CourseSchema, PlaceGuessSchema } from '@/lib/types';
import { generateJSON } from '@/lib/llm';
import { resolveCoursePlace, searchNearbyPlaces } from '@/lib/kakao';
import { CourseInputTooLargeError, coursePrompt, readCourseBody, validateCourse } from '@/lib/course';

export const maxDuration = 60;
const InputSchema = z.object({ place: PlaceGuessSchema, origin: z.string().trim().min(1).max(100), departureTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) });

export async function POST(request: Request) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(52000)]);
  let input: z.infer<typeof InputSchema>;
  try {
    const raw = await readCourseBody(request, signal);
    input = InputSchema.parse(JSON.parse(raw));
  } catch (error) {
    if (error instanceof CourseInputTooLargeError) return NextResponse.json({ error: '입력 내용이 너무 깁니다.' }, { status: 413 });
    if (signal.aborted) return NextResponse.json({ error: '요청 시간이 초과되었습니다. 다시 시도해 주세요.' }, { status: 408 });
    return NextResponse.json({ error: '여행지, 출발지와 출발 시간(HH:MM)을 다시 확인해 주세요.' }, { status: 400 });
  }
  try {
    if(new URL(request.url).searchParams.get('demo')==='1')return NextResponse.json({course:getSample(input.place.region),isDemo:true,message:'미리 준비한 샘플 코스예요.'});
    const place = await resolveCoursePlace(input.place, signal);
    const candidates = await searchNearbyPlaces(place, signal);
    const course = await generateJSON({
      prompt: coursePrompt(place, candidates, input.origin, input.departureTime), schema: CourseSchema.omit({route:true}), signal,
      validate: result => validateCourse(result, place, candidates, input.origin, input.departureTime),
    });
    return NextResponse.json({ course: await enrichDirections(course, signal) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({course:getSample(input.place.region),isDemo:true,message:'여행 서비스 연결이 어려워 준비된 샘플 코스를 보여드려요. 선택한 여행지의 실제 생성 결과가 아니에요.'},{headers:{'Cache-Control':'no-store'}});
  }
}
