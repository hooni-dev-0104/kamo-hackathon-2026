import { NextResponse } from 'next/server';
import { getSample } from '@/lib/samples';
import { generateJSON } from '@/lib/llm';
import { getTripScope } from '@/lib/place-scope';
import { collectDomesticPlaces, OriginResolutionError, PlaceVerificationError } from '@/lib/kakao';
import { enrichDirections } from '@/lib/directions';
import { CourseInputSchema, CourseInputTooLargeError, FixedDurationError, CourseGenerationSchema, coursePrompt, applyDurationLimit, fitCourseToTravelTimes, readCourseBody, validateCourse, type CourseInput } from '@/lib/course';

export const maxDuration = 60;

export async function POST(request: Request) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(52000)]);
  let input: CourseInput;
  try {
    input = CourseInputSchema.parse(JSON.parse(await readCourseBody(request, signal)));
  } catch (error) {
    if (error instanceof CourseInputTooLargeError) return NextResponse.json({ error: '입력 내용이 너무 깁니다.' }, { status: 413 });
    if (signal.aborted) return NextResponse.json({ error: '요청 시간이 초과되었습니다. 다시 시도해 주세요.' }, { status: 408 });
    return NextResponse.json({ error: '여행지 1~4곳, 출발지, 출발 시간(HH:MM), 여행 기간(1~7일)을 확인해 주세요.' }, { status: 400 });
  }
  const scope = getTripScope(input.places);
  if (scope === 'mixed') return NextResponse.json({ error: '국내와 해외 사진을 나눠서 일정을 만들어 주세요.' }, { status: 400 });
  if (scope === 'unknown') return NextResponse.json({ error: '장소의 국가를 확인할 수 없어요. 지역에 대한민국 또는 해외 국가명을 직접 입력한 뒤 다시 시도해 주세요.' }, { status: 400 });
  const sampleRegion = scope === 'international' ? 'world' : input.places[0].region;
  try {
    if (new URL(request.url).searchParams.get('demo') === '1') return NextResponse.json({ course: getSample(sampleRegion), isDemo: true, message: '미리 준비한 샘플 코스예요. 선택한 여행지·기간에 맞춘 결과가 아니에요.' });
    const domestic = scope === 'domestic' ? await collectDomesticPlaces(input.places, signal, input.origin) : undefined;
    const generationInput = domestic ? { ...input, places: domestic.places } : input;
    const context = { planningSource: domestic ? 'kakao' as const : 'llm' as const, candidates: domestic?.candidates, origin: domestic?.origin, allowSouvenirs: domestic?.allowSouvenirs, anchorReferences: domestic?.anchorReferences };
    const generated = await generateJSON({
      prompt: coursePrompt(generationInput, context), schema: CourseGenerationSchema, signal,
      validate: result => {
        try { validateCourse(result, generationInput, context); }
        catch (error) { if (!(error instanceof FixedDurationError)) throw error; }
        // Preserve the typed hard-limit error in the final validation outside the LLM wrapper.
        return result;
      },
    });
    const planned = validateCourse(generated, generationInput, context);
    const course = applyDurationLimit(fitCourseToTravelTimes(domestic ? await enrichDirections(planned, signal) : planned));
    return NextResponse.json({ course }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof FixedDurationError) return NextResponse.json({ error: error.message, code: error.code }, { status: 422 });
    if (error instanceof PlaceVerificationError) return NextResponse.json({ error: error.message, issues: error.issues }, { status: 422 });
    if (error instanceof OriginResolutionError) return NextResponse.json({ error: error.message }, { status: 422 });
    return NextResponse.json({ course: getSample(sampleRegion), isDemo: true, message: '선택한 모든 여행지와 기간에 맞는 일정을 완성하지 못했어요. 준비된 샘플이며 요청한 장소·기간의 실제 생성 결과가 아니에요.' }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
