import { formatShortDateTime } from './date';
import type { PersonalNotice, Profile } from '../types';

/**
 * 개별 기사 공지 (1:1 개인 공지 + 읽음 확인) 공용 순수 함수.
 * - 관리자 화면: 기사 검색 선택 · 제목 · 내용 → 발송, 보낸 목록(미확인/확인 완료 배지)
 * - 기사 화면: 내 것만 강조 배너로 표시 · '확인했어요' → read_at 기록
 * - 2026-12-31 구분 칩 제거: 구분은 항상 기본값 '개별 공지' 하나로 저장·표시한다.
 */

/** 구분 칩 없이 저장하는 기본 구분 (DB personal_notices.category 기본값과 동일) */
export const PERSONAL_NOTICE_DEFAULT_CATEGORY = '개별 공지';

/** 빈 값 → '개별 공지' 로 정규화한 저장용 구분 */
export function normalizePersonalCategory(category: string | null | undefined): string {
  const raw = (category ?? '').trim();
  if (!raw || raw === '기타') return PERSONAL_NOTICE_DEFAULT_CATEGORY;
  return raw;
}

/**
 * 로그인한 사람이 볼 수 있는 개별 공지만 남긴다 (RLS 앞의 2차 방어선).
 * - 관리자: 전체
 * - 기사: driver_id 가 본인 id 인 것만 (id 가 비어 있는 레거시 행은 이름까지 같을 때만)
 */
export function visiblePersonalNotices(
  list: PersonalNotice[] | null | undefined,
  profile: Pick<Profile, 'id' | 'name' | 'role'> | null | undefined,
): PersonalNotice[] {
  if (!Array.isArray(list)) return [];
  if (!profile) return [];
  if (profile.role === 'admin') return sortPersonalNotices(list);
  return sortPersonalNotices(
    list.filter(
      (item) =>
        item.driver_id === profile.id ||
        (!item.driver_id && Boolean(item.driver_name) && item.driver_name === profile.name),
    ),
  );
}

/** 최신 순 정렬 (created_at 내림차순) */
export function sortPersonalNotices(list: PersonalNotice[]): PersonalNotice[] {
  return [...list].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
}

export function unreadPersonalNotices(list: PersonalNotice[]): PersonalNotice[] {
  return list.filter((item) => !item.read_at);
}

export function readPersonalNotices(list: PersonalNotice[]): PersonalNotice[] {
  return list.filter((item) => Boolean(item.read_at));
}

/** 관리자 목록 배지 문구: '미확인' 또는 '확인 완료 · 12/31 21:50' */
export function personalNoticeReadLabel(notice: Pick<PersonalNotice, 'read_at'>): string {
  if (!notice.read_at) return '미확인';
  const when = formatShortDateTime(notice.read_at);
  return when ? `확인 완료 · ${when}` : '확인 완료';
}

/** 관리자 목록 보낸 시각 문구: '12/31 21:50' */
export function personalNoticeSentLabel(notice: Pick<PersonalNotice, 'created_at'>): string {
  return formatShortDateTime(notice.created_at);
}

/** 발송 입력 검증 (관리자 화면). 문제가 없으면 null */
export function validatePersonalNoticeInput(input: {
  driver_id?: string;
  driver_name?: string;
  title?: string;
  body?: string;
}): string | null {
  if (!input.driver_id || !input.driver_name) return '개별 공지를 받을 기사를 선택해 주세요.';
  if (!input.title || !input.title.trim()) return '제목을 입력해 주세요.';
  if (!input.body || !input.body.trim()) return '내용을 입력해 주세요.';
  return null;
}

/** 푸시 알림 제목 문구 (Edge Function personal-notice-push 와 동일 규칙: 항상 '개별 공지') */
export function personalNoticePushTitle(_category?: string | null): string {
  return PERSONAL_NOTICE_DEFAULT_CATEGORY;
}
