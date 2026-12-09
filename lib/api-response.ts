export class ApiResponseError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
    this.name = 'ApiResponseError';
  }
}

/** Read only successful JSON API data; platform/proxy HTML must never reach JSON.parse. */
export async function readApiResponse(response: Response, action = '요청'): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';
  const jsonContent = /(?:application\/json|[\w.+-]+\/[\w.+-]+\+json)(?:\s*;|$)/i.test(contentType);
  const statusMessage = () => {
    if (response.status === 413) return '전송 용량이 서버 제한을 넘었습니다. 더 작은 사진으로 다시 시도해 주세요.';
    if (response.status === 429) return '요청이 많아 잠시 제한되었습니다. 잠시 후 다시 시도해 주세요.';
    if ([408, 504].includes(response.status)) return '서버 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.';
    if ([401, 403].includes(response.status)) return '요청 접근이 차단되었습니다. 새로고침 후 다시 시도해 주세요.';
    if (response.status === 404) return '기능 주소를 찾지 못했습니다. 새로고침 후 다시 시도해 주세요.';
    if (response.status >= 500) return '서버에서 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    return '서버가 올바른 데이터를 반환하지 않았습니다. 새로고침 후 다시 시도해 주세요.';
  };
  if (!jsonContent) throw new ApiResponseError(response.status, `${action}: ${statusMessage()}`);
  let data: unknown;
  try { data = await response.json(); }
  catch { throw new ApiResponseError(response.status, `${action}: ${statusMessage()}`); }
  if (!response.ok) {
    const error = data && typeof data === 'object' && 'error' in data ? (data as { error: unknown }).error : undefined;
    const message = typeof error === 'string' && error.trim() && !/<(?:!doctype|html|script|body)\b/i.test(error) ? error.slice(0, 500) : statusMessage();
    const code = data && typeof data === 'object' && 'code' in data && typeof data.code === 'string' && /^[a-z0-9_]{1,80}$/.test(data.code) ? data.code : undefined;
    throw new ApiResponseError(response.status, `${action}: ${message}`, code);
  }
  return data;
}
