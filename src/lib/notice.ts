/** 공지 표시 내용: 내용(body) 우선, 내용이 비어 있으면 기존 제목(title)으로 안전 호환 */
export function noticeContent(notice: { title?: string | null; body?: string | null }): string {
  const body = (notice.body ?? '').trim();
  if (body) return body;
  return (notice.title ?? '').trim();
}
