import 'server-only';
import { z } from 'zod';
import type { CourseInput } from './course';
import { getTripScope } from './place-scope';
import { mapPhotoPlaces } from './photo-places';
import { OriginResolutionError, resolveOrigin, verifyDomesticPlace, type DomesticPlaceVerification } from './kakao';
import { getVisitMinutes } from './travel-pace';
import { PreflightResponseSchema, type PreflightLeg, type PreflightOriginCheck, type PreflightResponse } from './preflight-types';

const SummarySchema = z.object({ routes: z.array(z.object({
  result_code: z.literal(0), summary: z.object({ duration: z.number().min(0).max(1209600), distance: z.number().min(0).max(20000000) }),
})).min(1).max(3) });
type NamedPoint = { name: string; lat: number; lng: number };

async function checkDrivingLeg(from: NamedPoint, to: NamedPoint, signal?: AbortSignal): Promise<PreflightLeg> {
  const failed: PreflightLeg = { from: from.name, to: to.name, status: 'unavailable', minutes: null, distanceMeters: null };
  if (!process.env.KAKAO_REST_KEY || signal?.aborted) return failed;
  try {
    const params = new URLSearchParams({ origin: `${from.lng},${from.lat}`, destination: `${to.lng},${to.lat}`, summary: 'true' });
    const response = await fetch(`https://apis-navi.kakaomobility.com/v1/directions?${params}`, {
      headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_KEY}` }, cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
    });
    if (!response.ok) return failed;
    const { summary } = SummarySchema.parse(await response.json()).routes[0];
    return { from: from.name, to: to.name, status: 'available', minutes: Math.ceil(summary.duration / 60), distanceMeters: summary.distance };
  } catch { return failed; }
}

// A lower bound for this limited car scenario, not a complete itinerary prediction.
export function minimumScenarioDays(carMinutes: number, visitMinutes: number, departureTime: string): number {
  const departureMinutes = Number(departureTime.slice(0, 2)) * 60 + Number(departureTime.slice(3));
  const firstDayBudget = Math.min(720, Math.max(0, 21 * 60 - departureMinutes));
  const remaining = carMinutes + visitMinutes - firstDayBudget;
  return remaining <= 0 ? 1 : 1 + Math.ceil(remaining / 720);
}

export async function runPreflight(input: CourseInput, signal?: AbortSignal): Promise<PreflightResponse> {
  const scenario: PreflightResponse['scenario'] = {
    mode: 'car', source: 'kakao_directions', trafficBasis: 'query_time', checkedAt: new Date().toISOString(), activityWindowStart: '09:00', activityWindowEnd: '21:00',
  };
  const waypoints = input.waypoints ?? [];
  const allPlaces = [...input.places, ...waypoints];
  const visitMinutes = allPlaces.length * getVisitMinutes('sight', true, input.pace ?? 'balanced');
  const base: PreflightResponse = {
    status: 'needs_confirmation', places: input.places.map((original, index) => ({ index, original, status: 'unverified', candidates: [], message: '장소를 확인하지 않았어요.' })),
    ...(waypoints.length ? { waypoints: waypoints.map((original, index) => ({ index, original, status: 'unverified' as const, candidates: [], message: '경유지를 확인하지 않았어요.' })) } : {}),
    totals: { carMinutes: null, visitMinutes }, legs: [], scenario,
    notes: [waypoints.length ? '출발지 → 사진 우선순위 → 텍스트 경유지 입력 순서로 확인하는 비교용 자동차 시나리오예요. 최적 동선이 아니며 최종 일정은 경유지를 사진 장소 사이에 넣을 수 있어요. 귀가·휴식·식사·추가 추천·주차는 제외해요.' : '선택한 순서대로 출발지 → 사진 장소만 확인하는 자동차 시나리오예요. 귀가·휴식·식사·추가 방문지·주차는 포함하지 않아요.', '자동차 시간은 조회 시점의 예상값이며 입력한 미래 출발 시각의 교통 예측이 아니에요.'],
  };
  const scope = getTripScope(allPlaces);
  if (scope === 'international') return PreflightResponseSchema.parse({ ...base, status: 'unsupported', notes: ['해외 장소는 이 국내 사전 점검의 지원 범위가 아니에요. AI 예상 일정은 만들 수 있지만 실제 위치·이동수단은 별도 확인이 필요해요.'] });
  if (scope === 'mixed' || scope === 'unknown') return PreflightResponseSchema.parse({ ...base, notes: [scope === 'mixed' ? '국내와 해외 사진·경유지를 나누어 확인해 주세요.' : '장소의 국가와 지역을 먼저 확인해 주세요.'] });

  const verifications: DomesticPlaceVerification[] = new Array(allPlaces.length);
  let origin: PreflightOriginCheck = { original: input.origin, status: 'unverified', message: '' };
  let originLookupFailed = false;
  let cursor = 0;
  await Promise.all([
    (async () => {
      try {
        const resolved = await resolveOrigin(input.origin, signal);
        const selectionMessage = resolved.selectionSource === 'llm' ? 'AI가 실제 카카오 검색 후보 중 가장 잘 맞는 출발지를 자동 선택했어요.' : resolved.selectionSource === 'address' ? '카카오 주소 검색으로 출발지 위치를 확인했어요.' : resolved.autoSelected ? '카카오 검색 순위에 따라 출발지를 자동 선택했어요.' : '출발지를 카카오 검색에서 확인했어요.';
        origin = { original: input.origin, status: 'verified', resolved, message: `${selectionMessage} ${resolved.address}` };
      }
      catch (error) {
        originLookupFailed = !(error instanceof OriginResolutionError);
        origin = { original: input.origin, status: 'unverified', message: originLookupFailed ? '출발지 검색에 연결하지 못했어요. 잠시 후 다시 확인해 주세요.' : '출발지 검색 결과가 없어요. 지역과 정확한 장소명을 함께 입력해 주세요.' };
      }
    })(),
    ...Array.from({ length: Math.min(2, allPlaces.length) }, async () => {
      while (cursor < allPlaces.length) { const index = cursor++; verifications[index] = await verifyDomesticPlace(allPlaces[index], index, signal); }
    }),
  ]);
  // Photo aliases may share one visit; explicit text waypoints must remain distinct.
  const seenNames = new Map<string, 'photo' | 'waypoint'>();
  const seenReferences = new Map<string, 'photo' | 'waypoint'>();
  for (const [index, verification] of verifications.entries()) {
    const resolved = verification.check.resolved;
    if (verification.check.status !== 'verified' || !resolved) continue;
    const kind = index < input.places.length ? 'photo' : 'waypoint';
    const nameKey = `${resolved.name.replace(/\s+/g, '').toLowerCase()}|${resolved.region.replace(/\s+/g, '').toLowerCase()}`;
    const duplicate = seenNames.get(nameKey) ?? (verification.reference ? seenReferences.get(verification.reference.id) : undefined);
    if (kind === 'waypoint' && duplicate) {
      verification.check = { ...verification.check, status: 'mismatch', resolved: undefined, candidates: [], message: `${duplicate === 'photo' ? '사진 장소' : '다른 경유지'}와 중복됩니다. 경유지에서 제거해 주세요.` };
      continue;
    }
    seenNames.set(nameKey, kind);
    if (verification.reference) seenReferences.set(verification.reference.id, kind);
  }
  base.places = verifications.slice(0, input.places.length).map(result => result.check);
  if (waypoints.length) base.waypoints = verifications.slice(input.places.length).map((result, index) => ({ ...result.check, index }));
  base.origin = origin;
  if (originLookupFailed || verifications.some(result => result.lookupFailed)) return PreflightResponseSchema.parse({ ...base, status: 'unavailable', notes: [...base.notes, '장소 또는 출발지 조회가 실패했어요. 확인되지 않은 위치로 이동시간을 계산하지 않았어요.'] });
  if (origin.status !== 'verified' || verifications.some(result => result.check.status !== 'verified')) return PreflightResponseSchema.parse(base);

  const canonicalPlaces = mapPhotoPlaces(verifications.map(result => result.check.resolved!)).places;
  const canonicalVisitMinutes = canonicalPlaces.length * getVisitMinutes('sight', true, input.pace ?? 'balanced');
  const points: NamedPoint[] = [origin.resolved!, ...canonicalPlaces as NamedPoint[]];
  const legs: PreflightLeg[] = new Array(points.length - 1);
  cursor = 0;
  await Promise.all(Array.from({ length: Math.min(2, legs.length) }, async () => {
    while (cursor < legs.length) { const index = cursor++; legs[index] = await checkDrivingLeg(points[index], points[index + 1], signal); }
  }));
  const allCarLegsAvailable = legs.every(leg => leg.status === 'available' && leg.minutes !== null);
  const carMinutes = allCarLegsAvailable ? legs.reduce((sum, leg) => sum + leg.minutes!, 0) : null;
  const result: PreflightResponse = { ...base, status: 'ready', legs, totals: { carMinutes, visitMinutes: canonicalVisitMinutes } };
  if (carMinutes === null) {
    result.notes.push('자동차 경로를 확인하지 못한 구간이 있어 합계와 최소 기간을 표시하지 않아요. 다른 이동수단 일정은 AI 예상으로 만들 수 있어요.');
  } else {
    result.suggestedMinimumDays = minimumScenarioDays(carMinutes, canonicalVisitMinutes, input.departureTime);
    result.notes.push('최소 기간은 출발일 21시까지 최대 12시간, 이후 09~21시 하루 12시간에 자동차 이동과 선택 장소·경유지 체류만 배정한 단순 하한이에요. 실제 방문 가능·영업시간·막차·숙박을 보장하지 않아요.');
    if (result.suggestedMinimumDays > input.dayCount) result.notes.push(`이 자동차 시나리오만으로도 최소 ${result.suggestedMinimumDays}일이 필요해 요청한 ${input.dayCount}일을 넘어요. 기간이나 이동수단을 다시 검토해 주세요.`);
  }
  return PreflightResponseSchema.parse(result);
}
