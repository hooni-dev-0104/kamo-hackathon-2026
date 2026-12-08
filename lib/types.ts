import { z } from 'zod';
export const PlaceGuessSchema = z.object({ name: z.string().min(1).max(200), region: z.string().max(200), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), confidence: z.number().min(0).max(1), reason: z.string().max(2000) });
export const CourseStopSchema = z.object({ time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), type: z.enum(['transport','food','sight','souvenir','cafe']), name: z.string().min(1).max(200), address: z.string().max(500), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), description: z.string().max(3000), transport_to_next: z.string().max(1000).optional() });
export const CourseSchema = z.object({ origin: z.string().trim().min(1).max(100).optional(), departure_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), title: z.string().min(1).max(200), place: PlaceGuessSchema, summary: z.string().max(3000), stops: z.array(CourseStopSchema).min(5).max(7), transport_overview: z.string().max(2000), route: z.array(z.object({lat:z.number().min(-90).max(90), lng:z.number().min(-180).max(180)})).max(20000).optional() });
export const AnalyzeResponseSchema = z.object({ candidates: z.array(PlaceGuessSchema).min(1).max(3), usedExif: z.boolean(), isDemo: z.boolean().optional(), message: z.string().optional() });
export type PlaceGuess = z.infer<typeof PlaceGuessSchema>;
export type CourseStop = z.infer<typeof CourseStopSchema>;
export type Course = z.infer<typeof CourseSchema>;
