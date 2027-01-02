import type { DispatchDay } from '../types';
import { getHoliday } from './holidays';
import { dateKeyToUtcDay } from './offCycle';
import type { RosterOverrideMap, RosterStatus } from './rosterOverrides';

/**
 * 마니버스 4개 노선 `예상 근무·순번·휴무` — 아직 배차표가 올라오지 않은 날짜용 순수 계산 모듈.
 * (2027-01-02 9500번 v42 추가 → 2027-01-02 1000·1500·1400번 v43 확대 → v44 관리자 기사별 편성 오버라이드 반영 · DB 쓰기 0건 · 순수 함수만)
 *
 * 규칙은 `work/dispatch-pattern-2m/`(9500, 65일)와 `work/dispatch-pattern-other-routes/`(1000·1400·1500, 65일)
 * 실측(2026-11-01~2027-01-04)에서 검증한 값이다.
 *
 * 1) 평일 순환링 — 9500: 13대 +4칸 / 1000: 14대 +9칸 / 1500: 15대 +11칸 / 1400: 15대 +11칸
 *    기준일 2027-01-04(월) 링을 날짜가 하루 지날 때마다 `ringStep`칸씩 왼쪽으로 굴린다.
 *    V(D)[i] = BASE[(i + ringStep × (D − 2027-01-04)) mod N]
 *    · 1000번만 2026-12-24 이전 구간에 −1칸 보정이 있다(12/23→12/24 하루 +10칸 예외, 그 뒤는 +9칸).
 *    · 1400번은 2026-11-17 링 재편 이후 기준 링이다(11/17~1/4 49일 검증).
 *    정비·검사로 차가 빠지면 예비차가 같은 순번 자리에 들어올 뿐 순번 번호는 변하지 않는다.
 *    (1000번 실측 44/44 = 100%, 1500번 44/44 = 100%, 1400번 예비차·4752↔4732 슬롯 대체 포함 482/495 = 97.4%)
 *
 * 2) 3근 1휴 4일 주기 휴무 조 — 기준일 2026-11-01(일), 네 노선 공통
 *    (D − 2026-11-01) % 4 === 조 번호 인 날이 그 조의 휴무일.
 *    고정 기사는 차량 1대(오전/오후 2명 짝)에 붙어 있고, 휴무일에는 대체(SP) 기사가 같은 차·같은 순번에 들어간다.
 *
 * 3) 주말·공휴일 감차 압축 — 그날 휴무 조 차량 중 `WEEKEND_CUT_CARS`를 빼고 남은 차량을 순환링 순서대로 1~M번으로 압축.
 *    · 9500: 3대 감차(조2만 4대 중 4559·4566·4574 감차, 4721은 운행 → 기사는 정기 휴무 + `운행 가능`)
 *    · 1000: 2대 감차 — 조가 3~4대라 조마다 자주 빠지는 2대를 고정 감차하고, 남은 조 차량 기사는 `운행 가능`
 *    · 1500: 3대 감차 — 조1(3대)은 전부 감차, 조 4대 그룹은 3대 감차하고 남은 1대 차량 기사는 `운행 가능`
 *    · 1400: 4대 감차 — 4짝 조는 그 조 전부 감차, 3짝 조(조3)는 그 조 3대만 빼고 12대 순서로 계산(실제 11대와 ±1칸)
 *    과거 주말·공휴일 백테스트는 `scripts/test-dispatch-forecast.mjs` 참조.
 *
 * 4) 개인별 오전/오후 8일 주기 — `3일 근무 → 1일 휴무 → 3일 근무 → 1일 휴무`
 *    휴무 다음 날부터 3일은 firstShift, 그 다음 휴무 뒤 3일은 반대 근무.
 *    각 기사의 위상은 실측 배차의 오전/오후/휴무와 맞춘 값이다.
 *
 * 5) 노선별 명단
 *    · 9500번: 고정 기사 26명 (13대 × 2)
 *    · 1000번: 고정 기사 28명 (14대 × 2)
 *    · 1500번: 예상 계산 29명 (4599 이창원 1명 차 — 박세영은 `ROSTER_ONLY_FIXED_DRIVERS`)
 *    · 1400번: 예상 계산 19명 (2026-11-17~2027-01-04 49일 재검증에서 8일 사이클 적합도 ≥85%)
 *      (대차·편성 변동으로 fit <85%인 11명은 `ROSTER_ONLY_FIXED_DRIVERS`)
 *
 * 5-1) 고정 편성 명부 114명 (v48 · 2027-01-02)
 *    · 2027-01-01~04 밴드 승무지시서 `성명`/`고정 근무자 휴무` 흰색 칸 = 고정 기사(114명: 1000 28 · 1400 30 · 1500 30 · 9500 26)
 *    · `성명`/`SP 근무자 휴무` 연초록 칸 = SP 기사(36명) → SP 는 profiles 150명 − 고정 114명으로 정확히 떨어진다.
 *    · 예상 계산 가능 102명(`FIXED_*_DRIVERS`) + 명부 전용 12명(`ROSTER_ONLY_FIXED_DRIVERS`: 1400번 11명 + 1500번 박세영)
 *      → 명부 전용 12명은 편성 관리의 노선·고정 상태·차량·휴무조·첫 근무에만 쓰고 예상 근무는 null(추측하지 않음).
 *
 * 6) 관리자 기사별 편성 오버라이드 (v44 · `RosterOverrideMap`, 선택 인자)
 *    · 오버라이드가 없으면(0행) 위 기본 편성과 100% 동일하게 동작한다.
 *    · 상태가 `퇴사`·`예비` 인 기사는 null (예상 근무·순번 캘린더에서 제외).
 *    · `고정` 이면 노선·고정 차량·휴무조·첫 근무를 기본값 위에 덮어써 예상 배차를 계산한다.
 *
 * 등록되지 않은 기사(예비/비고정 SP 풀 · 타 노선)는 null 을 돌려주어 기존 동작을 유지한다.
 */

export type ForecastShift = '오전' | '오후';
export type ForecastDayType = 'weekday' | 'weekend' | 'holiday';
export type ForecastCertainty = 'exact' | 'pm1';
export type ForecastRoute = '9500번' | '1000번' | '1400번' | '1500번';

/** 기존 9500번 단일 노선 상수 (호환 유지) */
export const FORECAST_ROUTE: ForecastRoute = '9500번';

/** 예상 계산을 지원하는 노선 (중복 이름 안전 조회 순서) */
export const FORECAST_ROUTES: readonly ForecastRoute[] = ['1000번', '1400번', '1500번', '9500번'];

/** 평일 순환링 기준일 (이 날 링이 BASE 그대로 1번 자리에 들어간다) — 네 노선 공통 */
export const RING_ANCHOR_DATE = '2027-01-04';

/** 3근 1휴 4일 주기 기준일 — 네 노선 공통 */
export const CYCLE_ANCHOR_DATE = '2026-11-01';

/** 2027-01-04(월) 기준 9500번 13대 순환링 (가상순번 1~13) */
export const BASE_RING_9500: readonly string[] = [
  '4602', '4536', '4566', '4603', '4516', '4574', '4591', '4585', '4559', '4707', '4590', '4721', '4541',
];

/** 2027-01-04(월) 기준 1000번 14대 순환링 (+9칸/일 · 2026-12-24 이전은 −1칸 보정) */
export const BASE_RING_1000: readonly string[] = [
  '4595', '4601', '4548', '1439', '4515', '4589', '4784', '4587', '4609', '4569', '4527', '4579', '4502', '4578',
];

/** 1000번 2026-12-24 이전 구간 −1칸 보정 기준일 (12/23→12/24 하루 +10칸 예외) */
export const RING_1000_LEGACY_BEFORE = '2026-12-24';

/** 2027-01-04(월) 기준 1500번 15대 순환링 (+11칸/일) */
export const BASE_RING_1500: readonly string[] = [
  '4575', '4558', '4709', '4518', '4517', '4614', '4708', '4565', '1674', '1673', '4586', '4570', '4599', '4540', '4576',
];

/** 2027-01-04(월) 기준 1400번 15대 순환링 (+11칸/일 · 2026-11-17 링 재편 이후) */
export const BASE_RING_1400: readonly string[] = [
  '4719', '4758', '4740', '4547', '4738', '4561', '4744', '4726', '4759', '4742', '1677', '4743', '4732', '1694', '4718',
];

/** 휴무 조별 차량 (그 날 (D − 2026-11-01) % 4 === 조 번호 인 날이 휴무) — 9500번 */
export const OFF_GROUP_CARS_9500: Record<number, readonly string[]> = {
  0: ['4585', '4602', '4603'],
  1: ['4516', '4536', '4590'],
  2: ['4559', '4566', '4574', '4721'],
  3: ['4541', '4591', '4707'],
};

/**
 * 9500번 주말·공휴일 감차 3대. 조 2만 4대라 4559·4566·4574 3대를 감차하고 4721호는 계속 운행한다.
 * (12/25 성탄절·1/2 토요일 실측 동일)
 */
export const WEEKEND_CUT_CARS_9500: Record<number, readonly string[]> = {
  0: ['4585', '4602', '4603'],
  1: ['4516', '4536', '4590'],
  2: ['4559', '4566', '4574'],
  3: ['4541', '4591', '4707'],
};

/** 1000번 휴무 조별 차량 (조 0·1 = 4대, 조 2·3 = 3대) */
export const OFF_GROUP_CARS_1000: Record<number, readonly string[]> = {
  0: ['4569', '4578', '4589', '4601'],
  1: ['4527', '4548', '4595', '4784'],
  2: ['1439', '4579', '4587'],
  3: ['4502', '4515', '4609'],
};

/**
 * 1000번 주말·공휴일 감차 2대 (14 → 12대).
 * 21일 백테스트에서 조마다 자주 빠지는 2대를 고정했다. 3대 조(조2)는 1대가 남아 그 차 기사는 정기 휴무 + `운행 가능`.
 */
export const WEEKEND_CUT_CARS_1000: Record<number, readonly string[]> = {
  0: ['4589', '4601'],
  1: ['4527', '4784'],
  2: ['4579', '1439'],
  3: ['4502', '4609'],
};

/** 1500번 휴무 조별 차량 (조 1 = 3대, 나머지 = 4대) */
export const OFF_GROUP_CARS_1500: Record<number, readonly string[]> = {
  0: ['1674', '4518', '4576', '4614'],
  1: ['1673', '4517', '4575'],
  2: ['4558', '4586', '4599', '4708'],
  3: ['4540', '4565', '4570', '4709'],
};

/**
 * 1500번 주말·공휴일 감차 3대 (15 → 12대).
 * 조1(3대)은 전부 감차, 4대 조는 자주 빠지는 3대를 감차하고 남은 1대(1674·4708·4570) 기사는 정기 휴무 + `운행 가능`.
 */
export const WEEKEND_CUT_CARS_1500: Record<number, readonly string[]> = {
  0: ['4518', '4576', '4614'],
  1: ['1673', '4517', '4575'],
  2: ['4558', '4586', '4599'],
  3: ['4540', '4565', '4709'],
};

/** 1400번 휴무 조별 차량 (조 3 = 3대, 나머지 = 4대) */
export const OFF_GROUP_CARS_1400: Record<number, readonly string[]> = {
  0: ['4561', '4740', '4759', '4732'],
  1: ['1694', '4719', '4738', '4743'],
  2: ['1677', '4718', '4726', '4758'],
  3: ['4547', '4742', '4744'],
};

/**
 * 1400번 주말·공휴일 감차 (15 → 11대).
 * 4짝 조는 그 조 전부 감차하고, 3짝 조(조3)는 그 조 3대만 빼고 12대 순서로 계산한다
 * (실제 11대와는 ±1칸 — 그날 다른 조에서 1대가 더 빠지는데 어느 차인지는 날마다 달라 고정하지 않는다).
 */
export const WEEKEND_CUT_CARS_1400: Record<number, readonly string[]> = {
  0: ['4561', '4740', '4759', '4732'],
  1: ['1694', '4719', '4738', '4743'],
  2: ['1677', '4718', '4726', '4758'],
  3: ['4547', '4742', '4744'],
};

export interface FixedForecastDriver {
  car: string;
  /** 휴무 조 (0~3). (D − 2026-11-01) % 4 === group 인 날이 휴무 */
  group: number;
  /** 휴무 다음 날부터 3일 동안의 근무(오전/오후) */
  firstShift: ForecastShift;
}

/** @deprecated 명칭 호환용 — FixedForecastDriver 와 같다 */
export type Fixed9500Driver = FixedForecastDriver;

/** 9500번 고정 기사 26명 (차량 13대 × 오전/오후) */
export const FIXED_9500_DRIVERS: Record<string, FixedForecastDriver> = {
  // 조 0 — 4585(석성근·권현태) · 4602(최영현·김대행) · 4603(이수용·배정민)
  석성근: { car: '4585', group: 0, firstShift: '오전' },
  권현태: { car: '4585', group: 0, firstShift: '오후' },
  최영현: { car: '4602', group: 0, firstShift: '오전' },
  김대행: { car: '4602', group: 0, firstShift: '오후' },
  이수용: { car: '4603', group: 0, firstShift: '오전' },
  배정민: { car: '4603', group: 0, firstShift: '오후' },
  // 조 1 — 4516(최준영·조큰빛) · 4536(정진승·신윤환) · 4590(이성은·오경화)
  최준영: { car: '4516', group: 1, firstShift: '오후' },
  조큰빛: { car: '4516', group: 1, firstShift: '오전' },
  정진승: { car: '4536', group: 1, firstShift: '오후' },
  신윤환: { car: '4536', group: 1, firstShift: '오전' },
  이성은: { car: '4590', group: 1, firstShift: '오후' },
  오경화: { car: '4590', group: 1, firstShift: '오전' },
  // 조 2 — 4559(송준석·전진호) · 4566(김철·박국관) · 4574(최남규·김승범) · 4721(김석봉·나경채)
  송준석: { car: '4559', group: 2, firstShift: '오전' },
  전진호: { car: '4559', group: 2, firstShift: '오후' },
  김철: { car: '4566', group: 2, firstShift: '오후' },
  박국관: { car: '4566', group: 2, firstShift: '오전' },
  최남규: { car: '4574', group: 2, firstShift: '오후' },
  김승범: { car: '4574', group: 2, firstShift: '오전' },
  김석봉: { car: '4721', group: 2, firstShift: '오후' },
  나경채: { car: '4721', group: 2, firstShift: '오전' },
  // 조 3 — 4541(유희도·오현준) · 4591(고해창·김성화) · 4707(정기만·신원호)
  유희도: { car: '4541', group: 3, firstShift: '오후' },
  오현준: { car: '4541', group: 3, firstShift: '오전' },
  고해창: { car: '4591', group: 3, firstShift: '오후' },
  김성화: { car: '4591', group: 3, firstShift: '오전' },
  정기만: { car: '4707', group: 3, firstShift: '오후' },
  신원호: { car: '4707', group: 3, firstShift: '오전' },
};

/** 1000번 고정 기사 28명 (차량 14대 × 오전/오후 · 65일 실측 위상) */
export const FIXED_1000_DRIVERS: Record<string, FixedForecastDriver> = {
  // 조 0 — 4569(유정호·이상호) · 4578(고지한·심서준) · 4589(한상천·정상오) · 4601(최요셉·윤경상)
  유정호: { car: '4569', group: 0, firstShift: '오전' },
  이상호: { car: '4569', group: 0, firstShift: '오후' },
  고지한: { car: '4578', group: 0, firstShift: '오전' },
  심서준: { car: '4578', group: 0, firstShift: '오후' },
  한상천: { car: '4589', group: 0, firstShift: '오전' },
  정상오: { car: '4589', group: 0, firstShift: '오후' },
  최요셉: { car: '4601', group: 0, firstShift: '오전' },
  윤경상: { car: '4601', group: 0, firstShift: '오후' },
  // 조 1 — 4527(이정제·김교일) · 4548(박기현·임병수) · 4595(박철성·이광헌) · 4784(강신천·임성호)
  이정제: { car: '4527', group: 1, firstShift: '오전' },
  김교일: { car: '4527', group: 1, firstShift: '오후' },
  박기현: { car: '4548', group: 1, firstShift: '오후' },
  임병수: { car: '4548', group: 1, firstShift: '오전' },
  박철성: { car: '4595', group: 1, firstShift: '오전' },
  이광헌: { car: '4595', group: 1, firstShift: '오후' },
  강신천: { car: '4784', group: 1, firstShift: '오후' },
  임성호: { car: '4784', group: 1, firstShift: '오전' },
  // 조 2 — 1439(이창수·김덕권) · 4579(최재의·김준영) · 4587(유영옥·김기원)
  이창수: { car: '1439', group: 2, firstShift: '오후' },
  김덕권: { car: '1439', group: 2, firstShift: '오전' },
  최재의: { car: '4579', group: 2, firstShift: '오후' },
  김준영: { car: '4579', group: 2, firstShift: '오전' },
  유영옥: { car: '4587', group: 2, firstShift: '오전' },
  김기원: { car: '4587', group: 2, firstShift: '오후' },
  // 조 3 — 4502(이영인·김현태) · 4515(이흥희·유선태) · 4609(한영익·김우섭)
  이영인: { car: '4502', group: 3, firstShift: '오후' },
  김현태: { car: '4502', group: 3, firstShift: '오전' },
  이흥희: { car: '4515', group: 3, firstShift: '오전' },
  유선태: { car: '4515', group: 3, firstShift: '오후' },
  한영익: { car: '4609', group: 3, firstShift: '오후' },
  김우섭: { car: '4609', group: 3, firstShift: '오전' },
};

/**
 * 1500번 예상 계산 대상 고정 기사 29명 (15대 × 2 − 박세영).
 * 박세영은 2026-12-17 이후 배차표에 없어 예상 계산에서 빼 두었다(예상 null — 장기 휴무).
 * 1월 고정승무원 명부(4599호 · 조2 · 첫 근무 오전)에는 `ROSTER_ONLY_FIXED_DRIVERS` 로 넣어 편성 관리에는 고정으로 보인다. (v48)
 * 이종운(11/30경~)·이지윤(11/21~)은 합류 이후 최근 4주 실측(적합도 92.9%·96.4%) 기준 위상이다.
 */
export const FIXED_1500_DRIVERS: Record<string, FixedForecastDriver> = {
  // 조 0 — 1674(구재훈·백승련) · 4518(옥현우·김남수) · 4576(윤병우·신대환) · 4614(이광희·김재우)
  구재훈: { car: '1674', group: 0, firstShift: '오전' },
  백승련: { car: '1674', group: 0, firstShift: '오후' },
  옥현우: { car: '4518', group: 0, firstShift: '오후' },
  김남수: { car: '4518', group: 0, firstShift: '오전' },
  윤병우: { car: '4576', group: 0, firstShift: '오전' },
  신대환: { car: '4576', group: 0, firstShift: '오후' },
  이광희: { car: '4614', group: 0, firstShift: '오전' },
  김재우: { car: '4614', group: 0, firstShift: '오후' },
  // 조 1 — 1673(박희철·강대철) · 4517(차익민·정진용) · 4575(최명배·정연수)
  박희철: { car: '1673', group: 1, firstShift: '오전' },
  강대철: { car: '1673', group: 1, firstShift: '오후' },
  차익민: { car: '4517', group: 1, firstShift: '오후' },
  정진용: { car: '4517', group: 1, firstShift: '오전' },
  최명배: { car: '4575', group: 1, firstShift: '오전' },
  정연수: { car: '4575', group: 1, firstShift: '오후' },
  // 조 2 — 4558(김희화·박희형) · 4586(김지현·이종운) · 4599(이창원) · 4708(정영석·이지윤)
  김희화: { car: '4558', group: 2, firstShift: '오전' },
  박희형: { car: '4558', group: 2, firstShift: '오후' },
  김지현: { car: '4586', group: 2, firstShift: '오후' },
  이종운: { car: '4586', group: 2, firstShift: '오전' },
  이창원: { car: '4599', group: 2, firstShift: '오후' },
  정영석: { car: '4708', group: 2, firstShift: '오후' },
  이지윤: { car: '4708', group: 2, firstShift: '오전' },
  // 조 3 — 4540(김석주·박철희) · 4565(김형수·이현우) · 4570(박준혁·박은영) · 4709(조병배·문명열)
  김석주: { car: '4540', group: 3, firstShift: '오후' },
  박철희: { car: '4540', group: 3, firstShift: '오전' },
  김형수: { car: '4565', group: 3, firstShift: '오전' },
  이현우: { car: '4565', group: 3, firstShift: '오후' },
  박준혁: { car: '4570', group: 3, firstShift: '오후' },
  박은영: { car: '4570', group: 3, firstShift: '오전' },
  조병배: { car: '4709', group: 3, firstShift: '오후' },
  문명열: { car: '4709', group: 3, firstShift: '오전' },
};

/**
 * 1400번 예상 계산 대상 고정 기사 19명 — 2026-11-17~2027-01-04 (49일) 재검증에서
 * 3근 1휴 4일 주기 + 8일 오전/오후 위상 적합도 ≥85% 이고 1/1~1/4 실제 배차와 맞는 기사만.
 * 제외 11명(fit <85% · 대차/편성 변동): 이용석·손혜연·김병두·최민혁·이우관·이건희·박수성·유송현·조용길·강부근·이준표
 * → 이 11명도 1/1~1/4 배차표 흰색 칸(고정)과 1월 고정승무원 명부로 고정 기사가 확인되어 `ROSTER_ONLY_FIXED_DRIVERS` 에 넣었다(편성 관리에는 1400번 고정으로 표시 · 예상은 null 유지). (v48)
 */
export const FIXED_1400_DRIVERS: Record<string, FixedForecastDriver> = {
  // 조 0 — 4561(조한규·우근제) · 4740(홍순헌) · 4759(김영석) · 4732(제외)
  조한규: { car: '4561', group: 0, firstShift: '오전' },
  우근제: { car: '4561', group: 0, firstShift: '오후' },
  홍순헌: { car: '4740', group: 0, firstShift: '오후' },
  김영석: { car: '4759', group: 0, firstShift: '오전' },
  // 조 1 — 1694(김대환) · 4719(김영기·김필균) · 4738(이후기) · 4743(한승연)
  김대환: { car: '1694', group: 1, firstShift: '오후' },
  김영기: { car: '4719', group: 1, firstShift: '오전' },
  김필균: { car: '4719', group: 1, firstShift: '오후' },
  이후기: { car: '4738', group: 1, firstShift: '오후' },
  한승연: { car: '4743', group: 1, firstShift: '오전' },
  // 조 2 — 1677(추교안·이창근) · 4718(제외) · 4726(문건우) · 4758(권오화·정선우)
  추교안: { car: '1677', group: 2, firstShift: '오후' },
  이창근: { car: '1677', group: 2, firstShift: '오전' },
  문건우: { car: '4726', group: 2, firstShift: '오전' },
  권오화: { car: '4758', group: 2, firstShift: '오전' },
  정선우: { car: '4758', group: 2, firstShift: '오후' },
  // 조 3 — 4547(이세훈·우기종) · 4742(이시행·최석호) · 4744(김수원)
  이세훈: { car: '4547', group: 3, firstShift: '오후' },
  우기종: { car: '4547', group: 3, firstShift: '오전' },
  이시행: { car: '4742', group: 3, firstShift: '오후' },
  최석호: { car: '4742', group: 3, firstShift: '오전' },
  김수원: { car: '4744', group: 3, firstShift: '오전' },
};

/** 고정 편성 명부 전용 기사 — 노선 정보 포함 */
export interface RosterOnlyFixedDriver extends FixedForecastDriver {
  route: ForecastRoute;
}

/**
 * 고정 편성 명부 전용 12명 (2027-01-02 · sw v48)
 * — 2027-01-01~04 밴드 승무지시서 `성명` 흰색 칸과 `고정 근무자 휴무` 흰색 칸, `27년 01월 고정승무원 근무예정` 공지로
 *   고정 기사가 확인된 분들. 차량·휴무조·첫 근무는 1/1~1/4 실제 배차(오전/오후·차량)와 8일 주기로 100% 일치한다.
 * - 다만 1400번 11명은 2026-11-17 링 재편·4732/4752 공용 대차로 49일 적합도가 85%에 못 미쳤고,
 *   박세영은 장기 휴무로 배차표에 나오지 않아, 예상 근무(3근 1휴·순번)는 기존 기준대로 계산하지 않는다(null).
 * - 편성 관리(기사별 편성 관리)의 노선·고정 상태·차량·휴무조·첫 근무 표시에만 쓴다.
 */
export const ROSTER_ONLY_FIXED_DRIVERS: Record<string, RosterOnlyFixedDriver> = {
  // 1400번 — 조 0 · 4732(이우관·이건희) · 4740(유송현) · 4759(이준표)
  이우관: { route: '1400번', car: '4732', group: 0, firstShift: '오후' },
  이건희: { route: '1400번', car: '4732', group: 0, firstShift: '오전' },
  유송현: { route: '1400번', car: '4740', group: 0, firstShift: '오전' },
  이준표: { route: '1400번', car: '4759', group: 0, firstShift: '오후' },
  // 1400번 — 조 1 · 1694(이용석) · 4738(박수성) · 4743(조용길)
  이용석: { route: '1400번', car: '1694', group: 1, firstShift: '오전' },
  박수성: { route: '1400번', car: '4738', group: 1, firstShift: '오전' },
  조용길: { route: '1400번', car: '4743', group: 1, firstShift: '오후' },
  // 1400번 — 조 2 · 4718(손혜연·김병두) · 4726(최민혁)
  손혜연: { route: '1400번', car: '4718', group: 2, firstShift: '오전' },
  김병두: { route: '1400번', car: '4718', group: 2, firstShift: '오후' },
  최민혁: { route: '1400번', car: '4726', group: 2, firstShift: '오후' },
  // 1400번 — 조 3 · 4744(강부근)
  강부근: { route: '1400번', car: '4744', group: 3, firstShift: '오후' },
  // 1500번 — 조 2 · 4599(박세영 · 장기 휴무)
  박세영: { route: '1500번', car: '4599', group: 2, firstShift: '오전' },
};

interface ForecastRouteConfig {
  route: ForecastRoute;
  weekdayCars: number;
  weekendCars: number;
  ringStep: number;
  baseRing: readonly string[];
  /** 이 날짜 이전 구간에는 legacyShift 를 더한다 (1000번 전용) */
  legacyShiftBefore?: string;
  legacyShift?: number;
  offGroups: Record<number, readonly string[]>;
  weekendCutCars: Record<number, readonly string[]>;
  drivers: Record<string, FixedForecastDriver>;
}

/** 노선별 설정 — 모든 노선이 기준일 2027-01-04 링을 공유한다 */
export const FORECAST_ROUTE_CONFIGS: Record<ForecastRoute, ForecastRouteConfig> = {
  '9500번': {
    route: '9500번',
    weekdayCars: 13,
    weekendCars: 10,
    ringStep: 4,
    baseRing: BASE_RING_9500,
    offGroups: OFF_GROUP_CARS_9500,
    weekendCutCars: WEEKEND_CUT_CARS_9500,
    drivers: FIXED_9500_DRIVERS,
  },
  '1000번': {
    route: '1000번',
    weekdayCars: 14,
    weekendCars: 12,
    ringStep: 9,
    baseRing: BASE_RING_1000,
    legacyShiftBefore: RING_1000_LEGACY_BEFORE,
    legacyShift: -1,
    offGroups: OFF_GROUP_CARS_1000,
    weekendCutCars: WEEKEND_CUT_CARS_1000,
    drivers: FIXED_1000_DRIVERS,
  },
  '1500번': {
    route: '1500번',
    weekdayCars: 15,
    weekendCars: 12,
    ringStep: 11,
    baseRing: BASE_RING_1500,
    offGroups: OFF_GROUP_CARS_1500,
    weekendCutCars: WEEKEND_CUT_CARS_1500,
    drivers: FIXED_1500_DRIVERS,
  },
  '1400번': {
    route: '1400번',
    weekdayCars: 15,
    weekendCars: 11,
    ringStep: 11,
    baseRing: BASE_RING_1400,
    offGroups: OFF_GROUP_CARS_1400,
    weekendCutCars: WEEKEND_CUT_CARS_1400,
    drivers: FIXED_1400_DRIVERS,
  },
};

export interface DispatchForecast {
  /** YYYY-MM-DD */
  date: string;
  /** 이 예상이 속한 노선 */
  route: ForecastRoute;
  dayType: ForecastDayType;
  /** 그 날 휴무 조 (0~3) */
  offGroup: number;
  car: string;
  /** 정기 휴무(3근 1휴) */
  off: boolean;
  /** 근무할 때 오전/오후, 휴무면 null */
  shift: ForecastShift | null;
  /** 예상 순번 (평일 1~N · 주말·공휴일 1~M), 휴무면 null */
  order: number | null;
  /** 정기 휴무일이지만 그 차량은 감차되지 않아 운행(대체 기사) — 기사는 정기 휴무·운행 가능 */
  operable: boolean;
  /** weekday = 평일 순환링 일치 / 주말·공휴일 = ±1칸 보정 가능 */
  certainty: ForecastCertainty;
}

function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

/** 그 날 해당 노선의 평일 순환링 (가상순번 1~N 순서). 날짜·노선이 틀리면 null */
export function ringForRoute(route: ForecastRoute, dateKey: string): string[] | null {
  const cfg = FORECAST_ROUTE_CONFIGS[route];
  if (!cfg) return null;
  const day = dateKeyToUtcDay(dateKey);
  const anchor = dateKeyToUtcDay(RING_ANCHOR_DATE);
  if (day === null || anchor === null) return null;
  const legacy = cfg.legacyShiftBefore && dateKey < cfg.legacyShiftBefore ? (cfg.legacyShift ?? 0) : 0;
  const len = cfg.baseRing.length;
  const shift = mod(cfg.ringStep * (day - anchor) + legacy, len);
  const ring: string[] = [];
  for (let i = 0; i < len; i += 1) {
    ring.push(cfg.baseRing[(i + shift) % len]);
  }
  return ring;
}

/** 그 날 9500번 13대 순환링 (가상순번 1~13 순서). 날짜가 틀리면 null */
export function ring9500ForDate(dateKey: string): string[] | null {
  return ringForRoute('9500번', dateKey);
}

/** 그 날 1000번 14대 순환링 */
export function ring1000ForDate(dateKey: string): string[] | null {
  return ringForRoute('1000번', dateKey);
}

/** 그 날 1500번 15대 순환링 */
export function ring1500ForDate(dateKey: string): string[] | null {
  return ringForRoute('1500번', dateKey);
}

/** 그 날 1400번 15대 순환링 (2026-11-17 링 재편 이후 기준) */
export function ring1400ForDate(dateKey: string): string[] | null {
  return ringForRoute('1400번', dateKey);
}

/** 그 날 종류: 평일(정상 운행) / 주말 / 공휴일 */
export function forecastDayType(dateKey: string): ForecastDayType | null {
  const day = dateKeyToUtcDay(dateKey);
  if (day === null) return null;
  const dow = new Date(day * 86_400_000).getUTCDay();
  if (dow === 0 || dow === 6) return 'weekend';
  if (getHoliday(dateKey)) return 'holiday';
  return 'weekday';
}

/** 그 날 휴무 조 번호 (0~3) */
export function offGroupForDate(dateKey: string): number | null {
  const day = dateKeyToUtcDay(dateKey);
  const anchor = dateKeyToUtcDay(CYCLE_ANCHOR_DATE);
  if (day === null || anchor === null) return null;
  return mod(day - anchor, 4);
}

/**
 * 기사 1명이 어느 노선의 예상 대상인지 찾는다.
 * - route 를 주면 그 노선의 고정 기사일 때만 그 노선을 돌려준다(타 노선 동명이인 안전).
 * - route 가 없으면 이름이 등록된 노선이 정확히 하나일 때만 돌려준다(둘 이상이면 null).
 */
export function forecastRouteForDriver(
  driverName: string,
  route?: ForecastRoute,
  overrides?: RosterOverrideMap,
): ForecastRoute | null {
  if (!driverName) return null;
  const ov = overrides?.[driverName];
  if (ov) {
    if (ov.status === '퇴사' || ov.status === '예비') return null;
    if (ov.route && isForecastRoute(ov.route)) return ov.route;
  }
  if (route) {
    const cfg = FORECAST_ROUTE_CONFIGS[route];
    return cfg && cfg.drivers[driverName] ? route : null;
  }
  const hits = FORECAST_ROUTES.filter((r) => Boolean(FORECAST_ROUTE_CONFIGS[r].drivers[driverName]));
  return hits.length === 1 ? hits[0] : null;
}

function isForecastRoute(value: unknown): value is ForecastRoute {
  return typeof value === 'string' && (FORECAST_ROUTES as readonly string[]).includes(value);
}

/** 기사 1명의 유효 편성 (기본 편성 + 관리자 오버라이드) */
export interface EffectiveRosterEntry {
  name: string;
  status: RosterStatus;
  route: ForecastRoute | null;
  car: string | null;
  group: number | null;
  firstShift: ForecastShift | null;
  /** 오버라이드 행이 있는지 */
  overridden: boolean;
  /** 기본 편성에 없는 새 이름인지 */
  isNew: boolean;
}

/**
 * 기사 1명의 유효 편성을 해석한다. 예상 계산에 쓸 수 없으면(퇴사·예비·정보 부족) null.
 * - route 인자를 주면 그 노선의 기본 고정 기사일 때만 인정한다(타 노선 동명이인 안전).
 * - 오버라이드에 노선이 있으면 오버라이드 노선이 우선한다.
 */
export function resolveEffectiveRoster(
  driverName: string,
  route?: ForecastRoute,
  overrides?: RosterOverrideMap,
): EffectiveRosterEntry | null {
  if (!driverName) return null;
  const ov = overrides?.[driverName];
  if (ov && (ov.status === '퇴사' || ov.status === '예비')) return null;
  let resolvedRoute: ForecastRoute | null = null;
  if (ov?.route && isForecastRoute(ov.route)) {
    resolvedRoute = ov.route;
  } else if (route) {
    resolvedRoute = FORECAST_ROUTE_CONFIGS[route]?.drivers[driverName] ? route : null;
  } else {
    const hits = FORECAST_ROUTES.filter((r) => Boolean(FORECAST_ROUTE_CONFIGS[r].drivers[driverName]));
    if (hits.length === 1) resolvedRoute = hits[0];
  }
  if (!resolvedRoute) return null;
  const base = FORECAST_ROUTE_CONFIGS[resolvedRoute].drivers[driverName];
  const car = ov?.car ?? base?.car ?? null;
  const group = ov?.groupIdx ?? base?.group ?? null;
  const firstShift = ov?.firstShift ?? base?.firstShift ?? null;
  if (!car || group === null || !firstShift) return null;
  return {
    name: driverName,
    status: '고정',
    route: resolvedRoute,
    car,
    group,
    firstShift,
    overridden: Boolean(ov),
    isNew: !base,
  };
}

/** 고정 편성 명부 1명 (예상 계산 가능 여부 포함) */
export interface FixedRosterMember extends FixedForecastDriver {
  name: string;
  route: ForecastRoute;
  /** true = 예상 근무 계산 대상(102명) · false = 편성 명부 전용(12명, 예상은 null) */
  forecast: boolean;
}

/**
 * 4개 노선 고정 기사 전체 명부 114명 (예상 102 + 명부 전용 12) — 편성 관리 목록용.
 * 2027-01-01~04 밴드 승무지시서 흰색 칸(고정) 기준과 100% 일치한다. (v48)
 */
export function listFixedRosterMembers(): FixedRosterMember[] {
  const list: FixedRosterMember[] = [];
  FORECAST_ROUTES.forEach((route) => {
    const cfg = FORECAST_ROUTE_CONFIGS[route];
    Object.entries(cfg.drivers).forEach(([name, fixed]) => {
      list.push({ name, route, car: fixed.car, group: fixed.group, firstShift: fixed.firstShift, forecast: true });
    });
  });
  Object.entries(ROSTER_ONLY_FIXED_DRIVERS).forEach(([name, member]) => {
    list.push({
      name,
      route: member.route,
      car: member.car,
      group: member.group,
      firstShift: member.firstShift,
      forecast: false,
    });
  });
  return list;
}

/**
 * 고정 편성(4개 노선 114명 = 예상 102명 + 명부 전용 12명) + 오버라이드를 합친 기사 명단 (관리자 편성 관리 화면용).
 * - 오버라이드가 없으면 고정 명부 그대로(114명: 1000 28 · 1400 30 · 1500 30 · 9500 26).
 * - 예상 계산은 기존대로 예상 대상 102명 + 오버라이드만 한다(명부 전용 12명은 `resolveEffectiveRoster` 가 null).
 * - 예비·퇴사도 목록에 남고 상태로 구분한다(퇴사해도 과거 데이터는 보존).
 */
export function listEffectiveRoster(overrides?: RosterOverrideMap): EffectiveRosterEntry[] {
  const byName = new Map<string, EffectiveRosterEntry>();
  listFixedRosterMembers().forEach((member) => {
    byName.set(member.name, {
      name: member.name,
      status: '고정',
      route: member.route,
      car: member.car,
      group: member.group,
      firstShift: member.firstShift,
      overridden: false,
      isNew: false,
    });
  });
  if (overrides) {
    Object.values(overrides).forEach((ov) => {
      if (!ov || !ov.driverName) return;
      const base = byName.get(ov.driverName);
      const route =
        ov.route && isForecastRoute(ov.route) ? ov.route : (base?.route ?? null);
      byName.set(ov.driverName, {
        name: ov.driverName,
        status: ov.status,
        route,
        car: ov.car ?? base?.car ?? null,
        group: ov.groupIdx ?? base?.group ?? null,
        firstShift: ov.firstShift ?? base?.firstShift ?? null,
        overridden: true,
        isNew: !base,
      });
    });
  }
  const statusOrder: Record<RosterStatus, number> = { 고정: 0, 예비: 1, 퇴사: 2 };
  const routeIdx = (route: ForecastRoute | null) =>
    route ? FORECAST_ROUTES.indexOf(route) : FORECAST_ROUTES.length;
  const shiftIdx = (shift: ForecastShift | null) => (shift === '오전' ? 0 : shift === '오후' ? 1 : 2);
  return [...byName.values()].sort(
    (a, b) =>
      routeIdx(a.route) - routeIdx(b.route) ||
      statusOrder[a.status] - statusOrder[b.status] ||
      Number(a.car ?? '999999') - Number(b.car ?? '999999') ||
      shiftIdx(a.firstShift) - shiftIdx(b.firstShift) ||
      a.name.localeCompare(b.name, 'ko'),
  );
}

/**
 * 기사 1명 · 날짜 1개의 예상 배차.
 * route 를 생략하면 기사 이름으로 노선을 찾는다(고정 기사가 아니거나 동명이인이면 null).
 */
export function getDispatchForecast(
  driverName: string,
  dateKey: string,
  route?: ForecastRoute,
  overrides?: RosterOverrideMap,
): DispatchForecast | null {
  const entry = resolveEffectiveRoster(driverName, route, overrides);
  if (!entry || !entry.route || !entry.car || entry.group === null || !entry.firstShift) return null;
  const resolvedRoute = entry.route;
  const fixed = { car: entry.car, group: entry.group, firstShift: entry.firstShift };
  const cfg = FORECAST_ROUTE_CONFIGS[resolvedRoute];
  const day = dateKeyToUtcDay(dateKey);
  const cycleAnchor = dateKeyToUtcDay(CYCLE_ANCHOR_DATE);
  const dayType = forecastDayType(dateKey);
  const ring = ringForRoute(resolvedRoute, dateKey);
  const offGroup = offGroupForDate(dateKey);
  if (day === null || cycleAnchor === null || dayType === null || ring === null || offGroup === null) {
    return null;
  }

  const reduced = dayType !== 'weekday';
  const cut = reduced ? cfg.weekendCutCars[offGroup] : [];
  const cycle = mod(day - cycleAnchor - fixed.group, 8);
  const certainty: ForecastCertainty = reduced ? 'pm1' : 'exact';

  // 3근 1휴: 휴무 다음 날을 0으로 본 8일 주기에서 0·4가 휴무
  if (cycle === 0 || cycle === 4) {
    return {
      date: dateKey,
      route: resolvedRoute,
      dayType,
      offGroup,
      car: fixed.car,
      off: true,
      shift: null,
      order: null,
      // 주말·공휴일에 그 조 차량이 감차되지 않으면 그 차는 대체 기사로 운행한다
      operable: reduced && !cut.includes(fixed.car),
      certainty,
    };
  }

  const firstBlock = cycle === 1 || cycle === 2 || cycle === 3;
  const shift: ForecastShift = firstBlock
    ? fixed.firstShift
    : fixed.firstShift === '오전'
      ? '오후'
      : '오전';
  const roster = reduced ? ring.filter((car) => !cut.includes(car)) : ring;
  // 관리자 편성이 기본 순환링에 없는 차량으로 바뀐 경우에도 순번을 계산한다(마지막 순번 뒤에 붙임)
  const searchPool = cfg.baseRing.includes(fixed.car) ? roster : [...roster, fixed.car];
  const index = searchPool.indexOf(fixed.car);
  if (index < 0) {
    // 이론상 없음(감차 차량의 기사는 그날 휴무 조). 안전하게 휴무로 처리한다.
    return {
      date: dateKey,
      route: resolvedRoute,
      dayType,
      offGroup,
      car: fixed.car,
      off: true,
      shift: null,
      order: null,
      operable: false,
      certainty,
    };
  }
  return {
    date: dateKey,
    route: resolvedRoute,
    dayType,
    offGroup,
    car: fixed.car,
    off: false,
    shift,
    order: index + 1,
    operable: false,
    certainty,
  };
}

/**
 * 그 날짜에 해당 노선의 확정 배차표가 이미 있는지 (snapshot.dispatch.dates 기준).
 * 확정 배차표가 있는 날짜는 예상을 겹쳐 보여주지 않고 기존 확정 표시만 쓴다.
 * route 를 생략하면 기존처럼 9500번으로 본다.
 */
export function hasConfirmedDispatchDate(
  dates: DispatchDay[] | undefined,
  dateKey: string,
  route: ForecastRoute = FORECAST_ROUTE,
): boolean {
  if (!dates || dates.length === 0) return false;
  const day = dates.find((item) => item.key === dateKey);
  if (!day) return false;
  const routes = day.routes ?? {};
  if (Object.keys(routes).length === 0) return false;
  return Boolean(routes[route]);
}

/**
 * 캘린더에 실제로 표시할 예상 배차.
 * - 지난 날짜(dateKey < today)에는 표시하지 않는다.
 * - 그 노선의 확정 배차표(dispatches)가 있는 날짜는 확정 우선 → null.
 * - 고정 기사가 아니면 null (기존 동작 유지).
 */
export function getActiveForecast(
  driverName: string,
  dateKey: string,
  dates: DispatchDay[] | undefined,
  today: string,
  route?: ForecastRoute,
  overrides?: RosterOverrideMap,
): DispatchForecast | null {
  if (!driverName || !dateKey || dateKey < today) return null;
  const resolvedRoute = forecastRouteForDriver(driverName, route, overrides);
  if (!resolvedRoute) return null;
  if (hasConfirmedDispatchDate(dates, dateKey, resolvedRoute)) return null;
  return getDispatchForecast(driverName, dateKey, resolvedRoute, overrides);
}

/** 달력 아래 상세 한 줄 문구 */
export function formatForecastDetail(forecast: DispatchForecast): string {
  if (forecast.off) {
    return forecast.operable ? '예상 · 정기 휴무 (운행 가능)' : '예상 · 정기 휴무';
  }
  const note =
    forecast.dayType === 'weekday'
      ? '평일 확정'
      : forecast.dayType === 'weekend'
        ? '주말 ±1칸'
        : '공휴일 ±1칸';
  return `예상 · ${forecast.shift} ${forecast.order}번 (${note})`;
}

export interface ForecastBadge {
  main: string;
  sub?: string;
  tone: 'am' | 'pm' | 'off';
}

/** 달력 칸 안의 짧은 예상 배지 (오전2 · 오후5 · 휴) */
export function formatForecastBadge(forecast: DispatchForecast): ForecastBadge {
  if (forecast.off) {
    return forecast.operable
      ? { main: '휴', sub: '운행가능', tone: 'off' }
      : { main: '휴', tone: 'off' };
  }
  return {
    main: `${forecast.shift === '오전' ? '오전' : '오후'}${forecast.order}`,
    tone: forecast.shift === '오전' ? 'am' : 'pm',
  };
}
