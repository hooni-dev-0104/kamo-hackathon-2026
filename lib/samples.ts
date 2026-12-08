import jeju from '@/data/samples/jeju.json';
import busan from '@/data/samples/busan.json';
import gangneung from '@/data/samples/gangneung.json';
import { CourseSchema, type Course } from './types';
export const samples: Record<string, Course> = { jeju: CourseSchema.parse(jeju), busan: CourseSchema.parse(busan), gangneung: CourseSchema.parse(gangneung) };
export function getSample(region = 'jeju'): Course {
  const key = /부산|busan/i.test(region) ? 'busan' : /강릉|gangneung/i.test(region) ? 'gangneung' : 'jeju';
  return structuredClone(samples[key]);
}
