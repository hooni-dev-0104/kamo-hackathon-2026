import type { Course, CourseStop } from './types';
import { getVisitMinutes } from './travel-pace';

export type TripDayBudget = {
  day: number;
  totalTravelMinutes: number | null;
  totalVisitMinutes: number | null;
  unknownLegCount: number;
  unknownVisitCount: number;
  /** First and last stop start times, not operating hours or visit completion times. */
  firstTime: string | null;
  lastTime: string | null;
};
export type TripBudget = {
  /** Known subtotal; null when all relevant durations are missing. Check completeness flags. */
  totalTravelMinutes: number | null;
  totalVisitMinutes: number | null;
  verifiedDrivingMinutes: number;
  estimatedTravelMinutes: number;
  verifiedDrivingLegCount: number;
  estimatedLegCount: number;
  unknownLegCount: number;
  unknownVisitCount: number;
  travelMinutesComplete: boolean;
  minimumVisitKnown: boolean;
  conflictingEvidenceLegCount: number;
  dayCount: number;
  requestedDayCount: number | null;
  extended: boolean;
  extensionReason: string | null;
  parking: 'not_available';
  /** Travel is attributed to the departure-stop day; overnight legs are not clock-time allocations. */
  days: TripDayBudget[];
};

type DayAccumulator = TripDayBudget & { travel: number; visits: number; knownLegs: number; knownVisits: number };
const known = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value) && value >= 0;
const dayOf = (value: number | undefined) => value !== undefined && Number.isInteger(value) && value >= 1 && value <= 14 ? value : 1;
const subtotal = (value: number, knownCount: number, unknownCount: number) => knownCount === 0 && unknownCount > 0 ? null : value;

// Deliberately mirrors the server's strict single-car policy without importing a server-only module.
function selectedCar(mode?: string): boolean {
  return Boolean(mode && /^(?:(?:자동차|택시|자가용|승용차|렌터카|렌트카|차량)(?:\s*(?:이동|이용))?|(?:by\s+)?(?:car|taxi|cab|rental car)|driving|drive)$/i.test(mode.trim()));
}

/** Summarizes stored planning evidence. It does not verify real-world feasibility, traffic or parking. */
export function getTripBudget(course: Course): TripBudget {
  const dayCount = Math.max(dayOf(course.day_count), ...course.stops.map(stop => dayOf(stop.day)));
  const buckets: DayAccumulator[] = Array.from({ length: dayCount }, (_, index) => ({
    day: index + 1, totalTravelMinutes: 0, totalVisitMinutes: 0, unknownLegCount: 0, unknownVisitCount: 0,
    firstTime: null, lastTime: null, travel: 0, visits: 0, knownLegs: 0, knownVisits: 0,
  }));
  let verifiedDrivingMinutes = 0;
  let estimatedTravelMinutes = 0;
  let verifiedDrivingLegCount = 0;
  let estimatedLegCount = 0;
  let conflictingEvidenceLegCount = 0;

  const addLeg = (day: number, duration: number | undefined, stop?: CourseStop) => {
    const bucket = buckets[day - 1];
    const evidence = stop?.transport_evidence;
    const verified = known(duration) && evidence?.source === 'kakao_directions' && evidence.mode === 'car'
      && selectedCar(stop?.transport_mode) && stop?.transport_route_status !== 'unavailable'
      && known(evidence.duration_minutes) && evidence.duration_minutes === duration
      && Number.isFinite(Date.parse(evidence.checked_at));
    if (evidence?.source === 'kakao_directions' && !verified) conflictingEvidenceLegCount++;
    if (!known(duration)) { bucket.unknownLegCount++; return; }
    bucket.travel += duration;
    bucket.knownLegs++;
    if (verified) { verifiedDrivingMinutes += duration; verifiedDrivingLegCount++; }
    else { estimatedTravelMinutes += duration; estimatedLegCount++; }
  };

  // An explicit origin departure already represents this journey in the first outgoing leg.
  if (course.origin_departure !== true) addLeg(1, course.initial_transport_duration_minutes);
  course.stops.forEach((stop, index) => {
    const day = dayOf(stop.day);
    const bucket = buckets[day - 1];
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(stop.time)) {
      if (bucket.firstTime === null || stop.time < bucket.firstTime) bucket.firstTime = stop.time;
      if (bucket.lastTime === null || stop.time > bucket.lastTime) bucket.lastTime = stop.time;
    }
    const visit = known(stop.visit_duration_minutes) ? stop.visit_duration_minutes
      : course.pace ? getVisitMinutes(stop.type, stop.source_place_index !== undefined || stop.source_waypoint_index !== undefined, course.pace) : undefined;
    if (known(visit)) { bucket.visits += visit; bucket.knownVisits++; }
    else bucket.unknownVisitCount++;
    if (index < course.stops.length - 1) addLeg(day, stop.transport_duration_minutes, stop);
  });

  const unknownLegCount = buckets.reduce((sum, bucket) => sum + bucket.unknownLegCount, 0);
  const unknownVisitCount = buckets.reduce((sum, bucket) => sum + bucket.unknownVisitCount, 0);
  const knownVisits = buckets.reduce((sum, bucket) => sum + bucket.knownVisits, 0);
  const requestedDayCount = course.requested_day_count !== undefined && Number.isInteger(course.requested_day_count)
    && course.requested_day_count >= 1 && course.requested_day_count <= 7 ? course.requested_day_count : null;
  const extended = requestedDayCount !== null && dayCount > requestedDayCount;
  return {
    totalTravelMinutes: subtotal(verifiedDrivingMinutes + estimatedTravelMinutes, verifiedDrivingLegCount + estimatedLegCount, unknownLegCount),
    totalVisitMinutes: subtotal(buckets.reduce((sum, bucket) => sum + bucket.visits, 0), knownVisits, unknownVisitCount),
    verifiedDrivingMinutes, estimatedTravelMinutes, verifiedDrivingLegCount, estimatedLegCount, unknownLegCount, unknownVisitCount,
    travelMinutesComplete: unknownLegCount === 0, minimumVisitKnown: unknownVisitCount === 0, conflictingEvidenceLegCount,
    dayCount, requestedDayCount, extended, extensionReason: extended ? course.extension_reason?.trim() || null : null,
    parking: 'not_available',
    days: buckets.map(bucket => ({ day: bucket.day,
      totalTravelMinutes: subtotal(bucket.travel, bucket.knownLegs, bucket.unknownLegCount),
      totalVisitMinutes: subtotal(bucket.visits, bucket.knownVisits, bucket.unknownVisitCount),
      unknownLegCount: bucket.unknownLegCount, unknownVisitCount: bucket.unknownVisitCount,
      firstTime: bucket.firstTime, lastTime: bucket.lastTime,
    })),
  };
}
