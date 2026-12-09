import { z } from 'zod';
import { readApiResponse } from './api-response';
import { CourseSchema, type Course } from './types';
import { PreflightResponseSchema, type PreflightResponse } from './preflight-types';
import { mapResolvedPhotoPlaces } from './photo-places';
import { waypointValidationMessage } from './waypoint-input';
import type { CourseInput } from './course';

const ResponseSchema = z.object({ course: CourseSchema, isDemo: z.boolean().optional() });
export type ReplanPhase = 'preflight' | 'course';
export type ReplanResult = { status: 'complete'; course: Course }
  | { status: 'needs_confirmation'; assessment: PreflightResponse }
  | { status: 'stale' };

/** One explicit user action: verify selections, then generate unless a place needs correction. */
export async function replanCourse(input: CourseInput, options: {
  signal: AbortSignal;
  isCurrent: () => boolean;
  onPhase: (phase: ReplanPhase) => void;
}): Promise<ReplanResult> {
  const current = () => options.isCurrent() && !options.signal.aborted;
  const stageSignal = () => AbortSignal.any([options.signal, AbortSignal.timeout(60000)]);
  if (!current()) return { status: 'stale' };
  options.onPhase('preflight');
  if (!current()) return { status: 'stale' };
  const checkResponse = await fetch('/api/preflight', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal: stageSignal(),
  });
  if (!current()) return { status: 'stale' };
  const checkData = await readApiResponse(checkResponse, '경유지 이동·방문 확인');
  if (!current()) return { status: 'stale' };
  const parsed = PreflightResponseSchema.safeParse(checkData);
  if (!parsed.success) throw new Error('경유지 확인 결과를 읽지 못했습니다. 다시 시도해 주세요.');
  const assessment = parsed.data;
  const waypoints = input.waypoints ?? [];
  const checks = [...assessment.places, ...(assessment.waypoints ?? [])];
  if (assessment.places.length !== input.places.length || (assessment.waypoints ?? []).length !== waypoints.length
    || assessment.places.some((item, index) => item.index !== index) || (assessment.waypoints ?? []).some((item, index) => item.index !== index)
    || (assessment.status === 'ready' && checks.some(item => item.status !== 'verified' || !item.resolved))) {
    throw new Error('선택한 장소와 확인 결과가 일치하지 않습니다. 다시 시도해 주세요.');
  }
  if (!['ready', 'unsupported'].includes(assessment.status)) return { status: 'needs_confirmation', assessment };
  const canonicalPhotos = assessment.status === 'ready' ? assessment.places.map(item => item.resolved!) : input.places;
  const canonicalWaypoints = assessment.status === 'ready' ? (assessment.waypoints ?? []).map(item => item.resolved!) : waypoints;
  const mapped = mapResolvedPhotoPlaces(canonicalPhotos, input.photo_place_indices ?? input.places.map((_, index) => index));
  const duplicate = waypointValidationMessage(canonicalWaypoints, mapped.places);
  if (duplicate) throw new Error(duplicate);
  if (!current()) return { status: 'stale' };
  options.onPhase('course');
  if (!current()) return { status: 'stale' };
  const courseResponse = await fetch('/api/course', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, places: mapped.places, waypoints: canonicalWaypoints, photo_place_indices: mapped.indices }), signal: stageSignal(),
  });
  if (!current()) return { status: 'stale' };
  const courseData = await readApiResponse(courseResponse, '경유지를 반영한 일정 생성');
  if (!current()) return { status: 'stale' };
  const result = ResponseSchema.safeParse(courseData);
  if (!result.success) throw new Error('새 일정 결과를 읽지 못했습니다. 기존 일정은 유지됩니다.');
  if (result.data.isDemo) throw new Error('실제 재계획 결과를 받지 못했습니다. 기존 일정은 유지됩니다.');
  return { status: 'complete', course: result.data.course };
}
