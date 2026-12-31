import { useEffect, useMemo, useState } from 'react';
import { PhotoZoomModal, type ZoomPhoto } from '../../components/PhotoZoomModal';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { StatusTag } from '../../components/StatusTag';
import { useApp } from '../../context/AppContext';
import { DEMO_PROFILES } from '../../data/seedStore';
import { dateKeyToDow, formatShortDateTime, shortLabel, toDateKey, todayKey } from '../../lib/date';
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
const DEFAULT_MEMO = '정비 대차';

function formatDirectDate(key: string): string {
  if (!key) return '';
  return `${key} (${shortLabel(key)} ${dateKeyToDow(key)})`;
}

export function MaintenancePage() {
  const { snapshot } = useApp();
  // 정비 요청 목록이 끝없이 쌓이지 않게 앞 5건 + 더보기/접기
  const maintShow = useShowMore(snapshot?.maintenance.length ?? 0);

  if (!snapshot) {
    return <p className="empty-msg">불러오는 중…</p>;
  }

  return (
    <>
      <section className="card">
        <div className="section-head">
          <h2>차량 정비 · 대차 관리</h2>
          <span className="count">{snapshot.maintenance.length}건</span>
        </div>
        <p className="caption" style={{ margin: 0 }}>
          대차 차량번호를 적고 반영하면 해당 기사님의 배차 카드가 원차 → 대차로 바뀌고, 정비
          완료를 누르면 기사님 홈 상단에 완료 알림 배너가 뜹니다.
        </p>
      </section>

      <DirectSwapCard />

      {snapshot.maintenance.length === 0 ? (
        <section className="card">
          <p className="empty-msg">접수된 정비 요청이 없어요.</p>
        </section>
      ) : (
        snapshot.maintenance.slice(0, maintShow.shown).map((item) => <MaintAdminCard key={item.id} item={item} />)
      )}
      <ShowMoreButton
        open={maintShow.open}
        hidden={maintShow.hidden}
        hasMore={maintShow.hasMore}
        onToggle={maintShow.toggle}
      />
    </>
  );
}

/** 기사 선택 드롭다운 (노선별 묶음 · 이름 · 고정차 표시) */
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
  const routes = Array.from(new Set(drivers.map((d) => d.route).filter(Boolean)));
  const noRoute = drivers.filter((d) => !d.route);
  return (
    <select
      id={id}
      className="field"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{placeholder ?? '기사를 선택하세요'}</option>
      {routes.map((route) => (
        <optgroup key={route} label={route}>
          {drivers
            .filter((d) => d.route === route)
            .map((d) => (
              <option key={d.id || d.name} value={d.id} disabled={!d.id}>
                {d.name}
                {d.fixed_car ? ` · ${d.fixed_car}` : ''}
              </option>
            ))}
        </optgroup>
      ))}
      {noRoute.map((d) => (
        <option key={d.id || d.name} value={d.id} disabled={!d.id}>
          {d.name}
        </option>
      ))}
    </select>
  );
}

/**
 * 관리자 직접 대차 등록 (2026-12-31 추가)
 * - 방식 A: 카톡 공지 문구를 붙여넣어 여러 건을 한 번에 분석 → 확인 → 일괄 등록
 * - 방식 B: 기사·원차·대차 차량을 직접 골라 바로 등록
 */
function DirectSwapCard() {
  const { snapshot, store, refresh, notify } = useApp();
  const [pasteText, setPasteText] = useState('');
  const [rows, setRows] = useState<DirectSwapRow[]>([]);
  const [swapDate, setSwapDate] = useState<string>(() => defaultSwapDate(snapshot?.dispatch));
  const [memo, setMemo] = useState(DEFAULT_MEMO);
  const [busy, setBusy] = useState(false);

  // 방식 B — 직접 선택 입력
  const [pickDriverId, setPickDriverId] = useState('');
  const [directOrig, setDirectOrig] = useState('');
  const [directReplace, setDirectReplace] = useState('');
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
    const parsed = parseDirectSwapText(pasteText, { drivers: directory, knownCars });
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

  const pickDirectDriver = (driverId: string) => {
    setPickDriverId(driverId);
    const picked = directory.find((d) => d.id === driverId);
    setDirectOrig(picked?.fixed_car ?? '');
  };

  const registerDirect = async () => {
    const picked = directory.find((d) => d.id === pickDriverId);
    if (!picked) {
      notify('기사를 선택해 주세요.');
      return;
    }
    const orig = normalizeCar(directOrig);
    const rep = normalizeCar(directReplace);
    if (!orig) {
      notify('원차 번호를 입력해 주세요.');
      return;
    }
    if (!rep) {
      notify('대차 차량번호를 입력해 주세요.');
      return;
    }
    if (!swapDate) {
      notify('대차를 적용할 날짜를 선택해 주세요.');
      return;
    }
    const memoText = memo.trim() || DEFAULT_MEMO;
    setDirectBusy(true);
    try {
      await store.createMaintenanceRequest({
        driver_id: picked.id,
        driver_name: picked.name,
        car: orig,
        category: DIRECT_CATEGORY,
        note: memoText,
        date: swapDate,
        direct: true,
        status: '점검 중',
        replace_car: rep,
        admin_note: memoText,
        unread_for_driver: false,
      });
      await refresh();
      notify(
        `${picked.name}님 대차(${orig} → ${rep})를 ${shortLabel(swapDate)} 배차에 등록했어요.`,
      );
      setPickDriverId('');
      setDirectOrig('');
      setDirectReplace('');
    } catch (error) {
      notify(error instanceof Error ? error.message : '대차 등록에 실패했어요.');
    } finally {
      setDirectBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="section-head">
        <h2>직접 대차 등록</h2>
        <span className="count">기사 요청 없이 관리자가 바로 등록</span>
      </div>
      <p className="caption" style={{ marginTop: 0 }}>
        카톡 공지 문구를 붙여넣고 <b>자동 분석</b>을 누르면 기사별 원차 → 대차를 정리해 드려요.
        등록하면 해당 기사님 배차 카드에 대차가 바로 표시됩니다.
      </p>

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
            placeholder={
              '예)\n@(마니버스) 9500/권현태기사 @(마니버스) 9500/석성근기사 85호 정비 16호 대차\n@(마니버스) 9500/김대행기사 @(마니버스) 9500/최영현기사 02호 정비 90호 대차'
            }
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
                      placeholder={row.origRaw ? `파싱: ${row.origRaw}` : '예: 4585호'}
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
                      placeholder={row.replaceRaw ? `파싱: ${row.replaceRaw}` : '예: 4516호'}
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
        <div className="form-row">
          <label className="field-label" htmlFor="direct-pick-driver">
            기사
          </label>
          <DriverSelect
            id="direct-pick-driver"
            drivers={directory}
            value={pickDriverId}
            onChange={pickDirectDriver}
          />
        </div>
        <div className="form-2col">
          <div className="form-row" style={{ marginBottom: 8 }}>
            <label className="field-label" htmlFor="direct-orig">
              원차 (정비)
            </label>
            <input
              id="direct-orig"
              className="field"
              type="text"
              inputMode="numeric"
              placeholder="기사 선택 시 자동 입력"
              value={directOrig}
              onChange={(event) => setDirectOrig(event.target.value)}
            />
          </div>
          <div className="form-row" style={{ marginBottom: 8 }}>
            <label className="field-label" htmlFor="direct-replace">
              대차 차량
            </label>
            <input
              id="direct-replace"
              className="field"
              type="text"
              inputMode="numeric"
              placeholder="예: 4516호"
              value={directReplace}
              onChange={(event) => setDirectReplace(event.target.value)}
            />
          </div>
        </div>
        <button
          type="button"
          className="btn btn-brand btn-block btn-sm"
          disabled={directBusy || busy}
          onClick={() => void registerDirect()}
        >
          {directBusy ? '등록 중…' : `대차 등록 (${shortLabel(swapDate)})`}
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
          placeholder="예: 4588호(예비차)"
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
          placeholder="예: 히터 모터 교체 완료, 고정차 복귀 가능"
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
