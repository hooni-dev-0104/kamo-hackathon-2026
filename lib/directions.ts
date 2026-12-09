import 'server-only';
import { z } from 'zod';
import { CourseSchema, type Course, type CourseStop } from './types';
import { getVisitMinutes } from './travel-pace';

type Point = { lat: number; lng: number };
type Leg = { points: Point[]; minutes: number; evidence: NonNullable<CourseStop['transport_evidence']> };
const DirectionsSchema = z.object({
  routes: z.array(z.object({
    result_code: z.literal(0),
    summary: z.object({ distance: z.number().nonnegative(), duration: z.number().nonnegative() }),
    sections: z.array(z.object({ roads: z.array(z.object({
      vertexes: z.array(z.number()).min(4).refine(values => values.length % 2 === 0),
    })).min(1) })).min(1),
  })).min(1),
});

// Never substitute car travel time for walking, public transit or mixed-mode journeys.
export function isSingleDrivingMode(mode?: string): boolean {
  return Boolean(mode && /^(?:(?:자동차|택시|자가용|승용차|렌터카|렌트카|차량)(?:\s*(?:이동|이용))?|(?:by\s+)?(?:car|taxi|cab|rental car)|driving|drive)$/i.test(mode.trim()));
}

async function drivingLeg(from: CourseStop, to: CourseStop, signal?: AbortSignal): Promise<Leg | null> {
  if (!process.env.KAKAO_REST_KEY || signal?.aborted) return null;
  try {
    const params = new URLSearchParams({ origin: `${from.lng},${from.lat}`, destination: `${to.lng},${to.lat}`, summary: 'false' });
    const response = await fetch(`https://apis-navi.kakaomobility.com/v1/directions?${params}`, {
      headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_KEY}` }, cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const route = DirectionsSchema.parse(await response.json()).routes[0];
    const points: Point[] = [{ lat: from.lat, lng: from.lng }];
    for (const section of route.sections) for (const road of section.roads) {
      for (let index = 0; index < road.vertexes.length; index += 2) {
        const lng = road.vertexes[index];
        const lat = road.vertexes[index + 1];
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
        points.push({ lat, lng });
      }
    }
    points.push({ lat: to.lat, lng: to.lng });
    const minutes = Math.ceil(route.summary.duration / 60);
    return { points, minutes, evidence: { source: 'kakao_directions', mode: 'car', duration_minutes: minutes, distance_meters: route.summary.distance, checked_at: new Date().toISOString() } };
  } catch { return null; }
}

function limitPoints(points: Point[], limit: number): Point[] {
  if (points.length <= limit) return points;
  return Array.from({ length: limit }, (_, index) => points[Math.round(index * (points.length - 1) / (limit - 1))]);
}

const absoluteMinutes = (stop: CourseStop) => ((stop.day ?? 1) - 1) * 1440 + Number(stop.time.slice(0, 2)) * 60 + Number(stop.time.slice(3));
function visitFloor(stop: CourseStop, course: Course): number {
  return course.pace ? Math.max(stop.visit_duration_minutes ?? 0, getVisitMinutes(stop.type, (stop.source_place_index !== undefined || stop.source_waypoint_index !== undefined), course.pace))
    : stop.visit_duration_minutes ?? (stop.source_place_index !== undefined || stop.source_waypoint_index !== undefined ? 30 : 0);
}

// Remove only verified excess car time; retain the original visit/wait gap on every leg.
function reflowShorterCarLegs(original: Course, enriched: Course, legs: (Leg | null | undefined)[]): Course {
  let removedMinutes = 0;
  const stops = enriched.stops.map((stop, index) => {
    if (index) {
      const previous = original.stops[index - 1];
      const actual = legs[index - 1];
      const oldDuration = previous.transport_duration_minutes;
      if (actual && oldDuration !== undefined && actual.minutes < oldDuration) {
        const gap = absoluteMinutes(original.stops[index]) - absoluteMinutes(previous);
        const removable = Math.max(0, gap - Math.max(1, actual.minutes + visitFloor(previous, original)));
        removedMinutes += Math.min(oldDuration - actual.minutes, removable);
      }
    }
    const adjusted = absoluteMinutes(original.stops[index]) - removedMinutes;
    return { ...stop, day: Math.floor(adjusted / 1440) + 1, time: `${String(Math.floor(adjusted % 1440 / 60)).padStart(2, '0')}:${String(adjusted % 60).padStart(2, '0')}` };
  });
  if (!removedMinutes) return enriched;
  const requestedDays = original.duration_mode === 'fixed' ? 1 : original.requested_day_count ?? original.day_count ?? 1;
  // A requested final day must still contain a visit, not only a duration badge.
  const lastIndex = stops.length - 1;
  if (stops[lastIndex].day < requestedDays) stops[lastIndex] = { ...stops[lastIndex], day: requestedDays, time: '09:00' };
  const last = stops[lastIndex];
  const actualDays = Math.max(requestedDays, last.day, Math.ceil((absoluteMinutes(last) + visitFloor(last, original)) / 1440));
  const extensionReason = actualDays <= requestedDays ? undefined : actualDays < (original.day_count ?? actualDays)
    ? `확인된 자동차 경로 예상시간을 반영해 ${actualDays}일로 조정했어요. 기존 체류·대기 여유는 유지하며 실제 운행시간은 확인이 필요합니다.`
    : original.extension_reason;
  return CourseSchema.parse({ ...enriched, stops, day_count: actualDays, extension_reason: extensionReason });
}

export async function enrichDirections(course: Course, signal?: AbortSignal): Promise<Course> {
  const validated = CourseSchema.parse(course);
  // undefined: mode is not car. null: a selected car route could not be verified.
  const legs: (Leg | null | undefined)[] = new Array(validated.stops.length - 1).fill(undefined);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(6, legs.length) }, async () => {
    while (cursor < legs.length) {
      const index = cursor++;
      if (isSingleDrivingMode(validated.stops[index].transport_mode)) legs[index] = await drivingLeg(validated.stops[index], validated.stops[index + 1], signal);
    }
  }));
  const perLegLimit = Math.floor(20000 / legs.length);
  const completeCarRoute = legs.every((leg): leg is Leg => Boolean(leg));
  const enriched: Course = {
    ...validated,
    stops: validated.stops.map((stop, index) => {
      if (index === validated.stops.length - 1) return stop;
      if (!isSingleDrivingMode(stop.transport_mode)) return { ...stop, transport_evidence: undefined, transport_route_status: undefined };
      const leg = legs[index];
      if (!leg) {
        const notice = '자동차 경로 조회 실패 · 기존 AI 예상시간을 유지합니다. 실제 경로와 소요시간을 확인해 주세요.';
        return { ...stop, transport_evidence: undefined, transport_route_status: 'unavailable' as const, transport_to_next: `${(stop.transport_to_next ?? '').slice(0, 1000 - notice.length - 1)}\n${notice}`.trim() };
      }
      return {
        ...stop, transport_evidence: leg.evidence, transport_route_status: 'available' as const, transport_duration_minutes: leg.minutes,
        transport_to_next: `${stop.transport_mode} · 약 ${leg.minutes}분 · ${(leg.evidence.distance_meters / 1000).toFixed(1)}km (카카오 길찾기 예상)`,
      };
    }),
    // A flat polyline cannot safely bridge non-car or failed legs as if they were verified roads.
    route: completeCarRoute ? legs.flatMap(leg => limitPoints(leg!.points, perLegLimit)) : undefined,
  };
  return reflowShorterCarLegs(validated, enriched, legs);
}
