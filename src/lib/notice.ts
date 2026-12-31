/** 공지 표시 내용: 내용(body) 우선, 내용이 비어 있으면 기존 제목(title)으로 안전 호환 */
export function noticeContent(notice: { title?: string | null; body?: string | null }): string {
  const body = (notice.body ?? '').trim();
  if (body) return body;
  return (notice.title ?? '').trim();
}

/** 공지 아래 작은 줄: 구분(category)이 있으면 '안전/공지 · 12/31' 처럼 날짜와 함께 보여 준다 */
export function noticeMeta(notice: { date?: string | null; category?: string | null }): string {
  const date = (notice.date ?? '').trim();
  const category = (notice.category ?? '').trim();
  if (category && date) return `${category} · ${date}`;
  return category || date;
}
