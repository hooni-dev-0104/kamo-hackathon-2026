import { classifyPlace } from './place-scope';
import type { PlaceGuess } from './types';

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const country = (place: PlaceGuess) => place.country_code === 'ZZ' ? undefined : place.country_code;
function samePlace(left: PlaceGuess, right: PlaceGuess): boolean {
  const scope = classifyPlace(left);
  if (scope === 'unknown' || scope !== classifyPlace(right)) return false;
  if (normalize(left.name) !== normalize(right.name) || normalize(left.region) !== normalize(right.region)) return false;
  // Missing country evidence is not equivalent to a known country.
  if (country(left) !== country(right)) return false;
  const leftHasCoordinates = Number.isFinite(left.lat) && Number.isFinite(left.lng);
  const rightHasCoordinates = Number.isFinite(right.lat) && Number.isFinite(right.lng);
  if (!leftHasCoordinates || !rightHasCoordinates) {
    return left.lat === undefined && left.lng === undefined && right.lat === undefined && right.lng === undefined;
  }
  const radians = Math.PI / 180;
  const latDifference = (left.lat! - right.lat!) * radians;
  const lngDifference = (left.lng! - right.lng!) * radians;
  const arc = Math.sin(latDifference / 2) ** 2 + Math.cos(left.lat! * radians) * Math.cos(right.lat! * radians) * Math.sin(lngDifference / 2) ** 2;
  const distanceMeters = 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, arc)));
  return distanceMeters <= 100;
}

/** Preserve one index per photo, including duplicates and unresolved selections. */
export function mapPhotoPlaces(selected: readonly (PlaceGuess | null)[]): { places: PlaceGuess[]; indices: number[] } {
  const places: PlaceGuess[] = [];
  const indices = selected.map(place => {
    if (!place) return -1;
    const existing = places.findIndex(other => samePlace(place, other));
    if (existing >= 0) return existing;
    places.push(place);
    return places.length - 1;
  });
  return { places, indices };
}
