/** Google Maps' public embed/share view with Korean UI and supported Korean labels. */
export function koreanMapEmbedUrl(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('지도 위치를 확인해 주세요.');
  return `https://www.google.com/maps?${new URLSearchParams({ q: `${lat},${lng}`, hl: 'ko', z: '14', output: 'embed' })}`;
}
export function koreanMapSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query, hl: 'ko' })}`;
}
