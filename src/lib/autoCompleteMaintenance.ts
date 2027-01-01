import type { DayRowInput, DispatchDay, MaintenanceRequest } from '../types';
import { shortLabel } from './date';
import { normalizeCar } from './directSwap';

/**
 * 익일 정상 배차 확인 → 정비 자동 완료 (2027-01-02 추가 · sw v40)
 *
 * 관리자가 D일 배차표를 새로 저장/확정 반영할 때 그 배차표(targetDate = D)를 기준으로,
 * *이전 날짜(m.date < D)* 에 잡혔던 진행 중 정비·대차 건이 D일 배차표에 **정상 운행 차량**으로
 * 돌아와 있으면 관리자 확인 없이 자동으로 완료 처리한다.
 *
 * 🚨 오발송 방지 가드
 * - 이 함수는 **배차표 저장 직후에만** 호출한다(페이지 로드 시 호출 금지).
 *   시드/DB의 옛 다음날 배차표에는 수리 중인 원차가 그대로 들어 있을 수 있기 때문이다.
 * - 대상 배차표는 방금 저장한 날짜(targetDate) 하나뿐이며, 아래 6가지를 모두 만족해야 한다.
 *   1) m.status !== '완료'
 *   2) m.date < targetDate
 *   3) targetDate 배차표의 오전/오후 정상 운행 행(row.car)에 m.car 가 있음
 *   4) targetDate 의 reserveOffDuty(정비휴차·예비휴차)에 m.car 가 없음
 *   5) targetDate 에 m.car 를 원차로 하는 대차·또는 m.car 를 대차 차량(replace_car)으로 쓰는
 *      활성 정비/직접대차 건이 없음 (다음날에도 여전히 대차 중이면 완료 아님)
 *   6) targetDate 의 노선 메모·행 메모에 정비휴차·휴차·점검·입고 표시가 없음
 */

/** 배차표 메모·행 메모에서 '아직 정비/휴차 중'을 뜻하는 표시 */
const OFF_MARKER = /정비휴차|휴차|점검|입고/;

export interface AutoCompleteOptions {
  /** 방금 저장한 사진 판독 행 (행 메모의 정비휴차·점검 표시 확인용) */
  rows?: DayRowInput[];
}

function carKey(value: unknown): string {
  const normalized = normalizeCar(String(value ?? ''));
  const digits = normalized.replace(/[^0-9]/g, '');
  if (!digits) return normalized.replace(/\s+/g, '');
  // '경기70바4585' 처럼 지역·한글 문자가 붙어도 끝 4자리 차량번호로 비교한다.
  const carNo = digits.length > 4 ? digits.slice(-4) : digits;
  return `${carNo}호`;
}

function sameMaintenance(a: MaintenanceRequest, b: MaintenanceRequest): boolean {
  if (a === b) return true;
  return Boolean(a.id && b.id && a.id === b.id);
}

/** 그 날짜 배차표(전 노선)에서 정상 운행(오전·오후) 차량과 정비휴차 차량을 모은다 */
function collectDayCars(day: DispatchDay): { running: Set<string>; offDuty: Set<string>; notes: string[] } {
  const running = new Set<string>();
  const offDuty = new Set<string>();
  const notes: string[] = [];
  Object.values(day.routes ?? {}).forEach((rd) => {
    if (!rd) return;
    (rd.notes ?? []).forEach((note) => {
      const text = String(note ?? '').trim();
      if (text) notes.push(text);
    });
    (rd.reserveOffDuty ?? []).forEach((car) => {
      const key = carKey(car);
      if (key) offDuty.add(key);
    });
    (['오전', '오후'] as const).forEach((shift) => {
      rd.shifts?.[shift]?.rows?.forEach((row) => {
        const key = carKey(row.car);
        if (key) running.add(key);
      });
    });
  });
  return { running, offDuty, notes };
}

/**
 * targetDate 배차표를 기준으로 자동 완료할 정비·대차 건을 찾는다. (순수 함수)
 * @param maintenanceList 관리자 정비 목록 (전체)
 * @param dispatchDay 방금 저장한 targetDate 의 배차표 (DispatchDay)
 * @param targetDate 저장한 배차 날짜 YYYY-MM-DD
 * @param options.rows 방금 저장한 사진 판독 행(행 메모 확인용, 선택)
 */
export function findAutoCompleteCandidates(
  maintenanceList: MaintenanceRequest[],
  dispatchDay: DispatchDay | null | undefined,
  targetDate: string,
  options: AutoCompleteOptions = {},
): MaintenanceRequest[] {
  if (!dispatchDay || !targetDate) return [];
  const list = Array.isArray(maintenanceList) ? maintenanceList : [];
  const rows = Array.isArray(options.rows) ? options.rows : [];
  const { running, offDuty, notes } = collectDayCars(dispatchDay);
  const dateHasOffMarker = notes.some((note) => OFF_MARKER.test(note));
  const active = list.filter((m) => m && m.status !== '완료');

  return active.filter((m) => {
    // 1) 아직 진행 중인 건만
    if (m.status === '완료') return false;
    const car = carKey(m.car);
    if (!car) return false;
    // 2) 정비 발생일보다 이후 날짜 배차표만 (같은 날·이후 날짜 정비 건은 제외)
    if (!m.date || m.date >= targetDate) return false;
    // 3) targetDate 배차표의 오전·오후 정상 운행 행에 원차가 있어야 함
    if (!running.has(car)) return false;
    // 4) 정비휴차·예비휴차(reserveOffDuty)에 있으면 제외
    if (offDuty.has(car)) return false;
    // 5) targetDate 에 여전히 대차 중인 건이 있으면 제외
    //    - 다른 활성 건이 m.car 를 대차 차량(replace_car)으로 쓰는 중
    //    - targetDate 에 원차가 m.car 인 직접 대차가 등록돼 있음
    const stillSwapped = active.some((other) => {
      if (sameMaintenance(other, m)) return false;
      if (carKey(other.replace_car) === car) return true;
      if (other.direct === true && other.date === targetDate && carKey(other.car) === car) return true;
      return false;
    });
    if (stillSwapped) return false;
    // 6) 그 날짜 노선 메모·운행 행 메모에 정비휴차·휴차·점검·입고 표시가 없어야 함
    if (dateHasOffMarker) return false;
    const rowHasOffMarker = rows.some(
      (row) =>
        (row.shift === '오전' || row.shift === '오후') &&
        carKey(row.car) === car &&
        OFF_MARKER.test(String(row.note ?? '')),
    );
    if (rowHasOffMarker) return false;
    return true;
  });
}

/** 자동 완료 메모 문구: '{M/D} 배차표 정상 배차 확인 · 자동 완료' */
export function autoCompleteNoteSuffix(targetDate: string): string {
  return `${shortLabel(targetDate)} 배차표 정상 배차 확인 · 자동 완료`;
}

/**
 * 관리자 완료 메모(admin_note)에 자동 완료 문구를 붙인다.
 * - 기존 메모가 있으면 줄바꿈으로 보존하고 뒤에 붙인다.
 * - 이미 같은 문구가 있으면 중복으로 붙이지 않는다.
 */
export function buildAutoCompleteAdminNote(existing: string | null | undefined, targetDate: string): string {
  const suffix = autoCompleteNoteSuffix(targetDate);
  const prev = String(existing ?? '').trim();
  if (!prev) return suffix;
  if (prev.split('\n').some((line) => line.trim() === suffix)) return prev;
  return `${prev}\n${suffix}`;
}

/** 관리자 토스트 문구: '{M/D} 정상 배차 확인 · {count}건 자동 완료 알림 발송했어요.' */
export function autoCompleteToast(targetDate: string, count: number): string {
  return `${shortLabel(targetDate)} 정상 배차 확인 · ${count}건 자동 완료 알림 발송했어요.`;
}
