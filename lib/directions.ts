import 'server-only';
import { z } from 'zod';
import { CourseSchema, type Course, type CourseStop } from './types';

type Point = { lat: number; lng: number };
type Leg = { points: Point[]; text: string; minutes: number; evidence: NonNullable<CourseStop['transport_evidence']> };
const DirectionsSchema = z.object({
  routes: z.array(z.object({
    result_code: z.literal(0),
    summary: z.object({ distance: z.number().nonnegative(), duration: z.number().nonnegative() }),
    sections: z.array(z.object({ roads: z.array(z.object({
      vertexes: z.array(z.number()).min(4).refine(values => values.length % 2 === 0),
    })).min(1) })).min(1),
  })).min(1),
});

function estimatedLeg(from: Point, to: Point): Leg {
  const radians = (value: number) => value * Math.PI / 180;
  const a = Math.sin(radians(to.lat - from.lat) / 2) ** 2 +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(radians(to.lng - from.lng) / 2) ** 2;
  const km = 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  return {
    points: [{ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng }],
    minutes: Math.ceil(km / 25 * 60),
    evidence: { source: 'straight_line', mode: 'car', duration_minutes: Math.ceil(km / 25 * 60), distance_meters: Math.round(km * 1000), checked_at: new Date().toISOString() },
    text: `자동차 약 ${Math.ceil(km / 25 * 60)}분 · 직선거리 ${km.toFixed(1)}km 기반 추정 (시속 25km 가정, 실제 도로 경로 아님)`,
  };
}

async function drivingLeg(from: CourseStop, to: CourseStop, signal?: AbortSignal): Promise<Leg> {
  if (!process.env.KAKAO_REST_KEY || signal?.aborted) return estimatedLeg(from, to);
  try {
    const params = new URLSearchParams({ origin: `${from.lng},${from.lat}`, destination: `${to.lng},${to.lat}`, summary: 'false' });
    const response = await fetch(`https://apis-navi.kakaomobility.com/v1/directions?${params}`, {
      headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_KEY}` }, cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error('길찾기 요청 실패');
    const route = DirectionsSchema.parse(await response.json()).routes[0];
    const points: Point[] = [{ lat: from.lat, lng: from.lng }];
    for (const section of route.sections) for (const road of section.roads) {
      for (let index = 0; index < road.vertexes.length; index += 2) {
        const lng = road.vertexes[index];
        const lat = road.vertexes[index + 1];
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('유효하지 않은 경로 좌표');
        points.push({ lat, lng });
      }
    }
    points.push({ lat: to.lat, lng: to.lng });
    return { points, evidence: { source: 'kakao_directions', mode: 'car', duration_minutes: Math.ceil(route.summary.duration / 60), distance_meters: route.summary.distance, checked_at: new Date().toISOString() }, minutes: Math.ceil(route.summary.duration / 60), text: `자동차 ${Math.ceil(route.summary.duration / 60)}분 · ${(route.summary.distance / 1000).toFixed(1)}km (카카오 길찾기)` };
  } catch {
    return estimatedLeg(from, to);
  }
}

function limitPoints(points: Point[], limit: number): Point[] {
  if (points.length <= limit) return points;
  return Array.from({ length: limit }, (_, index) => points[Math.round(index * (points.length - 1) / (limit - 1))]);
}

export async function enrichDirections(course: Course, signal?: AbortSignal): Promise<Course> {
  const validated = CourseSchema.parse(course);
  const legs: Leg[] = new Array(validated.stops.length - 1);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(6, legs.length) }, async () => {
    while (cursor < legs.length) {
      const index = cursor++;
      legs[index] = await drivingLeg(validated.stops[index], validated.stops[index + 1], signal);
    }
  }));
  const perLegLimit = Math.floor(20000 / legs.length);
  return {
    ...validated,
    stops: validated.stops.map((stop, index) => {
      const leg = legs[index];
      if (!leg) return stop;
      const suffix = `\n${leg.text}`;
      const original = stop.transport_to_next ?? '';
      const available = 1000 - suffix.length;
      const preserved = original.length > available ? `${original.slice(0, available - 1)}…` : original;
      return { ...stop, transport_evidence: leg.evidence, transport_duration_minutes: Math.max(stop.transport_duration_minutes ?? 0, leg.minutes), transport_to_next: preserved ? preserved + suffix : leg.text };
    }),
    route: legs.flatMap(leg => limitPoints(leg.points, perLegLimit)),
  };
}
