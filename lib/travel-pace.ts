import type { CourseStop } from './types';

export type TravelPace = 'relaxed' | 'balanced' | 'packed';
export const TRAVEL_PACES = [
  { value: 'relaxed', label: '여유롭게', description: '명소와 식사를 천천히 즐겨요.' },
  { value: 'balanced', label: '보통', description: '방문과 휴식의 균형을 맞춰요.' },
  { value: 'packed', label: '많이 보기', description: '체류를 짧게 하고 더 둘러봐요.' },
] as const satisfies readonly { value: TravelPace; label: string; description: string }[];

const VISIT_MINUTES = {
  relaxed: { sight: 60, food: 60, cafe: 40, souvenir: 30, transport: 0 },
  balanced: { sight: 45, food: 45, cafe: 30, souvenir: 20, transport: 0 },
  packed: { sight: 30, food: 30, cafe: 20, souvenir: 15, transport: 0 },
} as const;

// A photo destination needs sightseeing time even when its stop is typed as an arrival/transport.
export function getVisitMinutes(type: CourseStop['type'], isPhotoAnchor: boolean, pace: TravelPace): number {
  const durations = VISIT_MINUTES[pace];
  return Math.max(durations[type], isPhotoAnchor ? durations.sight : 0);
}
