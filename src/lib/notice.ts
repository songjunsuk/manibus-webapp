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

/** 홈 상단 중요 공지 요약 바에 쓸 카테고리 키워드 */
export const IMPORTANT_NOTICE_KEYWORDS = ['안전', '중요', '긴급'];

/** 중요 공지인지 (카테고리·제목에 안전·중요·긴급 포함) */
export function isImportantNotice(notice: { category?: string | null; title?: string | null }): boolean {
  const text = `${notice.category ?? ''} ${notice.title ?? ''}`;
  return IMPORTANT_NOTICE_KEYWORDS.some((keyword) => text.includes(keyword));
}

/**
 * 홈 요약 바에 보여 줄 대표 공지 1건.
 * - 가장 최신 '안전/중요/긴급' 공지 → 없으면 가장 최신 공지.
 * - 최신순은 created_at(있으면) 기준, 없으면 목록 순서(맨 앞이 최신)를 따른다.
 */
export function pickImportantNotice<
  T extends { category?: string | null; title?: string | null; created_at?: string | null },
>(notices: T[]): T | null {
  if (!notices || notices.length === 0) return null;
  const important = notices.filter((n) => isImportantNotice(n));
  const pool = important.length > 0 ? important : notices;
  return pool.reduce((best, cur) => {
    const bestAt = Date.parse(best.created_at ?? '');
    const curAt = Date.parse(cur.created_at ?? '');
    if (Number.isNaN(curAt)) return best;
    if (Number.isNaN(bestAt)) return cur;
    return curAt > bestAt ? cur : best;
  });
}

/**
 * 공지 요점 1~2줄 요약.
 * - summary(관리자가 정리한 요점)가 있으면 그대로 쓴다.
 * - 없으면 본문 첫 줄을 공백 정리·기호 제거 후 maxLen(기본 60자) 이내로 축약한다.
 */
export function noticeSummary(
  notice: { title?: string | null; body?: string | null; summary?: string | null },
  maxLen = 60,
): string {
  const explicit = (notice.summary ?? '').replace(/\s+/g, ' ').trim();
  if (explicit) return explicit;
  const content = noticeContent(notice).replace(/\r/g, '');
  const lines = content
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const first = (lines[0] ?? '')
    .replace(/^[※·•\-–]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (first.length <= maxLen) return first;
  const cut = first.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxLen / 2 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}
