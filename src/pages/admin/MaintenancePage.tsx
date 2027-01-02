import { useEffect, useMemo, useRef, useState } from 'react';
import { DriverSearchSelect } from '../../components/DriverSearchSelect';
import { PhotoZoomModal, type ZoomPhoto } from '../../components/PhotoZoomModal';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { StatusTag } from '../../components/StatusTag';
import { useApp } from '../../context/AppContext';
import { DEMO_PROFILES } from '../../data/seedStore';
import { dateKeyToDow, formatShortDateTime, shortLabel, toDateKey, todayKey } from '../../lib/date';
import { scrollAppToTop } from '../../lib/scrollTop';
import {
  buildDriverDirectory,
  collectKnownCars,
  defaultSwapDate,
  normalizeCar,
  parseDirectSwapText,
  recomputeRow,
  type DirectSwapRow,
  type DriverDirectoryEntry,
} from '../../lib/directSwap';
import type { MaintenanceRequest } from '../../types';

const DIRECT_CATEGORY = '정비 대차';
const MAINT_SUB_KEY = 'manibus.admin.maintsub';

interface DirectSwapEntry {
  key: string;
  driverId: string;
  orig: string;
  replace: string;
}
const DEFAULT_MEMO = '정비 대차';

function formatDirectDate(key: string): string {
  if (!key) return '';
  return `${key} (${shortLabel(key)} ${dateKeyToDow(key)})`;
}

export function MaintenancePage() {
  const { snapshot } = useApp();
  const [sub, setSub] = useState<'register' | 'active'>(() => {
    try {
      return sessionStorage.getItem(MAINT_SUB_KEY) === 'active' ? 'active' : 'register';
    } catch {
      return 'register';
    }
  });
  const changeSub = (next: 'register' | 'active') => {
    setSub(next);
    // 서브탭을 바꾸면(같은 칸을 다시 눌러도) 화면 맨 위로
    scrollAppToTop();
    try {
      sessionStorage.setItem(MAINT_SUB_KEY, next);
    } catch {
      // 무시
    }
  };
  // 관리자 정비 탭에는 진행 중인 건만 보여 준다. '완료' 행은 기사 화면 알림·이력에서 계속 쓰므로 DB에는 그대로 둔다.
  const activeMaintenance = useMemo(
    () => (snapshot?.maintenance ?? []).filter((m) => m.status !== '완료'),
    [snapshot?.maintenance],
  );
  // 정비 요청 목록이 끝없이 쌓이지 않게 앞 5건 + 더보기/접기
  const maintShow = useShowMore(activeMaintenance.length);

  if (!snapshot) {
    return <p className="empty-msg">불러오는 중…</p>;
  }

  return (
    <>
      <div className="chip-row sub-tabs cols-2" role="group" aria-label="정비 구분">
        <button
          type="button"
          className={`chip${sub === 'register' ? ' active' : ''}`}
          aria-pressed={sub === 'register'}
          onClick={() => changeSub('register')}
        >
          등록
        </button>
        <button
          type="button"
          className={`chip${sub === 'active' ? ' active' : ''}`}
          aria-pressed={sub === 'active'}
          onClick={() => changeSub('active')}
        >
          진행 중
        </button>
      </div>

      {sub === 'register' ? (
        <DirectSwapCard />
      ) : (
        <>
          {activeMaintenance.length === 0 ? (
            <section className="card">
              <p className="empty-msg">진행 중인 정비 요청이 없어요.</p>
            </section>
          ) : (
            activeMaintenance.slice(0, maintShow.shown).map((item) => <MaintAdminCard key={item.id} item={item} />)
          )}
          <ShowMoreButton
            open={maintShow.open}
            hidden={maintShow.hidden}
            hasMore={maintShow.hasMore}
            onToggle={maintShow.toggle}
          />
        </>
      )}
    </>
  );
}

/** 기사 검색 선택 칸 (이름·초성·노선·차량번호로 찾아 탭 선택) */
function DriverSelect({
  id,
  drivers,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  drivers: DriverDirectoryEntry[];
  value: string;
  placeholder?: string;
  onChange: (driverId: string) => void;
}) {
  return (
    <DriverSearchSelect
      id={id}
      drivers={drivers}
      value={value}
      placeholder={placeholder}
      onChange={onChange}
    />
  );
}

/**
 * 관리자 직접 대차 등록 (2026-12-31 추가)
 * - 방식 A: 카톡 공지 문구를 붙여넣어 여러 건을 한 번에 분석 → 확인 → 일괄 등록
 * - 방식 B: 기사·원차·대차 차량을 직접 골라 바로 등록
 */
export function DirectSwapCard() {
  const { snapshot, store, refresh, notify } = useApp();
  const [pasteText, setPasteText] = useState('');
  const [rows, setRows] = useState<DirectSwapRow[]>([]);
  const [swapDate, setSwapDate] = useState<string>(() => defaultSwapDate(snapshot?.dispatch));
  const [memo, setMemo] = useState(DEFAULT_MEMO);
  const [busy, setBusy] = useState(false);

  // 방식 B — 직접 선택 입력 (기본 1행 · '+ 대차 추가'로 여러 행 일괄 등록)
  const [directRows, setDirectRows] = useState<DirectSwapEntry[]>([
    { key: 'dr-1', driverId: '', orig: '', replace: '' },
  ]);
  const directRowSeq = useRef(2);
  const [directBusy, setDirectBusy] = useState(false);

  const now = new Date();
  const today = todayKey();
  const tomorrow = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

  const directory = useMemo(
    () =>
      buildDriverDirectory(
        DEMO_PROFILES.filter((p) => p.role === 'driver').map((p) => ({
          id: p.id,
          name: p.name,
          route: p.route,
          fixed_car: p.fixed_car,
        })),
        snapshot?.dispatch,
      ),
    [snapshot?.dispatch],
  );
  const knownCars = useMemo(
    () => collectKnownCars(snapshot?.dispatch, directory),
    [snapshot?.dispatch, directory],
  );

  if (!snapshot) return null;

  const confirmedCount = rows.filter((r) => r.confirmed).length;
  const unconfirmedCount = rows.length - confirmedCount;

  const analyze = () => {
    const dayRows = snapshot?.dispatch.byDate?.[swapDate] ?? [];
    const parsed = parseDirectSwapText(pasteText, { drivers: directory, knownCars, dayRows });
    if (parsed.length === 0) {
      setRows([]);
      notify('대차 문구를 찾지 못했어요. 예: 9500/권현태기사 85호 정비 16호 대차');
      return;
    }
    setRows(parsed);
    const unconfirmed = parsed.filter((r) => !r.confirmed).length;
    notify(
      unconfirmed > 0
        ? `${parsed.length}건 분석 · 미확인 ${unconfirmed}건은 직접 골라 주세요.`
        : `${parsed.length}건 분석 완료 — 내용을 확인하고 등록해 주세요.`,
    );
  };

  const changeRowDriver = (key: string, driverId: string) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const picked = directory.find((d) => d.id === driverId);
        return recomputeRow(
          {
            ...row,
            driverId,
            driverName: picked ? picked.name : '',
            driverRoute: picked ? picked.route : '',
            origCar: row.origCar || picked?.fixed_car || '',
          },
          directory,
        );
      }),
    );
  };

  const changeRowCar = (key: string, field: 'origCar' | 'replaceCar', value: string) => {
    setRows((prev) =>
      prev.map((row) =>
        row.key === key ? recomputeRow({ ...row, [field]: value }, directory) : row,
      ),
    );
  };

  const removeRow = (key: string) => {
    setRows((prev) => prev.filter((row) => row.key !== key));
  };

  const registerBatch = async () => {
    if (rows.length === 0) {
      notify('먼저 카톡 문구를 붙여넣고 자동 분석을 눌러 주세요.');
      return;
    }
    const invalid = rows.find((r) => !r.confirmed);
    if (invalid) {
      notify(
        `미확인 항목을 먼저 채워 주세요: ${invalid.driverName || '기사 미확인'} · ${invalid.reason}`,
      );
      return;
    }
    if (!swapDate) {
      notify('대차를 적용할 날짜를 선택해 주세요.');
      return;
    }
    const memoText = memo.trim() || DEFAULT_MEMO;
    setBusy(true);
    try {
      let created = 0;
      let skipped = 0;
      for (const row of rows) {
        const duplicate = snapshot.maintenance.some(
          (m) =>
            m.status !== '완료' &&
            m.direct === true &&
            (m.driver_id === row.driverId || m.driver_name === row.driverName) &&
            m.date === swapDate &&
            normalizeCar(m.replace_car) === row.replaceCar,
        );
        if (duplicate) {
          skipped += 1;
          continue;
        }
        await store.createMaintenanceRequest({
          driver_id: row.driverId,
          driver_name: row.driverName,
          car: row.origCar,
          category: DIRECT_CATEGORY,
          note: memoText,
          date: swapDate,
          direct: true,
          status: '점검 중',
          replace_car: row.replaceCar,
          admin_note: memoText,
          unread_for_driver: false,
        });
        created += 1;
      }
      await refresh();
      notify(
        skipped > 0
          ? `${created}명 대차 등록 완료 · 이미 등록된 ${skipped}건은 건너뛰었어요.`
          : `${created}명 대차를 ${shortLabel(swapDate)} 배차에 등록했어요.`,
      );
      setRows([]);
      setPasteText('');
    } catch (error) {
      notify(error instanceof Error ? error.message : '대차 등록에 실패했어요.');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const updateDirectRow = (key: string, patch: Partial<DirectSwapEntry>) => {
    setDirectRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  };

  const pickDirectDriver = (key: string, driverId: string) => {
    const picked = directory.find((d) => d.id === driverId);
    updateDirectRow(key, { driverId, orig: picked?.fixed_car ?? '' });
  };

  const addDirectRow = () => {
    const key = `dr-${directRowSeq.current}`;
    directRowSeq.current += 1;
    setDirectRows((prev) => [...prev, { key, driverId: '', orig: '', replace: '' }]);
  };

  const removeDirectRow = (key: string) => {
    setDirectRows((prev) => (prev.length <= 1 ? prev : prev.filter((row) => row.key !== key)));
  };

  const registerDirect = async () => {
    if (!swapDate) {
      notify('대차를 적용할 날짜를 선택해 주세요.');
      return;
    }
    const prepared: Array<{ picked: DriverDirectoryEntry; orig: string; rep: string }> = [];
    for (let index = 0; index < directRows.length; index += 1) {
      const row = directRows[index];
      const picked = directory.find((d) => d.id === row.driverId);
      const prefix = directRows.length > 1 ? `${index + 1}번째 행: ` : '';
      if (!picked) {
        notify(`${prefix}기사를 선택해 주세요.`);
        return;
      }
      const orig = normalizeCar(row.orig);
      const rep = normalizeCar(row.replace);
      if (!orig) {
        notify(`${prefix}원차 번호를 입력해 주세요.`);
        return;
      }
      if (!rep) {
        notify(`${prefix}대차 차량번호를 입력해 주세요.`);
        return;
      }
      prepared.push({ picked, orig, rep });
    }
    const memoText = memo.trim() || DEFAULT_MEMO;
    setDirectBusy(true);
    let created = 0;
    try {
      for (const entry of prepared) {
        await store.createMaintenanceRequest({
          driver_id: entry.picked.id,
          driver_name: entry.picked.name,
          car: entry.orig,
          category: DIRECT_CATEGORY,
          note: memoText,
          date: swapDate,
          direct: true,
          status: '점검 중',
          replace_car: entry.rep,
          admin_note: memoText,
          unread_for_driver: false,
        });
        created += 1;
      }
      await refresh();
      if (prepared.length === 1) {
        const one = prepared[0];
        notify(
          `${one.picked.name}님 대차(${one.orig} → ${one.rep})를 ${shortLabel(swapDate)} 배차에 등록했어요.`,
        );
      } else {
        notify(`${created}건 대차를 ${shortLabel(swapDate)} 배차에 일괄 등록했어요.`);
      }
      setDirectRows([{ key: `dr-${directRowSeq.current++}`, driverId: '', orig: '', replace: '' }]);
    } catch (error) {
      notify(error instanceof Error ? error.message : '대차 등록에 실패했어요.');
      await refresh();
    } finally {
      setDirectBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="section-head">
        <h2>직접 대차 등록</h2>
      </div>

      <div className="form-row">
        <label className="field-label">대차 적용 날짜</label>
        <div className="chip-row" style={{ marginBottom: 8 }}>
          <button
            type="button"
            className={`chip${swapDate === today ? ' active' : ''}`}
            onClick={() => setSwapDate(today)}
          >
            오늘 {shortLabel(today)} ({dateKeyToDow(today)})
          </button>
          <button
            type="button"
            className={`chip${swapDate === tomorrow ? ' active' : ''}`}
            onClick={() => setSwapDate(tomorrow)}
          >
            내일 {shortLabel(tomorrow)} ({dateKeyToDow(tomorrow)})
          </button>
        </div>
        <input
          className="field"
          type="date"
          aria-label="대차 적용 날짜 직접 선택"
          value={swapDate}
          onChange={(event) => setSwapDate(event.target.value)}
        />
      </div>

      <div className="form-row">
        <label className="field-label" htmlFor="direct-swap-memo">
          메모 (기사님 안내)
        </label>
        <input
          id="direct-swap-memo"
          className="field"
          type="text"
          placeholder={DEFAULT_MEMO}
          value={memo}
          onChange={(event) => setMemo(event.target.value)}
        />
      </div>

      <div className="swap-block">
        <h3 className="swap-block-title">방식 A · 카톡 문구 붙여넣기</h3>
        <div className="form-row">
          <label className="field-label" htmlFor="direct-swap-text">
            카톡 대차 공지 문구
          </label>
          <textarea
            id="direct-swap-text"
            className="field"
            rows={3}
            value={pasteText}
            onChange={(event) => setPasteText(event.target.value)}
          />
        </div>
        <div className="action-pair" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn btn-fill btn-sm"
            disabled={busy || !pasteText.trim()}
            onClick={analyze}
          >
            자동 분석
          </button>
          <button
            type="button"
            className="btn btn-brand btn-sm"
            disabled={busy || rows.length === 0}
            onClick={() => void registerBatch()}
          >
            {busy ? '등록 중…' : `일괄 대차 등록${rows.length ? ` (${rows.length}명)` : ''}`}
          </button>
        </div>

        {rows.length > 0 && (
          <div className="swap-preview">
            <div className="swap-preview-head">
              <span>분석 결과 {rows.length}건</span>
              <span>
                확인 {confirmedCount} · 미확인 {unconfirmedCount}
              </span>
            </div>
            {rows.map((row) => (
              <div
                className={`swap-row${row.confirmed ? '' : ' unconfirmed'}`}
                key={row.key}
              >
                <div className="swap-row-head">
                  <span className={`tag ${row.confirmed ? 'tag-green' : 'tag-amber'}`}>
                    {row.confirmed ? '확인' : '미확인'}
                  </span>
                  <span className="swap-row-name">
                    {row.driverName
                      ? `${row.driverName}${row.driverRoute ? ` · ${row.driverRoute}` : ''}`
                      : '기사 미확인'}
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => removeRow(row.key)}
                  >
                    빼기
                  </button>
                </div>
                <div className="form-row" style={{ marginBottom: 8 }}>
                  <label className="field-label" htmlFor={`swap-driver-${row.key}`}>
                    기사
                  </label>
                  <DriverSelect
                    id={`swap-driver-${row.key}`}
                    drivers={directory}
                    value={row.driverId}
                    placeholder={
                      row.driverName && !row.driverMatched
                        ? `${row.driverName} — 일치하는 기사 없음`
                        : '기사를 선택하세요'
                    }
                    onChange={(driverId) => changeRowDriver(row.key, driverId)}
                  />
                </div>
                <div className="form-2col">
                  <div className="form-row" style={{ marginBottom: 8 }}>
                    <label className="field-label" htmlFor={`swap-orig-${row.key}`}>
                      원차 (정비)
                    </label>
                    <input
                      id={`swap-orig-${row.key}`}
                      className="field"
                      type="text"
                      inputMode="numeric"
                      placeholder={row.origRaw ? `파싱: ${row.origRaw}` : undefined}
                      value={row.origCar}
                      onChange={(event) =>
                        changeRowCar(row.key, 'origCar', event.target.value)
                      }
                    />
                  </div>
                  <div className="form-row" style={{ marginBottom: 8 }}>
                    <label className="field-label" htmlFor={`swap-rep-${row.key}`}>
                      대차 차량
                    </label>
                    <input
                      id={`swap-rep-${row.key}`}
                      className="field"
                      type="text"
                      inputMode="numeric"
                      placeholder={row.replaceRaw ? `파싱: ${row.replaceRaw}` : undefined}
                      value={row.replaceCar}
                      onChange={(event) =>
                        changeRowCar(row.key, 'replaceCar', event.target.value)
                      }
                    />
                  </div>
                </div>
                {!row.confirmed && row.reason && (
                  <p className="swap-row-reason">{row.reason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="swap-divider" />

      <div className="swap-block">
        <h3 className="swap-block-title">방식 B · 기사·차량 직접 선택</h3>
        {directRows.map((row, index) => (
          <div className="direct-swap-row" key={row.key}>
            <div className="form-row" style={{ marginBottom: 8 }}>
              <label className="field-label" htmlFor={`direct-pick-driver-${row.key}`}>
                기사
              </label>
              <div className="direct-row-head">
                <DriverSelect
                  id={`direct-pick-driver-${row.key}`}
                  drivers={directory}
                  value={row.driverId}
                  onChange={(driverId) => pickDirectDriver(row.key, driverId)}
                />
                {directRows.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-fill btn-sm direct-row-remove"
                    aria-label={`${index + 1}번째 대차 행 삭제`}
                    onClick={() => removeDirectRow(row.key)}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
            <div className="form-2col">
              <div className="form-row" style={{ marginBottom: 8 }}>
                <label className="field-label" htmlFor={`direct-orig-${row.key}`}>
                  원차 (정비)
                </label>
                <input
                  id={`direct-orig-${row.key}`}
                  className="field"
                  type="text"
                  inputMode="numeric"
                  value={row.orig}
                  onChange={(event) => updateDirectRow(row.key, { orig: event.target.value })}
                />
              </div>
              <div className="form-row" style={{ marginBottom: 8 }}>
                <label className="field-label" htmlFor={`direct-replace-${row.key}`}>
                  대차 차량
                </label>
                <input
                  id={`direct-replace-${row.key}`}
                  className="field"
                  type="text"
                  inputMode="numeric"
                  value={row.replace}
                  onChange={(event) => updateDirectRow(row.key, { replace: event.target.value })}
                />
              </div>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-fill btn-block btn-sm"
          disabled={directBusy || busy}
          onClick={addDirectRow}
        >
          + 대차 추가
        </button>
        <button
          type="button"
          className="btn btn-brand btn-block btn-sm"
          disabled={directBusy || busy}
          onClick={() => void registerDirect()}
        >
          {directBusy
            ? '등록 중…'
            : directRows.length > 1
              ? `일괄 대차 등록 (${directRows.length}건)`
              : `대차 등록 (${shortLabel(swapDate)})`}
        </button>
      </div>
    </section>
  );
}

function MaintAdminCard({ item }: { item: MaintenanceRequest }) {
  const { store, refresh, notify } = useApp();
  const [repCar, setRepCar] = useState(item.replace_car);
  const [memo, setMemo] = useState(item.admin_note);
  const [busy, setBusy] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState<ZoomPhoto | null>(null);

  useEffect(() => {
    setRepCar(item.replace_car);
    setMemo(item.admin_note);
  }, [item.replace_car, item.admin_note, item.updated_at]);

  const applyInspection = async () => {
    setBusy(true);
    try {
      await store.updateMaintenance(item.id, {
        status: '점검 중',
        replace_car: repCar.trim(),
        admin_note: memo.trim(),
        unread_for_driver: false,
      });
      await refresh();
      notify(`${item.driver_name}님 화면에 점검/대차 내용을 반영했어요.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : '반영에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const sendDone = async () => {
    setBusy(true);
    try {
      await store.updateMaintenance(item.id, {
        status: '완료',
        replace_car: '',
        admin_note: memo.trim() || `${item.category} 정비가 완료되었습니다.`,
        unread_for_driver: true,
      });
      await refresh();
      notify(`${item.driver_name}님에게 정비 완료 알림을 보냈어요.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : '처리에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <section className="card">
      <div className="list-row" style={{ paddingTop: 0 }}>
        <div className="row-main">
          <div className="row-title">
            {item.car} · {item.category} ({item.driver_name})
          </div>
          <div className="row-sub">
            {formatDirectDate(item.date)} · {item.note}
            {item.direct ? ' · 직접 대차' : ''}
            {item.updated_at ? ` · ${formatShortDateTime(item.updated_at)} 갱신` : ''}
          </div>
          {item.photos && item.photos.length > 0 && (
            <div className="maint-photos-row">
              {item.photos.map((src, index) => (
                <button
                  key={index}
                  type="button"
                  className="maint-thumb-btn"
                  aria-label={`${item.car} ${item.driver_name} 정비 사진 ${index + 1} 크게 보기`}
                  onClick={() =>
                    setZoomPhoto({
                      src,
                      title: `${item.car} · ${item.driver_name} 정비 사진 ${index + 1}`,
                    })
                  }
                >
                  <img src={src} alt={`${item.car} 정비 사진 ${index + 1}`} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="row-right">
          <StatusTag status={item.status} />
        </div>
      </div>

      <div className="form-row">
        <label className="field-label" htmlFor={`rep-${item.id}`}>
          대차 차량번호 (다른 차로 운행 시)
        </label>
        <input
          id={`rep-${item.id}`}
          className="field"
          type="text"
          value={repCar}
          onChange={(event) => setRepCar(event.target.value)}
        />
      </div>

      <div className="form-row">
        <label className="field-label" htmlFor={`memo-${item.id}`}>
          기사님 안내 / 완료 메모
        </label>
        <input
          id={`memo-${item.id}`}
          className="field"
          type="text"
          value={memo}
          onChange={(event) => setMemo(event.target.value)}
        />
      </div>

      <div className="action-pair">
        <button
          type="button"
          className="btn btn-fill btn-sm"
          disabled={busy}
          onClick={() => void applyInspection()}
        >
          대차·점검 중 반영
        </button>
        <button
          type="button"
          className="btn btn-green btn-sm"
          disabled={busy}
          onClick={() => void sendDone()}
        >
          정비 완료 알림 보내기
        </button>
      </div>
    </section>
    <PhotoZoomModal photo={zoomPhoto} onClose={() => setZoomPhoto(null)} />
    </>
  );
}
