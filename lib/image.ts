import exifr from 'exifr';
export async function prepareImage(file: File): Promise<{ file: File; gps?: { latitude: number; longitude: number } }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('JPG, PNG, WEBP 사진을 선택해 주세요.');
  if (file.size > 5 * 1024 * 1024) throw new Error('원본 사진은 5MB 이하로 선택해 주세요.');
  const gps = await exifr.gps(file).catch(() => undefined);
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('사진을 읽을 수 없어요. 다른 사진을 선택해 주세요.'); });
  try {
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('이 브라우저에서는 사진을 처리할 수 없어요.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('사진 변환에 실패했어요.')), 'image/jpeg', 0.86));
    if (blob.size > 4_000_000) throw new Error('사진이 너무 커요. 더 작은 사진을 선택해 주세요.');
    return { file: new File([blob], 'travel-photo.jpg', { type: 'image/jpeg' }), ...(gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude) ? { gps } : {}) };
  } finally { image.close(); }
}
