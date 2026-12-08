import { gps as readExifGps } from 'exifr';
import { z } from 'zod';
import { PlaceGuessSchema, type PlaceGuess } from './types';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_IMAGE_BYTES + 64 * 1024;
const GpsSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export const CandidatesSchema = z.object({ candidates: z.array(PlaceGuessSchema).min(1).max(3) });
export type PhotoGps = z.infer<typeof GpsSchema>;

export class AnalyzeInputError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function detectImageMime(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) return 'image/png';
  if (Buffer.from(bytes.subarray(0, 4)).toString() === 'RIFF' && Buffer.from(bytes.subarray(8, 12)).toString() === 'WEBP') return 'image/webp';
}

// Validate dimensions and container boundaries before trusting EXIF or invoking AI.
// This checks file structure; compressed pixel decoding remains the provider's job.
export function hasImageStructure(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/png') {
    let offset = 8;
    let imageData = false;
    while (offset + 12 <= bytes.length) {
      const length = bytes.readUInt32BE(offset);
      const type = bytes.toString('ascii', offset + 4, offset + 8);
      const end = offset + 12 + length;
      if (end > bytes.length) return false;
      if (offset === 8) {
        if (type !== 'IHDR' || length !== 13 || !bytes.readUInt32BE(offset + 8) || !bytes.readUInt32BE(offset + 12)) return false;
      } else if (type === 'IHDR') return false;
      if (type === 'IDAT' && length > 0) imageData = true;
      if (type === 'IEND') return length === 0 && imageData && end === bytes.length;
      offset = end;
    }
    return false;
  }
  if (mimeType === 'image/jpeg') {
    if (bytes.length < 4 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false;
    let offset = 2;
    let dimensions = false;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 0xff) return false;
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (offset + 2 > bytes.length) return false;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) return false;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (length < 8 || !bytes.readUInt16BE(offset + 3) || !bytes.readUInt16BE(offset + 5)) return false;
        dimensions = true;
      }
      if (marker === 0xda) return dimensions && length >= 6 && offset + length < bytes.length - 2;
      offset += length;
    }
    return false;
  }
  if (mimeType === 'image/webp') {
    if (bytes.length < 20 || bytes.readUInt32LE(4) + 8 !== bytes.length) return false;
    let offset = 12;
    let imageData = false;
    while (offset + 8 <= bytes.length) {
      const type = bytes.toString('ascii', offset, offset + 4);
      const length = bytes.readUInt32LE(offset + 4);
      const data = offset + 8;
      const end = data + length + (length % 2);
      if (end > bytes.length) return false;
      if (type === 'VP8 ') {
        if (length <= 10 || bytes[data] & 1 || bytes.toString('hex', data + 3, data + 6) !== '9d012a' || !(bytes.readUInt16LE(data + 6) & 0x3fff) || !(bytes.readUInt16LE(data + 8) & 0x3fff)) return false;
        imageData = true;
      } else if (type === 'VP8L') {
        if (length <= 5 || bytes[data] !== 0x2f || bytes[data + 4] >> 5 !== 0) return false;
        // VP8L stores 14-bit width/height minus one, so both are always positive.
        imageData = true;
      } else if (type === 'VP8X' && length !== 10) return false;
      offset = end;
    }
    return imageData && offset === bytes.length;
  }
  return false;
}

export async function parseAnalyzeUpload(request: Request, signal: AbortSignal = request.signal) {
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) {
    throw new AnalyzeInputError('사진을 첨부해서 다시 시도해 주세요.');
  }
  if (Number(request.headers.get('content-length')) > MAX_MULTIPART_BYTES) {
    throw new AnalyzeInputError('사진은 5MB 이하로 올려 주세요.', 413);
  }
  // Bound the complete multipart body, including requests without Content-Length.
  const reader = request.body?.getReader();
  if (!reader) throw new AnalyzeInputError('사진을 선택해 주세요.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const onAbort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    while (true) {
      if (signal.aborted) {
        onAbort();
        throw new AnalyzeInputError('사진 업로드 시간이 초과되었습니다. 다시 시도해 주세요.', 408);
      }
      const { done, value } = await reader.read();
      if (signal.aborted) throw new AnalyzeInputError('사진 업로드 시간이 초과되었습니다. 다시 시도해 주세요.', 408);
      if (done) break;
      size += value.byteLength;
      if (size > MAX_MULTIPART_BYTES) {
        void reader.cancel().catch(() => {});
        throw new AnalyzeInputError('사진은 5MB 이하로 올려 주세요.', 413);
      }
      chunks.push(value);
    }
  } finally { signal.removeEventListener('abort', onAbort); reader.releaseLock(); }
  let form: FormData;
  try {
    form = await new Response(Buffer.concat(chunks), { headers: { 'Content-Type': request.headers.get('content-type')! } }).formData();
  } catch { throw new AnalyzeInputError('사진 업로드 형식을 확인해 주세요.'); }
  const file = form.get('image');
  if (!(file instanceof File) || !file.size) throw new AnalyzeInputError('사진을 선택해 주세요.');
  if (file.size > MAX_IMAGE_BYTES) throw new AnalyzeInputError('사진은 5MB 이하로 올려 주세요.', 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = detectImageMime(bytes);
  if (!mimeType || mimeType !== file.type) {
    throw new AnalyzeInputError('JPG, PNG 또는 WebP 사진을 올려 주세요.', 415);
  }
  if (!hasImageStructure(bytes, mimeType)) throw new AnalyzeInputError('사진 파일이 손상되었거나 지원되지 않는 형식입니다. 다른 사진을 선택해 주세요.', 415);
  let clientGps: PhotoGps | undefined;
  if (form.has('gps')) {
    try {
      const value = JSON.parse(String(form.get('gps')));
      clientGps = GpsSchema.parse({ lat: value?.lat ?? value?.latitude, lng: value?.lng ?? value?.longitude });
    }
    catch { throw new AnalyzeInputError('사진 위치 정보가 올바르지 않습니다. 다른 사진을 선택해 주세요.'); }
  }
  let photoGps: PhotoGps | undefined;
  try {
    const metadata = await readExifGps(bytes);
    const parsed = GpsSchema.safeParse({ lat: metadata?.latitude, lng: metadata?.longitude });
    if (parsed.success) photoGps = parsed.data;
  } catch { /* Photos without readable EXIF continue through vision. */ }
  return { bytes, mimeType, gps: photoGps ?? clientGps };
}

async function kakaoLookup(path: string, params: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  if (!process.env.KAKAO_REST_KEY) throw new Error('장소 검색 설정이 없습니다.');
  const response = await fetch(`https://dapi.kakao.com/v2/local/${path}.json?${new URLSearchParams(params)}`, {
    headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_KEY}` },
    signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('장소 검색에 실패했습니다.');
  return response.json();
}

// A conservative service-area filter, not a claim that every point inside is Korean.
function outsideKakaoArea({ lat, lng }: Partial<PhotoGps>): boolean {
  return (lat !== undefined && (lat < 33 || lat > 38.7)) || (lng !== undefined && (lng < 124.5 || lng > 132));
}

export async function candidateFromGps(gps: PhotoGps, signal: AbortSignal): Promise<PlaceGuess> {
  const overseas = outsideKakaoArea(gps);
  let region = overseas ? '해외 촬영 위치 (국가·지역 미확인)' : '사진에 기록된 위치';
  let countryCode: string | undefined;
  if (!overseas) {
    try {
      const result = await kakaoLookup('geo/coord2regioncode', { x: String(gps.lng), y: String(gps.lat) }, signal);
      const parsed = z.object({ documents: z.array(z.object({ address_name: z.string() })) }).parse(result);
      const address = parsed.documents[0]?.address_name;
      if (address) { region = `대한민국 ${address}`; countryCode = 'KR'; }
    } catch { /* GPS itself is useful even when reverse geocoding is unavailable. */ }
  }
  return { name: '사진 촬영 위치', region, ...(countryCode ? { country_code: countryCode } : {}), ...gps, confidence: 1, reason: '사진에 기록된 GPS 좌표를 그대로 사용했습니다. 신뢰도는 촬영 좌표에 대한 값이며, 국가·명소 인식의 확신을 뜻하지 않습니다. 촬영 지점은 사진 속 명소의 실제 위치와 다를 수 있습니다.' };
}

export async function fillCandidateCoordinates(candidate: PlaceGuess, signal: AbortSignal): Promise<PlaceGuess> {
  if ((candidate.lat !== undefined && candidate.lng !== undefined) || candidate.confidence === 0 || outsideKakaoArea(candidate) || (candidate.country_code && candidate.country_code !== 'KR')) return candidate;
  // Country-prefixed regions prevent global names from resolving to Korean namesakes.
  if (!/^(대한민국|한국|South Korea|Republic of Korea)(?:\s|[,·/-]|$)/i.test(candidate.region)) return candidate;
  try {
    const result = await kakaoLookup('search/keyword', { query: `${candidate.region} ${candidate.name}`.trim(), size: '1' }, signal);
    const parsed = z.object({ documents: z.array(z.object({ x: z.coerce.number().min(-180).max(180), y: z.coerce.number().min(-90).max(90) })) }).parse(result);
    const match = parsed.documents[0];
    if (match) return { ...candidate, lat: match.y, lng: match.x };
  } catch { /* Preserve uncertainty and the candidate when local search is unavailable. */ }
  return candidate;
}
