import type { DispatchData, DispatchRow, MaintenanceRequest } from '../types';
import { toDateKey } from './date';

/**
 * 관리자 직접 대차 등록(2026-12-31 추가)
 *
 * 카톡 공지 문구를 그대로 붙여넣어 여러 기사의 대차를 한 번에 분석·등록하거나,
 * 기사·차량을 직접 골라 등록할 때 쓰는 순수 함수 모음.
 * (React·브라우저 API 없이 동작하도록 두어 scripts/test-direct-swap.mjs 에서 그대로 검증한다)
 *
 * 지원하는 카톡 문구 예시:
 *   @(마니버스) 9500/권현태기사 @(마니버스) 9500/석성근기사 85호 정비 16호 대차
 *   @(마니버스) 9500/김대행기사 @(마니버스) 9500/최영현기사
 *   02호 정비 90호 대차
 * → 멘션된 기사들 앞/뒤의 "○○호 정비 ××호 대차" 문구를 짝지어
 *   원차(정비차) → 대차(운행차)를 2자리 끝번호 또는 4자리 번호로 읽는다.
 */

export interface SwapDriver {
  id: string;
  name: string;
  route?: string;
  fixed_car?: string;
}

export interface DriverDirectoryEntry {
  id: string;
  name: string;
  route: string;
  fixed_car: string;
}

export interface DirectSwapRow {
  /** 미리보기 목록 편집용 key */
  key: string;
  driverName: string;
  driverRoute: string;
  driverId: string;
  driverMatched: boolean;
  /** 원문에 적힌 원차(정비차) 토큰 (예: '85호') */
  origRaw: string;
  /** 4자리 차량번호로 맞춘 원차 (예: '4585호', 미확인이면 '') */
  origCar: string;
  origOk: boolean;
  /** 원문에 적힌 대차 차량 토큰 (예: '16호') */
  replaceRaw: string;
  /** 4자리 차량번호로 맞춘 대차 차량 (예: '4516호', 미확인이면 '') */
  replaceCar: string;
  replaceOk: boolean;
  /** 기사·원차·대차가 모두 확인되었는지 */
  confirmed: boolean;
  /** 미확인 사유 (확인되면 '') */
  reason: string;
}

/** '4585' · '4585호' · ' 4585 호 ' → '4585호' / '-'·빈 값 → '' */
export function normalizeCar(value?: string | null): string {
  const text = (value ?? '').trim();
  if (!text || text === '-') return '';
  const digits = text.replace(/[^\d]/g, '');
  if (!digits) return '';
  return `${digits}호`;
}

export function normalizeRoute(value?: string | null): string {
  const text = (value ?? '').trim();
  if (!text) return '';
  const digits = text.replace(/[^\d]/g, '');
  if (!digits) return text;
  return `${digits}번`;
}

/** 배차표(전 날짜·전 노선)와 기사 고정차에서 등록된 모든 차량번호(4xxx호 등)를 모은다 */
export function collectKnownCars(
  dispatch?: DispatchData | null,
  drivers: Array<Pick<SwapDriver, 'fixed_car'>> = [],
): string[] {
  const set = new Set<string>();
  const add = (car?: string | null) => {
    const n = normalizeCar(car);
    if (n) set.add(n);
  };
  drivers.forEach((d) => add(d.fixed_car));
  if (dispatch) {
    Object.values(dispatch.reserves ?? {}).forEach(add);
    (dispatch.dates ?? []).forEach((day) => {
      Object.values(day.routes ?? {}).forEach((rd) => {
        (String(rd.reserve ?? '').match(/\d{2,4}\s*호/g) ?? []).forEach(add);
        (rd.reserveOffDuty ?? []).forEach(add);
        (['오전', '오후'] as const).forEach((shift) => {
          rd.shifts?.[shift]?.rows.forEach((row) => add(row.car));
        });
      });
    });
    Object.values(dispatch.byDate ?? {}).forEach((rows) => rows.forEach((row) => add(row.car)));
  }
  return [...set].sort();
}

/** 기사 디렉터리: 계정 목록(DEMO_PROFILES) + 배차표에만 있는 이름까지 합친다 */
export function buildDriverDirectory(
  profiles: SwapDriver[],
  dispatch?: DispatchData | null,
): DriverDirectoryEntry[] {
  const list: DriverDirectoryEntry[] = [];
  const seen = new Set<string>();
  profiles.forEach((p) => {
    if (!p.name || seen.has(p.name)) return;
    seen.add(p.name);
    list.push({
      id: p.id,
      name: p.name,
      route: normalizeRoute(p.route),
      fixed_car: normalizeCar(p.fixed_car),
    });
  });
  (dispatch?.dates ?? []).forEach((day) => {
    Object.entries(day.routes ?? {}).forEach(([route, rd]) => {
      (['오전', '오후'] as const).forEach((shift) => {
        rd.shifts?.[shift]?.rows.forEach((row) => {
          if (!row.driver || seen.has(row.driver)) return;
          seen.add(row.driver);
          list.push({ id: '', name: row.driver, route: normalizeRoute(route), fixed_car: '' });
        });
      });
      rd.offDuty.forEach((name) => {
        if (!name || seen.has(name)) return;
        seen.add(name);
        list.push({ id: '', name, route: normalizeRoute(route), fixed_car: '' });
      });
    });
  });
  // 송준석을 맨 앞에 (관리자 화면에서도 찾기 쉽게)
  const songIndex = list.findIndex((d) => d.name === '송준석');
  if (songIndex > 0) {
    const [song] = list.splice(songIndex, 1);
    list.unshift(song);
  }
  return list;
}

export interface CarResolution {
  car: string;
  ok: boolean;
  reason?: string;
  candidates?: string[];
}

/**
 * 차량번호 토큰을 실제 4자리 차량번호로 맞춘다.
 * - 4자리 숫자(4585호)는 그대로 쓴다.
 * - 2자리 끝번호(85호·02호·16호·90호)는 등록된 차량번호 중 끝자리가 같은 차량을 찾는다.
 *   후보가 하나면 확정, 여러 개면 driverFixedCars(멘션된 기사의 고정차)로 좁힌다.
 *   그래도 하나로 정해지지 않으면 추정하지 않고 미확인(false)으로 돌려준다.
 */
export function resolveCarToken(
  raw: string,
  knownCars: string[],
  driverFixedCars: string[] = [],
): CarResolution {
  const digits = (raw ?? '').replace(/[^\d]/g, '');
  if (!digits) return { car: '', ok: false, reason: '차량번호 없음' };
  if (digits.length >= 4) {
    return { car: `${digits}호`, ok: true };
  }
  const suffix = digits.length === 1 ? `0${digits}` : digits;
  const matches = knownCars.filter((car) => car.replace(/[^\d]/g, '').endsWith(suffix));
  if (matches.length === 1) return { car: matches[0], ok: true };
  if (matches.length > 1) {
    const ctx = driversFixedCandidates(driverFixedCars, suffix, matches);
    if (ctx.length === 1) return { car: ctx[0], ok: true };
    return {
      car: '',
      ok: false,
      reason: `${suffix}호 후보가 여러 개예요 (${matches.join(', ')})`,
      candidates: matches,
    };
  }
  return {
    car: '',
    ok: false,
    reason: `${suffix}호에 맞는 차량번호를 찾지 못했어요`,
    candidates: [],
  };
}

function driversFixedCandidates(fixedCars: string[], suffix: string, matches: string[]): string[] {
  const set = new Set<string>();
  fixedCars.forEach((car) => {
    const n = normalizeCar(car);
    if (!n) return;
    if (n.replace(/[^\d]/g, '').endsWith(suffix) && matches.includes(n)) set.add(n);
  });
  return [...set];
}

const TOKEN_PATTERN = [
  // 9500/권현태기사 (멘션 앞의 @(마니버스) 는 자동으로 건너뛴다)
  String.raw`(?<![\d\/])(?<r1>\d{2,4})\s*\/\s*(?<n1>[가-힣]{2,6})\s*기사(?!님)`,
  // 권현태기사
  String.raw`(?<![가-힣])(?<n2>[가-힣]{2,6})\s*기사(?!님)`,
  // 9500/권현태 ('기사' 생략)
  String.raw`(?<![\d\/])(?<r3>\d{2,4})\s*\/\s*(?<n3>[가-힣]{2,6})(?![\d가-힣])`,
  // 85호 정비 16호 대차 · 4585호 정비휴차 -> 4574호 운행 · 4585호 정비 -> 4574호 운행 · 85호 휴차 16호 운행
  String.raw`(?<o4>\d{1,4})\s*호\s*(?:정비휴차|휴차|정비|점검|수리|고장|입고)[^\d]{0,16}?(?<p4>\d{1,4})\s*호\s*(?:대차|대체|대여|투입|운행|교체|배차|변경)`,
  // 85호 → 16호 (대차) · 4585호 정비휴차 → 4574호 운행
  String.raw`(?<o5>\d{1,4})\s*호(?:\s*(?:정비휴차|휴차|정비|점검|수리|고장|입고|대기))?\s*(?:→|->|=>|▶|~|⇒)\s*(?<p5>\d{1,4})\s*호(?:\s*(?:대차|대체|투입|운행|교체|배차|변경))?`,
  // 16호 대차 (원차 표기 없이 대차 차량만)
  String.raw`(?<p6>\d{1,4})\s*호\s*(?:대차|대체)`,
].join('|');

function createTokenRegex(): RegExp {
  return new RegExp(TOKEN_PATTERN, 'g');
}

interface ParsedDriver {
  name: string;
  route: string;
}

interface ParsedSwap {
  origRaw: string;
  replaceRaw: string;
}

/** 한 줄(기사 1명 + 대차 1건)을 만들고 미확인 사유를 정리한다 */
function buildRow(
  seq: number,
  driver: ParsedDriver,
  swap: ParsedSwap,
  drivers: SwapDriver[],
  knownCars: string[],
): DirectSwapRow {
  const route = normalizeRoute(driver.route);
  const matches = drivers.filter(
    (d) => d.name === driver.name && (!route || normalizeRoute(d.route) === route),
  );
  const matched = matches.length === 1 ? matches[0] : undefined;
  const fixedCars = matches.map((m) => m.fixed_car ?? '').filter(Boolean);
  const fixed = matched ? normalizeCar(matched.fixed_car) : normalizeCar(fixedCars[0]);

  let origCar = '';
  let origOk = false;
  let origReason = '';
  const origRaw = normalizeCar(swap.origRaw);
  if (origRaw) {
    const res = resolveCarToken(origRaw, knownCars, fixedCars);
    origCar = res.car;
    origOk = res.ok;
    origReason = res.reason ?? '';
  } else if (fixed) {
    // 문구에 원차가 없으면 기사 고정차를 원차로 채운다
    origCar = fixed;
    origOk = true;
  } else {
    origReason = '원차 번호 없음';
  }

  const replaceRaw = normalizeCar(swap.replaceRaw);
  let replaceCar = '';
  let replaceOk = false;
  let replaceReason = '';
  if (replaceRaw) {
    const res = resolveCarToken(replaceRaw, knownCars);
    replaceCar = res.car;
    replaceOk = res.ok;
    replaceReason = res.reason ?? '';
  } else {
    replaceReason = '대차 차량번호 없음';
  }

  const reasons: string[] = [];
  if (!matched) {
    reasons.push(
      matches.length > 1
        ? `기사 '${driver.name}' 동명이인 — 직접 선택해 주세요`
        : driver.name
          ? `기사 '${driver.name}' ${route ? `${route} ` : ''}미확인 — 직접 선택해 주세요`
          : '기사 미확인 — 직접 선택해 주세요',
    );
  }
  if (!origOk) reasons.push(`원차 ${origReason}`);
  if (!replaceOk) reasons.push(`대차 ${replaceReason}`);

  const confirmed = Boolean(matched && origOk && replaceOk);
  return {
    key: `swap-${seq}`,
    driverName: matched ? matched.name : driver.name,
    driverRoute: matched ? normalizeRoute(matched.route) : route,
    driverId: matched ? matched.id : '',
    driverMatched: Boolean(matched),
    origRaw,
    origCar,
    origOk,
    replaceRaw,
    replaceCar,
    replaceOk,
    confirmed,
    reason: reasons.join(' · '),
  };
}

/**
 * 카톡 대차 문구를 파싱해 기사별 미리보기 행을 만든다.
 * - 기사 멘션이 여러 명이면 뒤따르는 "○○호 정비 ××호 대차" 한 문구를 그 기사들 모두에게 적용한다.
 * - 줄바꿈·공백 위치는 자유롭다.
 * - 대차 문구가 기사 멘션보다 먼저 나와도 짝지어 준다.
 */
export function parseDirectSwapText(
  text: string,
  ctx: { drivers?: SwapDriver[]; knownCars?: string[]; dayRows?: DispatchRow[] } = {},
): DirectSwapRow[] {
  const drivers = ctx.drivers ?? [];
  const knownCars = ctx.knownCars ?? [];
  const dayRows = ctx.dayRows ?? [];
  const rows: DirectSwapRow[] = [];
  if (!text || !text.trim()) return rows;
  const src = text.replace(/\r\n?/g, '\n');
  const re = createTokenRegex();
  let pendingDrivers: ParsedDriver[] = [];
  let pendingSwap: ParsedSwap | null = null;
  let seq = 0;
  let match: RegExpExecArray | null;

  const pushRow = (driver: ParsedDriver, swap: ParsedSwap) => {
    seq += 1;
    rows.push(buildRow(seq, driver, swap, drivers, knownCars));
  };

  // 기사 이름 없이 차량번호만 적힌 문구 → 그 날짜 배차표에서 원차 차량을 운행하는 기사를 찾는다.
  const pushSwapWithoutDriver = (swap: ParsedSwap) => {
    const origRaw = normalizeCar(swap.origRaw);
    if (origRaw) {
      const resolved = resolveCarToken(origRaw, knownCars);
      if (resolved.ok) {
        // 1) 선택한 날짜의 배차표에서 실제 운행 행(오전·오후) 중 원차 차량과 같은 기사
        const seen = new Set<string>();
        const dayMatches = dayRows.filter((row) => {
          if (row.shift !== '오전' && row.shift !== '오후') return false;
          if (normalizeCar(row.car) !== resolved.car) return false;
          const key = `${row.route}|${row.driver}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        if (dayMatches.length > 0) {
          dayMatches.forEach((row) => pushRow({ name: row.driver, route: row.route }, swap));
          return;
        }
        // 2) 배차표에 없으면 기사 디렉터리의 고정차로 후보를 찾는다 (한 명일 때만 확정)
        const dirMatches = drivers.filter((d) => normalizeCar(d.fixed_car) === resolved.car);
        const uniqueNames = Array.from(new Set(dirMatches.map((d) => d.name)));
        if (uniqueNames.length === 1) {
          pushRow({ name: dirMatches[0].name, route: dirMatches[0].route ?? '' }, swap);
          return;
        }
      }
    }
    // 그 밖에는 추정하지 않고 기존처럼 기사 미확인 행으로 남긴다.
    pushRow({ name: '', route: '' }, swap);
  };

  while ((match = re.exec(src)) !== null) {
    const g = match.groups ?? {};
    const driverName = g.n1 ?? g.n2 ?? g.n3;
    if (driverName) {
      const parsed: ParsedDriver = { name: driverName, route: normalizeRoute(g.r1 ?? g.r3 ?? '') };
      if (pendingSwap) {
        pushRow(parsed, pendingSwap);
        pendingSwap = null;
      } else {
        pendingDrivers.push(parsed);
      }
      continue;
    }
    const origRaw = g.o4 ?? g.o5 ?? '';
    const replaceRaw = g.p4 ?? g.p5 ?? g.p6 ?? '';
    if (replaceRaw || origRaw) {
      if (pendingDrivers.length > 0) {
        pendingDrivers.forEach((driver) => pushRow(driver, { origRaw, replaceRaw }));
        pendingDrivers = [];
      } else {
        // 기사 멘션 없이 대차 문구가 여러 줄 이어질 때 앞 문구가 덮어써지지 않게 먼저 내보낸다.
        if (pendingSwap) {
          pushSwapWithoutDriver(pendingSwap);
        }
        pendingSwap = { origRaw, replaceRaw };
      }
    }
  }
  // 대차 문구 없이 남은 기사도 미확인 행으로 보여 준다 (대차 차량만 채우면 등록 가능)
  pendingDrivers.forEach((driver) => pushRow(driver, { origRaw: '', replaceRaw: '' }));
  if (pendingSwap) {
    pushSwapWithoutDriver(pendingSwap);
  }
  return rows;
}

/** 미리보기 행을 손으로 고친 뒤 상태(확인 여부·사유)를 다시 계산한다 */
export function recomputeRow(
  row: DirectSwapRow,
  drivers: SwapDriver[],
): DirectSwapRow {
  const driver = drivers.find((d) => d.id === row.driverId && row.driverId !== '');
  const driverMatched = Boolean(driver);
  const origCar = normalizeCar(row.origCar);
  const replaceCar = normalizeCar(row.replaceCar);
  const origOk = Boolean(origCar);
  const replaceOk = Boolean(replaceCar);
  const reasons: string[] = [];
  if (!driverMatched) reasons.push('기사 미확인 — 직접 선택해 주세요');
  if (!origOk) reasons.push('원차 번호를 입력해 주세요');
  if (!replaceOk) reasons.push('대차 차량번호를 입력해 주세요');
  return {
    ...row,
    driverName: driver ? driver.name : row.driverName,
    driverRoute: driver ? normalizeRoute(driver.route) : row.driverRoute,
    driverMatched,
    origCar,
    origOk,
    replaceCar,
    replaceOk,
    confirmed: driverMatched && origOk && replaceOk,
    reason: reasons.join(' · '),
  };
}

/** 직접 대차 등록의 기본 날짜: 내일 배차표가 있으면 내일(다음 배차일), 없으면 오늘 */
export function defaultSwapDate(
  dispatch?: DispatchData | null,
  now: Date = new Date(),
): string {
  const today = toDateKey(now);
  const tomorrow = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const hasTomorrow = (dispatch?.dates ?? []).some((d) => d.key === tomorrow);
  return hasTomorrow ? tomorrow : today;
}

export interface ActiveReplacementQuery {
  maintenance: MaintenanceRequest[];
  profileId?: string;
  profileName?: string;
  fixedCar?: string;
  /** 지금 화면에 보여 주는 배차 날짜 (YYYY-MM-DD) */
  curKey: string;
  /** 그 날짜 배차표의 차량번호 (예: '4516호', 휴무면 '-') */
  curCar?: string;
}

/**
 * 지금 보고 있는 날짜·차량에 적용되는 대차(정비 중) 레코드를 찾는다.
 * - 기사가 올린 기존 정비 요청(직접 등록 아님): 정비 완료 전까지 유지 (기존 동작 그대로)
 *   · 배차표 차량(curCar)이 고정차·원차·대차 차량 중 하나와 같으면 대차 운행으로 본다.
 * - 관리자가 직접 등록한 대차(direct): 지정한 날짜에만 적용한다.
 *   · 그 날짜에 원차 또는 대차 차량으로 배차되어 있으면 표시
 *   · 날짜가 달라도 배차표 차량이 이미 대차 차량이면(배차표를 대차 차량으로 바꿔 올린 경우) 표시
 */
export function findActiveReplacement(q: ActiveReplacementQuery): MaintenanceRequest | null {
  const curCar = normalizeCar(q.curCar);
  if (!curCar) return null;
  const fixed = normalizeCar(q.fixedCar);
  const mine = q.maintenance.filter(
    (m) =>
      (q.profileId !== undefined && m.driver_id === q.profileId) ||
      (q.profileName !== undefined && m.driver_name === q.profileName),
  );
  const active = mine.filter((m) => m.status !== '완료' && normalizeCar(m.replace_car) !== '');

  const carMatches = (m: MaintenanceRequest): boolean => {
    const orig = normalizeCar(m.car) || fixed;
    const rep = normalizeCar(m.replace_car);
    return (
      curCar === rep ||
      (Boolean(orig) && curCar === orig) ||
      (Boolean(fixed) && curCar === fixed)
    );
  };

  // 1) 그 날짜에 지정된 직접 대차, 또는 기존(기사 요청) 정비 대차
  for (const m of active) {
    if (m.direct) {
      if (m.date === q.curKey && carMatches(m)) return m;
    } else if (carMatches(m)) {
      return m;
    }
  }
  // 2) 날짜와 무관하게 배차표 차량이 이미 대차 차량으로 바뀐 직접 대차
  for (const m of active) {
    if (m.direct && curCar === normalizeCar(m.replace_car)) return m;
  }
  return null;
}

/** 대차 안내에 쓸 원차 · 대차 차량번호 */
export function replacementCars(
  item: MaintenanceRequest,
  fixedCar?: string,
): { origCar: string; replaceCar: string } {
  return {
    origCar: normalizeCar(item.car) || normalizeCar(fixedCar),
    replaceCar: normalizeCar(item.replace_car),
  };
}
