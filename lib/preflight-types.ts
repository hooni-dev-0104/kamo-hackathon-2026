import { z } from 'zod';
import { MAX_TRAVEL_PHOTOS, MAX_TEXT_WAYPOINTS } from './travel-limits';
import { PlaceGuessSchema } from './types';

const MAX_PREFLIGHT_STOPS = MAX_TRAVEL_PHOTOS + MAX_TEXT_WAYPOINTS;

export const PreflightPlaceCheckSchema = z.object({
  index: z.number().int().min(0).max(MAX_PREFLIGHT_STOPS - 1),
  status: z.enum(['verified', 'ambiguous', 'mismatch', 'unverified']),
  original: PlaceGuessSchema,
  resolved: PlaceGuessSchema.optional(),
  candidates: z.array(PlaceGuessSchema).max(5),
  category: z.string().max(500).optional(),
  message: z.string().max(500),
});
export type PreflightPlaceCheck = z.infer<typeof PreflightPlaceCheckSchema>;

export const PreflightOriginCheckSchema = z.object({
  status: z.enum(['verified', 'ambiguous', 'unverified']),
  original: z.string().max(100),
  resolved: z.object({ selectionSource: z.enum(['llm', 'search', 'address']).optional(), autoSelected: z.boolean().optional(), name: z.string().min(1).max(200), address: z.string().max(500), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  message: z.string().max(500),
});
export const PreflightLegSchema = z.object({
  from: z.string().min(1).max(200), to: z.string().min(1).max(200),
  status: z.enum(['available', 'unavailable']),
  minutes: z.number().int().min(0).max(20160).nullable(),
  distanceMeters: z.number().min(0).max(20000000).nullable(),
});
export const PreflightResponseSchema = z.object({
  status: z.enum(['ready', 'needs_confirmation', 'unavailable', 'unsupported']),
  places: z.array(PreflightPlaceCheckSchema.extend({ index: z.number().int().min(0).max(MAX_TRAVEL_PHOTOS - 1) })).min(1).max(MAX_TRAVEL_PHOTOS),
  waypoints: z.array(PreflightPlaceCheckSchema.extend({ index: z.number().int().min(0).max(MAX_TEXT_WAYPOINTS - 1) })).max(MAX_TEXT_WAYPOINTS).optional(),
  origin: PreflightOriginCheckSchema.optional(),
  totals: z.object({ carMinutes: z.number().int().min(0).max(MAX_PREFLIGHT_STOPS * 20160).nullable(), visitMinutes: z.number().int().min(0).max(MAX_PREFLIGHT_STOPS * 60) }),
  suggestedMinimumDays: z.number().int().min(1).max(Math.ceil(MAX_PREFLIGHT_STOPS * (20160 + 60) / 720) + 1).optional(),
  legs: z.array(PreflightLegSchema).max(MAX_PREFLIGHT_STOPS),
  scenario: z.object({
    mode: z.literal('car'), source: z.literal('kakao_directions'), trafficBasis: z.literal('query_time'), checkedAt: z.iso.datetime(),
    activityWindowStart: z.literal('09:00'), activityWindowEnd: z.literal('21:00'),
  }),
  notes: z.array(z.string().max(500)).max(10),
});
export type PreflightResponse = z.infer<typeof PreflightResponseSchema>;
export type PreflightLeg = z.infer<typeof PreflightLegSchema>;
export type PreflightOriginCheck = z.infer<typeof PreflightOriginCheckSchema>;
