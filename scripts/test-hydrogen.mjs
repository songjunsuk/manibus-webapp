// 원창동 수소충전소 실시간 현황 (한국석유관리원 15133338 · 15161364) 단위 테스트
// 실행: npm run test:hydrogen  (node scripts/test-hydrogen.mjs)
// - supabase/functions/hydrogen-status/index.ts: 공공데이터포털 JSON 봉투(최상위 header/body·response 래퍼·
//   OpenAPI_ServiceResponse 오류 30) · 실측 필드 매핑 · 부분 성공(대기차량만) 정직 표시 · 60초 캐시 · CORS
// - src/lib/hydrogenClient.ts: 응답 파싱·원창 충전소 선택·칩 문구/색상·상세 표기·실패 시 null
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-hydrogen');
rmSync(tempDir, { recursive: true, force: true });
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [`export * from '${join('supabase/functions/hydrogen-status/index.ts')}';`].join('\n'),
);
await build({
  entryPoints: [entryFile],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outfile: outFile,
  logLevel: 'silent',
});

const fn = await import(pathToFileURL(outFile).href);

// 클라이언트(import.meta.env 접근은 try/catch 로 보호되어 Node 에서도 로드됨)
const clientFile = path.join(tempDir, 'client.ts');
const clientOut = path.join(tempDir, 'client.mjs');
writeFileSync(clientFile, `export * from '${join('src/lib/hydrogenClient.ts')}';`);
await build({
  entryPoints: [clientFile],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outfile: clientOut,
  logLevel: 'silent',
});
const client = await import(pathToFileURL(clientOut).href);

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

/* ─────────────────────────────────────────────────────────────
 * 1. 공공데이터포털 응답 파서
 * ───────────────────────────────────────────────────────────── */
{
  const waitBody = {
    header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' },
    body: {
      totalCount: 2,
      items: {
        item: [
          { chrstn_nm: '인천원창 수소충전소', wait_vhcle_alge: 6, wait_vhcle_alge_bus: 6, chrstn_mno: '2827520121HS2026018', wait_vhcle_alge_car: 0, last_mdfcn_dt: '20270101091026' },
          { chrstn_nm: '도봉수소충전소', wait_vhcle_alge: 0, wait_vhcle_alge_bus: 0, chrstn_mno: '1132020121HS2023024', wait_vhcle_alge_car: 0, last_mdfcn_dt: '20270101091026' },
        ],
      },
    },
  };
  const r1 = fn.parsePortalJson(waitBody);
  check('1-1 15161364 최상위 header/body 응답 파싱(성공 00)', r1.ok === true && r1.items.length === 2 && r1.totalCount === 2 && r1.items[0].chrstn_nm === '인천원창 수소충전소');

  const wrapped = { response: { header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' }, body: { totalCount: 1, items: { item: [{ chrstn_mno: 'X', chrstn_nm: '가짜' }] } } } };
  const r2 = fn.parsePortalJson(wrapped);
  check('1-2 response 래퍼 형식도 파싱 · 단건 item 객체 처리', r2.ok === true && r2.items.length === 1 && r2.items[0].chrstn_mno === 'X');

  const err30 = { OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnAuthMsg: '등록되지 않은 서비스키', returnReasonCode: '30' } } };
  const r3 = fn.parsePortalJson(err30);
  check(
    '1-3 403 오류 본문(OpenAPI_ServiceResponse · 코드 30) → 오류 코드·메시지 전달',
    r3.ok === false && r3.code === '30' && r3.message.includes('SERVICE_KEY_IS_NOT_REGISTERED_ERROR') && r3.message.includes('등록되지 않은 서비스키'),
    r3.ok ? 'ok' : `${r3.code} ${r3.message}`,
  );
  const r4 = fn.parsePortalJson({ header: { resultCode: '30', resultMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' }, body: {} });
  check('1-4 header.resultCode 30 → 오류', r4.ok === false && r4.code === '30');
  check('1-5 null·형식 오류 → INVALID_RESPONSE', fn.parsePortalJson(null).ok === false && fn.parsePortalJson({ nope: 1 }).code === 'INVALID_RESPONSE');
}

/* ─────────────────────────────────────────────────────────────
 * 2. 실측 필드 매핑 (2027-01-01 실호출 기준)
 * ───────────────────────────────────────────────────────────── */
{
  const waitRow = { chrstn_nm: '인천원창 수소충전소', wait_vhcle_alge: 7, wait_vhcle_alge_bus: 7, chrstn_mno: '2827520121HS2026018', wait_vhcle_alge_car: 0, last_mdfcn_dt: '20270101091026' };
  const w = fn.pickWaitInfo(waitRow);
  check(
    '2-1 15161364 실측 필드: chrstn_mno·chrstn_nm·wait_vhcle_alge(종합)·wait_vhcle_alge_bus·wait_vhcle_alge_car·last_mdfcn_dt',
    w.id === '2827520121HS2026018' && w.name === '인천원창 수소충전소' && w.waitAll === 7 && w.waitBus === 7 && w.waitCar === 0 &&
      w.collectedAt === '2027-01-01T09:10:26+09:00',
    JSON.stringify(w),
  );
  check('2-2 last_mdfcn_dt YYYYMMDDHHMMSS → ISO(+09:00) · 형식 다르면 원문 유지', fn.formatPortalDate('20270101091026') === '2027-01-01T09:10:26+09:00' && fn.formatPortalDate('2027-01-01') === '2027-01-01' && fn.formatPortalDate('') === '');

  const curRow = { chrstn_mno: '2827520121HS2026018', chrstn_nm: '인천원창 수소충전소', oper_sttus_nm: '운영중', oper_sttus_cd: 20, pos_sttus_nm: '영업중', pos_sttus_cd: 0, cnf_sttus_nm: '여유', cnf_sttus_cd: 1, tt_pressr: 960, wait_vhcle_alge: 0, prfect_elctc_posbl_alge: 3, last_mdfcn_dt: '20270101090500' };
  const st = fn.normalizeStation(curRow);
  check(
    '2-3 15133338 실측 필드: oper_sttus_nm/oper_sttus_cd·pos_sttus_nm·cnf_sttus_nm/cnf_sttus_cd·tt_pressr·wait_vhcle_alge·last_mdfcn_dt',
    st && st.id === '2827520121HS2026018' && st.name === '인천원창 수소충전소' && st.operStatus === '운영중' && st.operCode === '20' &&
      st.posStatus === '영업중' && st.congestion === '여유' && st.congestionCode === '1' && st.ttPressure === 960 && st.waitTotal === 0 &&
      st.statusUpdatedAt === '2027-01-01T09:05:00+09:00',
    st ? JSON.stringify(st) : 'null',
  );
  check('2-4 빈 행·이름/번호 없음 → null', fn.normalizeStation({}) === null);
}

/* ─────────────────────────────────────────────────────────────
 * 3. 업스트림 조합 · 부분 성공 · 핸들러
 * ───────────────────────────────────────────────────────────── */
{
  const realFetch = globalThis.fetch;
  const FAKE_KEY = 'TESTKEY-abcdef1234567890';
  const CURRENT_OK = {
    response: {
      header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' },
      body: { totalCount: 1, items: { item: [{ chrstn_mno: '2827520121HS2026018', chrstn_nm: '인천원창 수소충전소', oper_sttus_nm: '운영중', oper_sttus_cd: 20, pos_sttus_nm: '영업중', pos_sttus_cd: 0, cnf_sttus_nm: '여유', cnf_sttus_cd: 1, tt_pressr: 960, wait_vhcle_alge: 0, last_mdfcn_dt: '20270101090500' }] } },
    },
  };
  const WAIT_OK = {
    header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' },
    body: { totalCount: 1, items: { item: [{ chrstn_nm: '인천원창 수소충전소', wait_vhcle_alge: 2, wait_vhcle_alge_bus: 2, chrstn_mno: '2827520121HS2026018', wait_vhcle_alge_car: 0, last_mdfcn_dt: '20270101091026' }] } },
  };
  const ERR30 = { OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnAuthMsg: '등록되지 않은 서비스키', returnReasonCode: '30' } } };
  try {
    // 3-1 둘 다 정상
    const calls = [];
    globalThis.fetch = async (url) => {
      const u = String(url);
      calls.push(u);
      if (u.includes('h2nbiz_3/currentInfo')) return new Response(JSON.stringify(CURRENT_OK), { status: 200 });
      return new Response(JSON.stringify(WAIT_OK), { status: 200 });
    };
    const both = await fn.fetchHydrogenStatus(FAKE_KEY, '원창');
    check(
      '3-1 둘 다 정상 → 병합(운영·혼잡·TT압력 + 버스 대기·수집 시각) · serviceKey/numOfRows/pageNo/_type=json 전달',
      both.ok === true && both.payload.ok === true && both.payload.partial === undefined && both.payload.currentSourceOk === true && both.payload.waitSourceOk === true &&
        both.payload.count === 1 && both.payload.stations[0].operStatus === '운영중' && both.payload.stations[0].waitBus === 2 && both.payload.stations[0].waitAll === 2 &&
        both.payload.stations[0].collectedAt === '2027-01-01T09:10:26+09:00' &&
        calls.length === 2 && calls.every((u) => u.includes(`serviceKey=${FAKE_KEY}`) && u.includes('numOfRows=1000') && u.includes('pageNo=1') && u.includes('_type=json')),
      calls.length,
    );

    // 3-2 15133338 코드 30(키 미등록) + 대기차량 정상 → 부분 성공 정직 표시
    globalThis.fetch = async (url) => {
      if (String(url).includes('h2nbiz_3/currentInfo')) return new Response(JSON.stringify(ERR30), { status: 403 });
      return new Response(JSON.stringify(WAIT_OK), { status: 200 });
    };
    const partial = await fn.fetchHydrogenStatus(FAKE_KEY, '원창');
    check(
      '3-2 실시간정보 403 코드 30 · 대기차량 정상 → ok:false + partial:true (거짓 성공 금지) · 대기차량 API 의 원창 충전소만 반환',
      partial.ok === true && partial.payload.ok === false && partial.payload.partial === true && partial.payload.currentSourceOk === false &&
        String(partial.payload.currentError).includes('30') && partial.payload.waitSourceOk === true &&
        partial.payload.count === 1 && partial.payload.stations[0].name === '인천원창 수소충전소' && partial.payload.stations[0].operStatus === '' &&
        partial.payload.stations[0].waitBus === 2,
      JSON.stringify(partial.ok ? partial.payload : partial),
    );

    // 3-3 둘 다 실패 → 오류
    globalThis.fetch = async () => new Response(JSON.stringify(ERR30), { status: 403 });
    const bothFail = await fn.fetchHydrogenStatus(FAKE_KEY, '원창');
    check('3-3 둘 다 실패 → ok:false 오류(코드 30)', bothFail.ok === false && bothFail.code === '30' && bothFail.status === 502, JSON.stringify(bothFail));

    // 3-4 키 없음
    const noKey = await fn.fetchHydrogenStatus('', '원창');
    check('3-4 키 미설정 → NO_API_KEY', noKey.ok === false && noKey.code === 'NO_API_KEY');

    // 3-5 handler: CORS·캐시·부분 성공 본문·키 비노출·405
    globalThis.Deno = { env: { get: (k) => (k === 'DATA_GO_KR_BIS_KEY' ? FAKE_KEY : '') } };
    fn.clearHydrogenCache();
    let upstreamCalls = 0;
    globalThis.fetch = async (url) => {
      upstreamCalls += 1;
      if (String(url).includes('h2nbiz_3/currentInfo')) return new Response(JSON.stringify(ERR30), { status: 403 });
      return new Response(JSON.stringify(WAIT_OK), { status: 200 });
    };
    const opt = await fn.handler(new Request('https://x.test/functions/v1/hydrogen-status', { method: 'OPTIONS', headers: { Origin: 'https://songjunsuk.github.io' } }));
    const r1 = await fn.handler(new Request('https://x.test/functions/v1/hydrogen-status', { headers: { Origin: 'https://songjunsuk.github.io' } }));
    const t1 = await r1.text();
    const b1 = JSON.parse(t1);
    const r2 = await fn.handler(new Request('https://x.test/functions/v1/hydrogen-status'));
    const b2 = await r2.json();
    const r3 = await fn.handler(new Request('https://x.test/functions/v1/hydrogen-status', { method: 'POST' }));
    check(
      '3-5 handler: OPTIONS 204 + 허용 Origin ACAO · GET 200 소스별 상태 정직 표시 · 60초 캐시(cached:true, 업스트림 1회)',
      opt.status === 204 && opt.headers.get('Access-Control-Allow-Origin') === 'https://songjunsuk.github.io' &&
        (await fn.handler(new Request('https://x.test/f', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }))).headers.get('Access-Control-Allow-Origin') === null &&
        r1.status === 200 && r1.headers.get('Access-Control-Allow-Origin') === 'https://songjunsuk.github.io' &&
        b1.source === 'kpetro_hydrogen' && b1.ok === false && b1.partial === true && b1.query === '원창' && b1.count === 1 && b1.stations[0].waitBus === 2 &&
        b2.cached === true && upstreamCalls === 2 && fn.CACHE_TTL_MS === 60000 &&
        !t1.includes(FAKE_KEY) && r3.status === 405,
      `upstream=${upstreamCalls}`,
    );
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.Deno;
    fn.clearHydrogenCache();
  }
}

/* ─────────────────────────────────────────────────────────────
 * 4. 클라이언트
 * ───────────────────────────────────────────────────────────── */
{
  check(
    '4-1 기본 주소·요청 URL(?q=원창)',
    client.HYDROGEN_DEFAULT_URL === 'https://hvpnpldmqngbjuhytutq.supabase.co/functions/v1/hydrogen-status' &&
      client.HYDROGEN_STATION_QUERY === '원창' && client.HYDROGEN_STATION_LABEL === '원창동' &&
      client.buildHydrogenUrl(client.HYDROGEN_DEFAULT_URL, '원창') === `${client.HYDROGEN_DEFAULT_URL}?q=%EC%9B%90%EC%B0%BD` &&
      client.getHydrogenUrl() === client.HYDROGEN_DEFAULT_URL,
  );

  const stationFull = { id: '2827520121HS2026018', name: '인천원창 수소충전소', operStatus: '운영중', operCode: '20', posStatus: '영업중', congestion: '여유', congestionCode: '1', ttPressure: 960, waitTotal: 0, waitAll: 0, waitBus: 0, waitCar: 0, collectedAt: '2027-01-01T09:10:26+09:00', statusUpdatedAt: '2027-01-01T09:05:00+09:00' };
  const stationPartial = { ...stationFull, operStatus: '', posStatus: '', congestion: '', ttPressure: null, waitTotal: null, waitAll: 7, waitBus: 7, waitCar: 0, statusUpdatedAt: '' };
  const snapFull = client.parseHydrogenResponse({ ok: true, source: 'kpetro_hydrogen', updatedAt: '2027-01-01T00:05:00.000Z', query: '원창', count: 1, totalStations: 250, currentSourceOk: true, waitSourceOk: true, stations: [stationFull] });
  const snapPartial = client.parseHydrogenResponse({ ok: false, partial: true, source: 'kpetro_hydrogen', updatedAt: '2027-01-01T00:05:00.000Z', query: '원창', count: 1, currentSourceOk: false, currentError: '30: SERVICE_KEY_IS_NOT_REGISTERED_ERROR', waitSourceOk: true, stations: [stationPartial] });
  check(
    '4-2 응답 파싱: 완전 성공·부분 성공 모두 허용 · 다른 source/형식 거부',
    snapFull && snapFull.currentSourceOk === true && snapFull.stations.length === 1 && snapFull.stations[0].ttPressure === 960 &&
      snapPartial && snapPartial.currentSourceOk === false && snapPartial.partial === undefined && String(snapPartial.currentError).includes('30') && snapPartial.stations[0].waitBus === 7 &&
      client.parseHydrogenResponse({ ok: true, source: 'other', stations: [] }) === null &&
      client.parseHydrogenResponse({ ok: false, source: 'kpetro_hydrogen', stations: [] }) === null &&
      client.parseHydrogenResponse(null) === null,
  );

  // 4-3 fetch: 성공·실패(500·예외·타임아웃) → null
  let calledUrl = '';
  const okRes = { ok: true, source: 'kpetro_hydrogen', updatedAt: '2027-01-01T00:05:00.000Z', query: '원창', currentSourceOk: true, waitSourceOk: true, stations: [stationFull] };
  const got = await client.fetchHydrogenStatus({ fetchImpl: async (u) => { calledUrl = String(u); return new Response(JSON.stringify(okRes), { status: 200 }); } });
  const fail500 = await client.fetchHydrogenStatus({ fetchImpl: async () => new Response('x', { status: 500 }) });
  const failThrow = await client.fetchHydrogenStatus({ fetchImpl: async () => { throw new Error('boom'); } });
  const t0 = Date.now();
  const failTimeout = await client.fetchHydrogenStatus({ timeoutMs: 25, fetchImpl: (_u, init) => new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  check(
    '4-3 fetchHydrogenStatus: 성공 스냅샷 · 500/예외/타임아웃 → null(조용히 숨김)',
    got && got.stations.length === 1 && calledUrl === `${client.HYDROGEN_DEFAULT_URL}?q=%EC%9B%90%EC%B0%BD` &&
      fail500 === null && failThrow === null && failTimeout === null && Date.now() - t0 < 1000,
  );

  const otherStation = { ...stationFull, id: 'other', name: '도봉수소충전소' };
  check(
    '4-4 원창 충전소 선택(이름에 원창 우선) · 없으면 첫 항목 · 빈 목록 null',
    client.pickHydrogenStation(snapFull)?.name === '인천원창 수소충전소' &&
      client.pickHydrogenStation({ ...snapFull, stations: [otherStation, stationFull] })?.name === '인천원창 수소충전소' &&
      client.pickHydrogenStation({ ...snapFull, stations: [otherStation] })?.name === '도봉수소충전소' &&
      client.pickHydrogenStation({ ...snapFull, stations: [] }) === null && client.pickHydrogenStation(null) === null,
  );

  check(
    '4-5 칩 문구: 운영 정보 있으면 "⛽ 원창동 · 운영중 · 여유 · 버스 0대" · 없으면 "⛽ 원창동 · 버스 7대 대기"',
    client.hydrogenChipText(stationFull) === '⛽ 원창동 · 운영중 · 여유 · 버스 0대' &&
      client.hydrogenChipText(stationPartial) === '⛽ 원창동 · 버스 7대 대기' &&
      client.hydrogenChipText({ ...stationPartial, waitBus: 1, waitCar: 2 }) === '⛽ 원창동 · 버스 1대 대기 · 승용 2대' &&
      client.hydrogenChipText(null) === '',
    `${client.hydrogenChipText(stationFull)} | ${client.hydrogenChipText(stationPartial)}`,
  );

  check(
    '4-6 칩 색상: 여유=ok · 보통·버스1=warn · 영업마감·T/T교체·혼잡·버스3+=alert',
    client.hydrogenChipSeverity(stationFull) === 'ok' &&
      client.hydrogenChipSeverity({ ...stationFull, congestion: '보통', waitBus: 1 }) === 'warn' &&
      client.hydrogenChipSeverity({ ...stationFull, operStatus: '영업마감' }) === 'alert' &&
      client.hydrogenChipSeverity({ ...stationFull, posStatus: 'T/T교체' }) === 'alert' &&
      client.hydrogenChipSeverity({ ...stationFull, congestion: '혼잡' }) === 'alert' &&
      client.hydrogenChipSeverity(stationPartial) === 'alert' &&
      client.hydrogenChipSeverity({ ...stationPartial, waitBus: 1, waitAll: 1 }) === 'warn' &&
      client.hydrogenChipSeverity(null) === 'ok',
  );

  // 4-8~4-10 노선별 충전소 목표 (2027-01-02 신흥·송도 추가)
  const targets1400 = client.hydrogenTargetsForRoute('1400번');
  const targetsOther = ['9500번', '1000번', '1500번', undefined].map((r) => client.hydrogenTargetsForRoute(r));
  check(
    '4-8 노선별 충전소: 1400번 → 신흥(2811020121HS2025028)·송도(2818520121HS2025040) 2곳 · 9500·1000·1500번은 원창동 1곳 그대로',
    client.isHydrogen1400Route('1400번') === true && client.isHydrogen1400Route('1400') === true && client.isHydrogen1400Route('9500번') === false &&
      targets1400.length === 2 &&
      targets1400[0].key === 'sinheung' && targets1400[0].query === '신흥' && targets1400[0].label === '신흥' && targets1400[0].stationId === '2811020121HS2025028' &&
      targets1400[1].key === 'songdo' && targets1400[1].query === '송도' && targets1400[1].label === '송도' && targets1400[1].stationId === '2818520121HS2025040' &&
      targetsOther.every((list) => list.length === 1 && list[0].key === 'wonchang' && list[0].query === '원창' && list[0].label === '원창동' && list[0].stationId === undefined),
    targets1400.map((t) => `${t.label}/${t.stationId}`).join(' | '),
  );
  const songdoGas = { ...stationPartial, id: '2818520121HS2024012', name: '하이버스 인천송도(기체) 수소충전소', waitBus: 0, waitAll: 0, waitCar: 0 };
  const songdoMain = { ...stationPartial, id: '2818520121HS2025040', name: '하이버스 인천송도 수소충전소', waitBus: 2, waitAll: 3, waitCar: 1 };
  const sinheung = { ...stationPartial, id: '2811020121HS2025028', name: '하이버스 인천신흥 수소충전소', waitBus: 5, waitAll: 14, waitCar: 9 };
  const mixedSnap = { ...snapPartial, stations: [songdoGas, songdoMain] };
  check(
    '4-9 pickHydrogenStationForTarget: 송도는 (기체) 행 말고 본 행(2818520121HS2025040) 우선 · 신흥은 이름 매칭 · 없으면 첫 항목 · 빈 목록 null',
    client.pickHydrogenStationForTarget(mixedSnap, targets1400[1])?.id === '2818520121HS2025040' &&
      client.pickHydrogenStationForTarget(mixedSnap, targets1400[1])?.waitBus === 2 &&
      client.pickHydrogenStationForTarget({ ...snapPartial, stations: [songdoGas, songdoMain] }, targets1400[0])?.id === '2818520121HS2024012' &&
      client.pickHydrogenStationForTarget({ ...snapPartial, stations: { length: 0 } }, targets1400[1]) === null &&
      client.pickHydrogenStationForTarget({ ...snapPartial, stations: [sinheung] }, targets1400[0])?.id === '2811020121HS2025028' &&
      client.pickHydrogenStationForTarget({ ...snapPartial, stations: [songdoGas] }, { key: 'songdo', query: '송도', label: '송도' })?.id === '2818520121HS2024012' &&
      client.pickHydrogenStationForTarget(null, targets1400[0]) === null,
  );
  check(
    '4-10 칩 문구 라벨 바꿔쓰기: 신흥 "⛽ 신흥 · 버스 5대 대기 · 승용 9대" · 송도(운영정보 있음) "⛽ 송도 · 운영중 · 여유 · 버스 0대" · 기본 라벨은 기존 원창동 그대로',
    client.hydrogenChipText(sinheung, '신흥') === '⛽ 신흥 · 버스 5대 대기 · 승용 9대' &&
      client.hydrogenChipText(stationFull, '송도') === '⛽ 송도 · 운영중 · 여유 · 버스 0대' &&
      client.hydrogenChipText(stationPartial) === '⛽ 원창동 · 버스 7대 대기' &&
      client.hydrogenChipText(songdoMain, '송도') === '⛽ 송도 · 버스 2대 대기 · 승용 1대',
    `${client.hydrogenChipText(sinheung, '신흥')} | ${client.hydrogenChipText(songdoMain, '송도')}`,
  );

  const now = new Date('2027-01-01T09:20:00+09:00');
  check(
    '4-7 상세 표기: 갱신 시각(실시간정보 우선, 없으면 대기 수집 시각) · TT 압력 · KST 시각',
    client.hydrogenUpdatedLabel(stationFull, now) === '09:05 갱신' &&
      client.hydrogenUpdatedLabel(stationPartial, now) === '09:10 수집' &&
      client.hydrogenUpdatedLabel({ ...stationFull, statusUpdatedAt: '', collectedAt: '' }, now) === '' &&
      client.hydrogenPressureText(stationFull) === '960' && client.hydrogenPressureText(stationPartial) === '정보 없음' &&
      client.formatHydrogenTime('2027-01-01T09:10:26+09:00', now) === '09:10' &&
      client.formatHydrogenTime('2027-01-02T01:05:00+09:00', now) === '1/2 01:05' &&
      client.formatHydrogenTime('', now) === '' && client.formatHydrogenTime('nope', now) === '',
    `${client.hydrogenUpdatedLabel(stationFull, now)} | ${client.hydrogenUpdatedLabel(stationPartial, now)}`,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 5. 화면 연결 · 서비스워커
 * ───────────────────────────────────────────────────────────── */
{
  const page = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
  const rowStart = page.indexOf('<div className="day-lookup-row">');
  const chipIndex = page.indexOf('h2-chip', rowStart);
  const rowEnd = page.indexOf('</div>', chipIndex);
  const allDispatch = readFileSync(path.join(root, 'src/pages/driver/AllDispatchPage.tsx'), 'utf8');
  const lookupInputIndex = allDispatch.indexOf('id="driver-day-lookup"');
  check(
    '5-1 기사 홈: .day-lookup-row 자리에 노선별 수소충전소 칩(9500·1000·1500번 원창동 1곳 / 1400번 신흥·송도 2곳) · 탭하면 상세 펼침 · 날짜로 내 배차 조회 칸은 전체 배차 탭 맨 위로 이동',
    rowStart > 0 && chipIndex > rowStart && chipIndex < rowEnd &&
      !page.includes('driver-day-lookup') &&
      lookupInputIndex > 0 && lookupInputIndex < allDispatch.indexOf('전체 노선 배차표') &&
      page.indexOf('{hydrogenStations.map(({ target, station })') > rowStart &&
      page.indexOf('h2-detail') > rowEnd &&
      page.includes('hydrogenChipText(station, target.label)') && page.includes('hydrogenChipSeverity(station)') &&
      page.includes('aria-expanded={hydrogenOpenKey === target.key}') &&
      page.includes('hydrogenStations.map(({ target, station })') &&
      page.includes('h2-detail') && page.includes('station.operStatus') && page.includes('station.waitBus') &&
      page.includes('hydrogenPressureText(station)') && page.includes('hydrogenUpdatedLabel(station, now)') &&
      page.includes('fetchHydrogenStatus({ query: target.query })') && page.includes('HYDROGEN_POLL_INTERVAL_MS') &&
      page.includes('hydrogenTargetsForRoute(hydrogenRoute)') && page.includes('pickHydrogenStationForTarget(snapshot, target)') &&
      !page.includes('pickHydrogenStation(hydrogen)'),
  );
  const css = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
  check(
    '5-2 CSS: h2-chip 색상 ok/warn/alert · 상세 2열 그리드 · day-lookup-row 는 flex-wrap 으로 좁은 화면에서 줄바꿈',
    /\.h2-chip\.is-ok/.test(css) && /\.h2-chip\.is-warn/.test(css) && /\.h2-chip\.is-alert/.test(css) &&
      /\.h2-detail-grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/.test(css) &&
      /\.day-lookup-row \{[^}]*flex-wrap: wrap/.test(css),
  );
  const sw = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  check("5-3 sw.js 캐시 manibus-shell-v57", sw.includes("const CACHE_NAME = 'manibus-shell-v57'"));
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  check('5-4 package.json 에 test:hydrogen 스크립트 등록', pkg.scripts['test:hydrogen'] === 'node scripts/test-hydrogen.mjs');
  const fnSrc = readFileSync(path.join(root, 'supabase/functions/hydrogen-status/index.ts'), 'utf8');
  check(
    '5-5 Edge Function: data.go.kr 키는 DATA_GO_KR_BIS_KEY 환경변수로만 · 하드코딩 없음 · 두 서비스 URL 포함',
    fnSrc.includes("denoEnv('DATA_GO_KR_BIS_KEY')") && !/serviceKey\s*[:=]\s*['"][A-Za-z0-9%]{20,}/.test(fnSrc) &&
      fnSrc.includes('h2nbiz_3/currentInfo') && fnSrc.includes('h2nbiz_5/waitVhcleInfo'),
  );
}

rmSync(tempDir, { recursive: true, force: true });
const fails = results.filter((r) => r.startsWith('FAIL'));
for (const r of results) console.log(r);
console.log(`\n${results.length - fails.length}/${results.length} passed`);
if (fails.length > 0) process.exit(1);
