import world from '@/data/samples/world.json';
import jeju from '@/data/samples/jeju.json';
import busan from '@/data/samples/busan.json';
import gangneung from '@/data/samples/gangneung.json';
import { CourseSchema, type Course } from './types';
export const samples: Record<string, Course> = { world: CourseSchema.parse(world), jeju: CourseSchema.parse(jeju), busan: CourseSchema.parse(busan), gangneung: CourseSchema.parse(gangneung) };
export function getSample(region = 'jeju'): Course {
  const key = /world|파리|런던|프랑스|영국|paris|london/i.test(region) ? 'world' : /부산|busan/i.test(region) ? 'busan' : /강릉|gangneung/i.test(region) ? 'gangneung' : 'jeju';
  return structuredClone(samples[key]);
}
