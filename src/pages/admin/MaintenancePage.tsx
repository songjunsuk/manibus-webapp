import { useEffect, useState } from 'react';
import { PhotoZoomModal, type ZoomPhoto } from '../../components/PhotoZoomModal';
import { StatusTag } from '../../components/StatusTag';
import { useApp } from '../../context/AppContext';
import { formatShortDateTime } from '../../lib/date';
import type { MaintenanceRequest } from '../../types';

export function MaintenancePage() {
  const { snapshot } = useApp();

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

      {snapshot.maintenance.length === 0 ? (
        <section className="card">
          <p className="empty-msg">접수된 정비 요청이 없어요.</p>
        </section>
      ) : (
        snapshot.maintenance.map((item) => <MaintAdminCard key={item.id} item={item} />)
      )}
    </>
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
            {item.date} · {item.note}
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
