// 관리자 직접 대차 등록 · 카톡 문구 파싱 · 기사 화면 대차 판정 단위 테스트
// 실행: npm run test:direct-swap  (node scripts/test-direct-swap.mjs)
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-direct-swap');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/directSwap.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { DEMO_PROFILES, buildMyDatesForDriver } from '${join('src/data/seedStore.ts')}';`,
    `export { createLocalStore } from '${join('src/lib/store/localStore.ts')}';`,
  ].join('\n'),
);

await build({
  entryPoints: [entryFile],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: outFile,
  logLevel: 'silent',
});

const mod = await import(pathToFileURL(outFile).href);
const {
  normalizeCar,
  collectKnownCars,
  buildDriverDirectory,
  parseDirectSwapText,
  resolveCarToken,
  recomputeRow,
  defaultSwapDate,
  findActiveReplacement,
  replacementCars,
  SEED_DISPATCH,
  DEMO_PROFILES,
  buildMyDatesForDriver,
  createLocalStore,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const directory = buildDriverDirectory(
  DEMO_PROFILES.filter((p) => p.role === 'driver').map((p) => ({
    id: p.id,
    name: p.name,
    route: p.route,
    fixed_car: p.fixed_car,
  })),
  SEED_DISPATCH,
);
const knownCars = collectKnownCars(SEED_DISPATCH, directory);

// ── 1. 사용자 카톡 원문 그대로(줄바꿈 포함) 파싱 ─────────────────
const kakaoText = `@(마니버스) 9500/권현태기사 @(마니버스) 9500/석성근기사 85호 정비 16호 대차
@(마니버스) 9500/김대행기사 @(마니버스) 9500/최영현기사 
02호 정비 90호 대차`;
const parsed = parseDirectSwapText(kakaoText, { drivers: directory, knownCars });
const summary = parsed.map((r) => `${r.driverName}:${r.origCar}->${r.replaceCar}:${r.confirmed ? 'ok' : '미확인'}`);
check('1-1 카톡 원문에서 4건 추출', parsed.length === 4, `count=${parsed.length} ${summary.join(', ')}`);
const expect = [
  ['권현태', '4585호', '4516호'],
  ['석성근', '4585호', '4516호'],
  ['김대행', '4602호', '4590호'],
  ['최영현', '4602호', '4590호'],
];
expect.forEach(([name, orig, rep], index) => {
  const row = parsed[index];
  check(
    `1-${index + 2} ${name}(${orig}→${rep})`,
    Boolean(row) &&
      row.driverName === name &&
      row.driverRoute === '9500번' &&
      row.driverMatched &&
      row.origCar === orig &&
      row.replaceCar === rep &&
      row.confirmed === true,
    row ? `${row.driverName} ${row.driverRoute} ${row.origCar}->${row.replaceCar} ${row.reason}` : 'missing',
  );
});
check('1-6 기사 계정 id 매칭 (local 모드 등록용)', parsed[0]?.driverId === 'u-driver-권현태' && parsed[2]?.driverId === 'u-driver-김대행', `${parsed[0]?.driverId}, ${parsed[2]?.driverId}`);

// ── 2. 4자리 번호 그대로 적은 경우 · 화살표 표기 · 한 기사씩 ─────
const parsed4 = parseDirectSwapText('9500/권현태기사 4585호 정비 4516호 대차', { drivers: directory, knownCars });
check('2-1 4자리 번호 그대로 지원', parsed4.length === 1 && parsed4[0].origCar === '4585호' && parsed4[0].replaceCar === '4516호' && parsed4[0].confirmed, JSON.stringify(parsed4[0]));
const parsedArrow = parseDirectSwapText('@(마니버스) 9500/김대행기사 4602호 → 4590호', { drivers: directory, knownCars });
check('2-2 화살표 표기(4602호 → 4590호) 지원', parsedArrow.length === 1 && parsedArrow[0].origCar === '4602호' && parsedArrow[0].replaceCar === '4590호', JSON.stringify(parsedArrow[0]));
const parsedSingle = parseDirectSwapText('9500/석성근기사\n85호 정비 16호 대차', { drivers: directory, knownCars });
check('2-3 기사 1명 + 다음 줄 대차 문구', parsedSingle.length === 1 && parsedSingle[0].driverName === '석성근' && parsedSingle[0].origCar === '4585호' && parsedSingle[0].replaceCar === '4516호', JSON.stringify(parsedSingle[0]));
const parsedSwapFirst = parseDirectSwapText('85호 정비 16호 대차 @(마니버스) 9500/권현태기사', { drivers: directory, knownCars });
check('2-4 대차 문구가 기사 멘션보다 먼저 나와도 짝지음', parsedSwapFirst.length === 1 && parsedSwapFirst[0].driverName === '권현태' && parsedSwapFirst[0].origCar === '4585호' && parsedSwapFirst[0].replaceCar === '4516호', JSON.stringify(parsedSwapFirst[0]));
check('2-5 빈 문구·무관한 문구는 0건', parseDirectSwapText('', { drivers: directory, knownCars }).length === 0 && parseDirectSwapText('안녕하세요 오늘도 안전운행 부탁드립니다', { drivers: directory, knownCars }).length === 0);

// ── 2-6. 기사 이름 없이 차량번호만 → 그 날짜 배차표에서 기사 자동 매칭 ──
const dayRows1230 = SEED_DISPATCH.byDate['2026-12-30'];
const parsedCarOnly = parseDirectSwapText('85호 정비 16호 대차', { drivers: directory, knownCars, dayRows: dayRows1230 });
check(
  '2-6 이름 없이 차량번호만(85호 정비 16호 대차) → 12/30 4585호 오전·오후 기사 2명 자동 매칭',
  parsedCarOnly.length === 2 &&
    parsedCarOnly.some((r) => r.driverName === '석성근' && r.driverRoute === '9500번' && r.driverMatched) &&
    parsedCarOnly.some((r) => r.driverName === '권현태' && r.driverRoute === '9500번' && r.driverMatched) &&
    parsedCarOnly.every((r) => r.origCar === '4585호' && r.replaceCar === '4516호' && r.confirmed),
  JSON.stringify(parsedCarOnly.map((r) => [r.driverName, r.driverRoute, r.origCar, r.replaceCar, r.confirmed])),
);
const parsedCarArrow = parseDirectSwapText('4585호 → 4516호', { drivers: directory, knownCars, dayRows: dayRows1230 });
check('2-7 화살표 문구(4585호 → 4516호)도 차량번호만으로 자동 매칭', parsedCarArrow.length === 2 && parsedCarArrow.every((r) => r.origCar === '4585호' && r.replaceCar === '4516호' && r.confirmed));
const parsedCarNoDay = parseDirectSwapText('85호 정비 16호 대차', { drivers: directory, knownCars });
check(
  '2-8 그 날짜 배차표에 없고 고정차 후보가 여럿(4명)이면 추정하지 않고 미확인',
  parsedCarNoDay.length === 1 && parsedCarNoDay[0].driverMatched === false && parsedCarNoDay[0].confirmed === false && parsedCarNoDay[0].reason.includes('미확인'),
  JSON.stringify(parsedCarNoDay[0]),
);
const parsedCarDayOnlyOne = parseDirectSwapText('85호 정비 16호 대차', {
  drivers: directory,
  knownCars,
  dayRows: dayRows1230.filter((r) => r.shift === '오전'),
});
check('2-9 배차표에 그 차량 운행 행이 한 명뿐이면 그 기사만 매칭', parsedCarDayOnlyOne.length === 1 && parsedCarDayOnlyOne[0].driverName === '석성근' && parsedCarDayOnlyOne[0].confirmed);

// ── 2-10. '정비휴차 -> ○○호 운행' 형태(기사 이름 없는 카톡) ────────
const dayRows0102 = SEED_DISPATCH.byDate['2027-01-02'];
const parsedHoliday = parseDirectSwapText('9500번 4585호 정비휴차 -> 4574호 운행', { drivers: directory, knownCars, dayRows: dayRows0102 });
check(
  '2-10 9500번 4585호 정비휴차 -> 4574호 운행 → 1/2 4585호 오전·오후 기사 자동 매칭',
  parsedHoliday.length === 2 &&
    parsedHoliday.some((r) => r.driverName === '권현태' && r.driverRoute === '9500번' && r.driverMatched) &&
    parsedHoliday.some((r) => r.driverName === '석성근' && r.driverRoute === '9500번' && r.driverMatched) &&
    parsedHoliday.every((r) => r.origRaw === '4585호' && r.replaceRaw === '4574호' && r.origCar === '4585호' && r.replaceCar === '4574호' && r.confirmed),
  JSON.stringify(parsedHoliday.map((r) => [r.driverName, r.driverRoute, r.origCar, r.replaceCar, r.confirmed, r.reason])),
);
const parsedHolidayUni = parseDirectSwapText('9500번 4585호 정비휴차 → 4574호 운행', { drivers: directory, knownCars, dayRows: dayRows0102 });
check(
  '2-11 9500번 4585호 정비휴차 → 4574호 운행 (유니코드 화살표) → 동일하게 2명 매칭',
  parsedHolidayUni.length === 2 &&
    parsedHolidayUni.some((r) => r.driverName === '권현태') &&
    parsedHolidayUni.some((r) => r.driverName === '석성근') &&
    parsedHolidayUni.every((r) => r.origCar === '4585호' && r.replaceCar === '4574호' && r.confirmed),
  JSON.stringify(parsedHolidayUni.map((r) => [r.driverName, r.origCar, r.replaceCar, r.confirmed, r.reason])),
);
const parsedHolidayTwo = parseDirectSwapText(
  '9500번 4585호 정비휴차 -> 4574호 운행\n9500번 4602호 정비휴차 -> 4590호 운행',
  { drivers: directory, knownCars, dayRows: dayRows0102 },
);
check(
  '2-12 기사 미기재 2줄 연속 문구 모두 파싱 (4585→4574 · 4602→4590, 4명)',
  parsedHolidayTwo.length === 4 &&
    ['권현태', '석성근'].every((name) => parsedHolidayTwo.some((r) => r.driverName === name && r.origCar === '4585호' && r.replaceCar === '4574호' && r.confirmed)) &&
    ['김대행', '최영현'].every((name) => parsedHolidayTwo.some((r) => r.driverName === name && r.origCar === '4602호' && r.replaceCar === '4590호' && r.confirmed)),
  JSON.stringify(parsedHolidayTwo.map((r) => [r.driverName, r.origCar, r.replaceCar, r.confirmed, r.reason])),
);
const parsedHolidayVariants = [
  ['9500/권현태기사 4585호 정비 -> 4574호 운행', '4585호', '4574호'],
  ['9500/권현태기사 4585호 정비휴차 -> 4574호 운행', '4585호', '4574호'],
  ['9500/석성근기사 85호 휴차 16호 운행', '4585호', '4516호'],
  ['9500/권현태기사 4585호 → 4574호 운행', '4585호', '4574호'],
];
parsedHolidayVariants.forEach(([text, orig, rep], index) => {
  const rows = parseDirectSwapText(text, { drivers: directory, knownCars });
  check(
    `2-13-${index + 1} 변형 문구 "${text}" → ${orig}→${rep}`,
    rows.length === 1 && rows[0].origCar === orig && rows[0].replaceCar === rep && rows[0].confirmed,
    JSON.stringify(rows.map((r) => [r.driverName, r.origCar, r.replaceCar, r.confirmed, r.reason])),
  );
});

// ── 3. 2자리 끝번호 자동 매칭 · 후보가 여럿이면 미확인 ───────────
check('3-1 85호 → 4585호 (유일)', resolveCarToken('85호', knownCars).car === '4585호');
check('3-2 16호 → 4516호 (유일)', resolveCarToken('16호', knownCars).car === '4516호');
check('3-3 90호 → 4590호 (유일)', resolveCarToken('90호', knownCars).car === '4590호');
const amb = resolveCarToken('02호', knownCars);
check('3-4 02호는 후보 2대(4502·4602) → 추정하지 않고 미확인', amb.ok === false && amb.car === '' && (amb.candidates ?? []).includes('4602호') && (amb.candidates ?? []).includes('4502호'), JSON.stringify(amb));
const ambDriver = resolveCarToken('02호', knownCars, ['4602호']);
check('3-5 기사 고정차가 4602호면 02호 → 4602호로 확정', ambDriver.ok === true && ambDriver.car === '4602호', JSON.stringify(ambDriver));
const unknown = resolveCarToken('33호', knownCars);
check('3-6 등록되지 않은 끝번호(33호) → 미확인', unknown.ok === false && unknown.car === '' && (unknown.candidates ?? []).length === 0, JSON.stringify(unknown));
const amb77 = resolveCarToken('77호', knownCars);
check('3-6b 끝번호 77호도 후보 2대(1677·4577) → 미확인', amb77.ok === false && amb77.car === '', JSON.stringify(amb77));
const parsedAmb = parseDirectSwapText('9500/모르는기사 02호 정비 16호 대차', { drivers: directory, knownCars });
check('3-7 모르는 기사 + 02호 → 기사·원차 미확인, 대차는 확인', parsedAmb.length === 1 && parsedAmb[0].driverMatched === false && parsedAmb[0].origOk === false && parsedAmb[0].replaceOk === true && parsedAmb[0].confirmed === false && parsedAmb[0].reason.includes('미확인'), JSON.stringify(parsedAmb[0]));

// ── 4. 미리보기 행 수동 수정(recomputeRow) ───────────────────────
const fixedRow = recomputeRow(
  { ...parsedAmb[0], driverId: 'u-driver-김대행', origCar: '4602호' },
  directory,
);
check('4-1 미확인 행에 기사·원차를 채우면 확인됨', fixedRow.confirmed === true && fixedRow.driverName === '김대행' && fixedRow.replaceCar === '4516호' && fixedRow.reason === '', JSON.stringify(fixedRow));
const clearedRow = recomputeRow({ ...fixedRow, replaceCar: '' }, directory);
check('4-2 대차 차량을 비우면 다시 미확인', clearedRow.confirmed === false && clearedRow.reason.includes('대차'), clearedRow.reason);

// ── 5. 기본 날짜 ─────────────────────────────────────────────────
const dec31Night = new Date(2026, 11, 31, 21, 0, 0);
check('5-1 12/31 저녁 · 내일(1/1) 배차표 있음 → 기본 날짜 2027-01-01', defaultSwapDate(SEED_DISPATCH, dec31Night) === '2027-01-01', defaultSwapDate(SEED_DISPATCH, dec31Night));
const fakeDispatch = { dates: [{ key: '2026-12-31' }] };
check('5-2 내일 배차표 없으면 오늘', defaultSwapDate(fakeDispatch, dec31Night) === '2026-12-31');

// ── 6. 기사 화면 대차 판정 (findActiveReplacement) ───────────────
const kwon = DEMO_PROFILES.find((p) => p.name === '권현태');
const directJan1 = {
  id: 'mt-direct-1',
  driver_id: kwon.id,
  driver_name: kwon.name,
  car: '4585호',
  category: '정비 대차',
  note: '정비 대차',
  date: '2027-01-01',
  status: '점검 중',
  replace_car: '4516호',
  admin_note: '정비 대차',
  unread_for_driver: false,
  updated_at: '2026-12-31T21:00:00+09:00',
  direct: true,
};
const q = (overrides) => ({
  maintenance: [directJan1],
  profileId: kwon.id,
  profileName: kwon.name,
  fixedCar: kwon.fixed_car,
  curKey: '2027-01-01',
  curCar: '4516호',
  ...overrides,
});
check('6-1 직접 대차 당일 · 배차표 차량이 대차 차량(4516호) → 대차 표시', findActiveReplacement(q({}))?.id === 'mt-direct-1');
check('6-2 직접 대차 당일 · 배차표 차량이 원차(4585호) → 대차 표시', findActiveReplacement(q({ curCar: '4585호' }))?.id === 'mt-direct-1');
check('6-3 다른 날(1/2) · 고정차 4585호 → 대차 아님', findActiveReplacement(q({ curKey: '2027-01-02', curCar: '4585호' })) === null);
check('6-4 직접 대차 당일이라도 다른 차(4559호) 배정 → 대차 아님', findActiveReplacement(q({ curCar: '4559호' })) === null);
check('6-5 휴무(-) → 대차 아님', findActiveReplacement(q({ curCar: '-' })) === null);
check('6-6 다른 기사 화면에는 안 보임', findActiveReplacement(q({ profileId: 'u-driver-song', profileName: '송준석', fixedCar: '4559호', curKey: '2027-01-01', curCar: '4559호' })) === null);
const doneJan1 = { ...directJan1, status: '완료', replace_car: '' };
check('6-7 정비 완료 후 → 대차 아님', findActiveReplacement(q({ maintenance: [doneJan1] })) === null);
const legacy = { ...directJan1, id: 'mt-legacy', direct: false, date: '2026-12-30', replace_car: '4588호' };
check('6-8 기사 요청 정비 대차는 다음 날(1/2)에도 유지 (기존 동작)', findActiveReplacement(q({ maintenance: [legacy], curKey: '2027-01-02', curCar: '4585호' }))?.id === 'mt-legacy');
const directJan1OnlyRep = { ...directJan1, id: 'mt-direct-2' };
check('6-9 날짜가 달라도 배차표 차량이 이미 대차 차량(4516호) → 표시', findActiveReplacement(q({ maintenance: [directJan1OnlyRep], curKey: '2027-01-02', curCar: '4516호' }))?.id === 'mt-direct-2');
const cars = replacementCars(directJan1, kwon.fixed_car);
check('6-10 대차 안내 문구용 원차→대차', cars.origCar === '4585호' && cars.replaceCar === '4516호', JSON.stringify(cars));

// ── 7. localStore 저장 · 새로고침 후 유지 · 기사 1/1 배차에 반영 ──
const memStore = {};
globalThis.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null),
  setItem: (k, v) => { memStore[k] = String(v); },
  removeItem: (k) => { delete memStore[k]; },
  clear: () => { Object.keys(memStore).forEach((k) => delete memStore[k]); },
  key: () => null,
  get length() { return Object.keys(memStore).length; },
};
const localStore = createLocalStore();
const admin = DEMO_PROFILES.find((p) => p.role === 'admin');
for (const row of parsed) {
  await localStore.createMaintenanceRequest({
    driver_id: row.driverId,
    driver_name: row.driverName,
    car: row.origCar,
    category: '정비 대차',
    note: '정비 대차',
    date: '2027-01-01',
    direct: true,
    status: '점검 중',
    replace_car: row.replaceCar,
    admin_note: '정비 대차',
    unread_for_driver: false,
  });
}
const storedRaw = JSON.parse(memStore['manibus.v1.maintenance'] ?? '[]');
check('7-1 localStorage에 4건 저장', storedRaw.length === 4, `count=${storedRaw.length}`);
check(
  '7-2 저장 필드: 점검 중 · direct · replace_car · admin_note · date',
  storedRaw.every(
    (m) =>
      m.status === '점검 중' &&
      m.direct === true &&
      m.category === '정비 대차' &&
      m.admin_note === '정비 대차' &&
      m.date === '2027-01-01' &&
      ['4516호', '4590호'].includes(m.replace_car),
  ),
  JSON.stringify(storedRaw[0]),
);
// 새로고침 시뮬레이션: 새 스토어 인스턴스가 같은 localStorage를 읽는다
const reloaded = createLocalStore();
const snap = await reloaded.fetchSnapshot(admin);
check('7-3 새로고침(새 스토어) 후에도 4건 유지', snap.maintenance.length === 4, `count=${snap.maintenance.length}`);

// 기사 화면: 권현태 1/1 배차(4516호)와 저장된 대차를 findActiveReplacement로 판정
const kwonDates = buildMyDatesForDriver('권현태', SEED_DISPATCH.dates);
const jan1Day = kwonDates.find((d) => d.key === '2027-01-01');
const kwonActive = findActiveReplacement({
  maintenance: snap.maintenance,
  profileId: kwon.id,
  profileName: kwon.name,
  fixedCar: kwon.fixed_car,
  curKey: '2027-01-01',
  curCar: jan1Day?.car,
});
const kwonCars = kwonActive ? replacementCars(kwonActive, kwon.fixed_car) : null;
check(
  '7-4 권현태 1/1 기사 화면 → 4516호 (대차 · 원차 4585호)',
  jan1Day?.car === '4516호' && kwonActive?.driver_name === '권현태' && kwonCars?.origCar === '4585호' && kwonCars?.replaceCar === '4516호',
  `cur=${jan1Day?.car} cars=${JSON.stringify(kwonCars)}`,
);
const kimDates = buildMyDatesForDriver('김대행', SEED_DISPATCH.dates);
const kimJan1 = kimDates.find((d) => d.key === '2027-01-01');
const kimActive = findActiveReplacement({
  maintenance: snap.maintenance,
  profileId: DEMO_PROFILES.find((p) => p.name === '김대행').id,
  profileName: '김대행',
  fixedCar: '4602호',
  curKey: '2027-01-01',
  curCar: kimJan1?.car,
});
check('7-5 김대행 1/1 기사 화면 → 4590호 (대차 · 원차 4602호)', kimJan1?.car === '4590호' && kimActive?.replace_car === '4590호' && kimActive?.car === '4602호', `cur=${kimJan1?.car} active=${JSON.stringify(kimActive && { car: kimActive.car, rep: kimActive.replace_car })}`);
// 1/2에는 원래 차량(4585호)으로 복귀 → 대차 표시 없음
const jan2Day = kwonDates.find((d) => d.key === '2027-01-02');
const kwonJan2 = findActiveReplacement({
  maintenance: snap.maintenance,
  profileId: kwon.id,
  profileName: kwon.name,
  fixedCar: kwon.fixed_car,
  curKey: '2027-01-02',
  curCar: jan2Day?.car,
});
check('7-6 권현태 1/2은 원차(4585호) 복귀 → 대차 아님', jan2Day?.car === '4585호' && kwonJan2 === null, `cur=${jan2Day?.car}`);

check('7-7 normalizeCar', normalizeCar('4585') === '4585호' && normalizeCar(' 4585호 ') === '4585호' && normalizeCar('-') === '');

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
