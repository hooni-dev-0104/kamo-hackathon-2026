import { z } from 'zod';
export const PlaceGuessSchema = z.object({ country_code: z.string().regex(/^[A-Z]{2}$/).optional(), name: z.string().min(1).max(200), region: z.string().max(200), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), confidence: z.number().min(0).max(1), reason: z.string().max(2000) });
export const TransportEvidenceSchema = z.object({
  source: z.enum(['kakao_directions', 'straight_line']),
  mode: z.literal('car'),
  duration_minutes: z.number().int().nonnegative(),
  distance_meters: z.number().nonnegative(),
  checked_at: z.iso.datetime(),
});
export const CourseStopSchema = z.object({ visit_duration_minutes: z.number().int().min(0).max(1440).optional(), transport_evidence: TransportEvidenceSchema.optional(), place_reference: z.object({ provider: z.literal('kakao_local'), id: z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/), category: z.string().max(500) }).optional(), day: z.number().int().min(1).max(14).optional(), source_place_index: z.number().int().min(0).max(4).optional(), transport_duration_minutes: z.number().int().min(0).max(20160).optional(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), type: z.enum(['transport','food','sight','souvenir','cafe']), name: z.string().min(1).max(200), address: z.string().max(500), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), description: z.string().max(3000), transport_to_next: z.string().max(1000).optional() });
export const CourseSchema = z.object({ pace: z.enum(['relaxed','balanced','packed']).optional(), photo_place_indices: z.array(z.number().int().min(0).max(4)).min(1).max(5).optional(), origin_departure: z.boolean().optional(), planning_source: z.enum(['kakao','llm']).optional(), initial_transport_duration_minutes: z.number().int().min(0).max(20160).optional(), places: z.array(PlaceGuessSchema).min(1).max(5).optional(), day_count: z.number().int().min(1).max(14).optional(), requested_day_count: z.number().int().min(1).max(7).optional(), extension_reason: z.string().max(300).optional(), time_basis: z.string().max(100).optional(), origin: z.string().trim().min(1).max(100).optional(), departure_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), title: z.string().min(1).max(200), place: PlaceGuessSchema, summary: z.string().max(3000), stops: z.array(CourseStopSchema).min(4).max(28), transport_overview: z.string().max(2000), route: z.array(z.object({lat:z.number().min(-90).max(90), lng:z.number().min(-180).max(180)})).max(20000).optional() });
export const AnalyzeResponseSchema = z.object({ candidates: z.array(PlaceGuessSchema).min(1).max(3), usedExif: z.boolean(), isDemo: z.boolean().optional(), message: z.string().optional() });
export type PlaceGuess = z.infer<typeof PlaceGuessSchema>;
export type CourseStop = z.infer<typeof CourseStopSchema>;
export type Course = z.infer<typeof CourseSchema>;
