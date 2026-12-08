import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { AnalyzeResponseSchema } from '../lib/types';

async function main() {
  const [photoPath, baseUrl = 'http://localhost:3000'] = process.argv.slice(2);
  if (!photoPath) throw new Error('사용법: npx tsx scripts/test-analyze.ts <사진 경로> [서버 URL]');
  const mimeType = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' } as Record<string, string>)[extname(photoPath).toLowerCase()];
  if (!mimeType) throw new Error('JPG, PNG, WebP 사진을 사용하세요.');
  const form = new FormData();
  form.set('image', new File([await readFile(photoPath)], basename(photoPath), { type: mimeType }));
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/api/analyze`, { method: 'POST', body: form, signal: AbortSignal.timeout(60000) });
  const result: unknown = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${JSON.stringify(result)}`);
  process.stdout.write(`${JSON.stringify(AnalyzeResponseSchema.parse(result), null, 2)}\n`);
}
main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1; });
