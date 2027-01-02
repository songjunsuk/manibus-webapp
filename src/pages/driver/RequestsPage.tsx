import { useState, type FormEvent } from 'react';
import { MonthCalendar } from '../../components/MonthCalendar';
import { MyOffCalendarCard } from '../../components/MyOffCalendarCard';
import { PhotoZoomModal, type ZoomPhoto } from '../../components/PhotoZoomModal';
import { LIST_PREVIEW_COUNT, ShowMoreButton } from '../../components/ShowMore';
import { StatusTag } from '../../components/StatusTag';
import { useApp } from '../../context/AppContext';
import { daysUntilKey, LEAVE_CANCEL_MIN_DAYS, parseDateKey, todayKey } from '../../lib/date';
import { compressImageFile } from '../../lib/image';
import { scrollAppToTop } from '../../lib/scrollTop';
import type { LeaveKind } from '../../types';

const SUB_KEY = 'manibus.driver.reqsub';
const MAINT_CATEGORIES = ['브레이크·하체', '타이어', '에어컨·히터', '전기·등화', '기타'];
const LEAVE_KINDS: LeaveKind[] = ['연차', '휴무', '대체휴무'];
const MAX_MAINT_PHOTOS = 3;

export function RequestsPage() {
  const { profile, snapshot, store, refresh, notify } = useApp();
  const [sub, setSub] = useState<'leave' | 'maint' | 'work'>(() => {
    try {
      const saved = sessionStorage.getItem(SUB_KEY);
      return saved === 'leave' || saved === 'maint' ? saved : 'work';
    } catch {
      return 'work';
    }
  });

  const today = todayKey();
  const { year: todayYear, month: todayMonth } = parseDateKey(today);
  const [calYear, setCalYear] = useState(todayYear);
  const [calMonth, setCalMonth] = useState(todayMonth);

  const [pick, setPick] = useState('');
  const [kind, setKind] = useState<LeaveKind>('연차');
  const [reason, setReason] = useState('');

  const [car, setCar] = useState(profile?.fixed_car ?? '4559호');
  const [category, setCategory] = useState(MAINT_CATEGORIES[2]);
  const [maintNote, setMaintNote] = useState('');
  const [maintPhotos, setMaintPhotos] = useState<string[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState<ZoomPhoto | null>(null);
  const [cancelingLeaveId, setCancelingLeaveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 내 신청 내역 · 정비 요청 목록이 끝없이 쌓이지 않게 앞 5건 + 더보기/접기
  const [showAllLeaves, setShowAllLeaves] = useState(false);
  const [showAllMaint, setShowAllMaint] = useState(false);

  if (!profile || !snapshot) {
    return <p className="empty-msg">불러오는 중…</p>;
  }

  const closedDates = snapshot.closedDates;
  // 날짜별 유효 신청 인원 (승인 + 대기, 반려 제외) — 관리자가 정한 허용 인원에 도달하면 마감
  const leaveCounts: Record<string, number> = {};
  snapshot.leaves.forEach((item) => {
    if (item.status === '반려') return;
    leaveCounts[item.date] = (leaveCounts[item.date] ?? 0) + 1;
  });
  const limitFor = (ds: string): number | null =>
    typeof snapshot.leaveLimits[ds] === 'number' ? snapshot.leaveLimits[ds] : null;
  const isDayFull = (ds: string) => {
    const limit = limitFor(ds);
    return limit !== null && (leaveCounts[ds] ?? 0) >= limit;
  };
  // 관리자 마감·10명 도달(자동 마감)·지난 날짜는 선택 해제된 것으로 취급합니다.
  const effectivePick =
    pick && pick >= today && !closedDates[pick] && !isDayFull(pick) ? pick : '';

  const changeSub = (next: 'leave' | 'maint' | 'work') => {
    setSub(next);
    // 서브탭을 바꾸면(같은 칸을 다시 눌러도) 화면 맨 위로
    scrollAppToTop();
    try {
      sessionStorage.setItem(SUB_KEY, next);
    } catch {
      // 무시
    }
  };

  const myLeaves = snapshot.leaves.filter(
    (item) => item.driver_id === profile.id || item.driver_name === profile.name,
  );
  const myMaintenance = snapshot.maintenance.filter(
    (item) => item.driver_id === profile.id || item.driver_name === profile.name,
  );

  const handleLeaveSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!effectivePick) {
      notify('열려 있는 날짜만 신청할 수 있어요.');
      return;
    }
    // 제출 직전 한 번 더 날짜별 허용 인원을 확인한다 (동시/중복 신청 방지)
    if (isDayFull(effectivePick)) {
      const limit = limitFor(effectivePick);
      notify(
        limit === 0
          ? `${effectivePick}는 신청을 받지 않는 날짜예요.`
          : `${effectivePick}는 ${limit}명 정원이 마감되었어요.`,
      );
      setPick('');
      return;
    }
    if (
      snapshot.leaves.some(
        (item) =>
          item.date === effectivePick &&
          item.status !== '반려' &&
          (item.driver_id === profile.id || item.driver_name === profile.name),
      )
    ) {
      notify(`${effectivePick}에는 이미 신청한 내역이 있어요.`);
      return;
    }
    setBusy(true);
    try {
      await store.createLeaveRequest({
        driver_id: profile.id,
        driver_name: profile.name,
        route: profile.route ?? '9500번',
        date: effectivePick,
        kind,
        reason: reason.trim() || '사유 미입력',
      });
      await refresh();
      notify(`${effectivePick} ${kind} 신청을 보냈어요.`);
      setPick('');
      setReason('');
    } catch (error) {
      notify(error instanceof Error ? error.message : '신청에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelLeave = async (id: string) => {
    setBusy(true);
    try {
      await store.cancelLeaveRequest(id, { id: profile.id, name: profile.name });
      await refresh();
      notify('연차·휴무 신청을 취소했어요.');
      setCancelingLeaveId(null);
    } catch (error) {
      notify(error instanceof Error ? error.message : '취소에 실패했어요.');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleMaintPhotoPick = async (picked: File[]) => {
    const images = picked.filter((file) => file.type.startsWith('image/'));
    if (images.length === 0) return;
    const room = MAX_MAINT_PHOTOS - maintPhotos.length;
    if (room <= 0) {
      notify(`사진은 최대 ${MAX_MAINT_PHOTOS}장까지 첨부할 수 있어요.`);
      return;
    }
    if (images.length > room) {
      notify(`사진은 최대 ${MAX_MAINT_PHOTOS}장까지 첨부돼요.`);
    }
    setPhotoBusy(true);
    try {
      const urls: string[] = [];
      for (const file of images.slice(0, room)) {
        urls.push(await compressImageFile(file));
      }
      setMaintPhotos((prev) => [...prev, ...urls].slice(0, MAX_MAINT_PHOTOS));
    } catch (error) {
      notify(error instanceof Error ? error.message : '사진을 처리하지 못했어요.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleMaintSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const note = maintNote.trim();
    if (!note) {
      notify('증상을 간단히 적어 주세요.');
      return;
    }
    setBusy(true);
    try {
      await store.createMaintenanceRequest({
        driver_id: profile.id,
        driver_name: profile.name,
        car: car.trim() || profile.fixed_car || '4559호',
        category,
        note,
        date: today,
        photos: maintPhotos,
      });
      await refresh();
      notify('정비 요청이 접수됐어요.');
      setMaintNote('');
      setMaintPhotos([]);
    } catch (error) {
      notify(error instanceof Error ? error.message : '접수에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="chip-row sub-tabs" role="group" aria-label="신청 구분">
        <button
          type="button"
          className={`chip${sub === 'work' ? ' active' : ''}`}
          aria-pressed={sub === 'work'}
          onClick={() => changeSub('work')}
        >
          내 근무
        </button>
        <button
          type="button"
          className={`chip${sub === 'leave' ? ' active' : ''}`}
          aria-pressed={sub === 'leave'}
          onClick={() => changeSub('leave')}
        >
          연차 신청
        </button>
        <button
          type="button"
          className={`chip${sub === 'maint' ? ' active' : ''}`}
          aria-pressed={sub === 'maint'}
          onClick={() => changeSub('maint')}
        >
          정비 요청
        </button>
      </div>

      {sub === 'leave' ? (
        <>
          <section className="card">
            <div className="section-head">
              <h2>날짜 선택 (열린 날만 신청 가능)</h2>
            </div>
            <MonthCalendar
              mode="driver"
              today={today}
              closedDates={closedDates}
              leaveCounts={leaveCounts}
              leaveLimits={snapshot.leaveLimits}
              year={calYear}
              month={calMonth}
              selectedDate={effectivePick}
              onSelectDate={(ds) => {
                if (ds < today) return;
                if (closedDates[ds]) {
                  notify(`${ds}는 관리자가 마감한 날짜예요.`);
                  return;
                }
                if (isDayFull(ds)) {
                  const limit = limitFor(ds);
                  notify(
                    limit === 0
                      ? `${ds}는 신청을 받지 않는 날짜예요.`
                      : `${ds}는 ${limit}명 정원이 마감됐어요. (반려로 자리가 나면 열립니다)`,
                  );
                  return;
                }
                setPick(ds);
              }}
              onChangeMonth={(year, month) => {
                setCalYear(year);
                setCalMonth(month);
              }}
            />
          </section>

          <section className="card">
            <div className="section-head">
              <h2>연차·휴무 신청서</h2>
            </div>
            <form onSubmit={handleLeaveSubmit}>
              <div className="form-row">
                <div className="selected-date-banner">
                  <span>선택 날짜</span>
                  <span
                    style={{ color: effectivePick ? 'var(--bus-red)' : 'var(--quiet)' }}
                  >
                    {effectivePick || '선택 안 됨'}
                  </span>
                </div>
              </div>
              <div className="form-row">
                <label className="field-label" htmlFor="leave-kind">
                  구분
                </label>
                <select
                  id="leave-kind"
                  className="field"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as LeaveKind)}
                >
                  {LEAVE_KINDS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-row">
                <label className="field-label" htmlFor="leave-reason">
                  사유
                </label>
                <input
                  id="leave-reason"
                  className="field"
                  type="text"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
              <button
                type="submit"
                className="btn btn-brand btn-block"
                disabled={!effectivePick || busy}
              >
                {effectivePick
                  ? `${effectivePick} ${kind} 신청 보내기`
                  : '위 달력에서 열린 날짜를 선택해 주세요'}
              </button>
            </form>
          </section>

          <section className="card">
            <div className="section-head">
              <h2>내 신청 내역</h2>
              <span className="count">{myLeaves.length}건</span>
            </div>
            {myLeaves.length === 0 ? (
              <p className="empty-msg">아직 신청한 내역이 없어요.</p>
            ) : (
              myLeaves.slice(0, showAllLeaves ? myLeaves.length : LIST_PREVIEW_COUNT).map((item) => {
                const canCancelStatus = item.status === '대기' || item.status === '승인';
                const remainingDays = daysUntilKey(item.date, today);
                const cancellable = canCancelStatus && remainingDays >= LEAVE_CANCEL_MIN_DAYS;
                const isCanceling = cancelingLeaveId === item.id;
                return (
                  <div className="list-row leave-row" key={item.id}>
                    <div className="row-main">
                      <div className="row-title">
                        {item.date} · {item.kind}
                      </div>
                      <div className="row-sub">
                        {item.route} · {item.reason}
                      </div>
                      {canCancelStatus && !cancellable && (
                        <div className="leave-cancel-note">취소 불가 (5일 전 마감)</div>
                      )}
                    </div>
                    <div className="row-right leave-actions">
                      <StatusTag status={item.status} />
                      {canCancelStatus &&
                        (isCanceling ? (
                          <div className="leave-cancel-confirm">
                            <button
                              type="button"
                              className="btn btn-fill btn-sm"
                              disabled={busy}
                              onClick={() => setCancelingLeaveId(null)}
                            >
                              돌아가기
                            </button>
                            <button
                              type="button"
                              className="btn btn-red btn-sm"
                              disabled={busy}
                              onClick={() => void handleCancelLeave(item.id)}
                            >
                              취소 확인
                            </button>
                          </div>
                        ) : cancellable ? (
                          <button
                            type="button"
                            className="btn btn-red btn-sm"
                            disabled={busy}
                            onClick={() => setCancelingLeaveId(item.id)}
                          >
                            취소
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-fill btn-sm"
                            disabled
                            title="신청일 5일 전까지만 취소할 수 있어요"
                          >
                            취소
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })
            )}
            <ShowMoreButton
              open={showAllLeaves}
              hidden={Math.max(0, myLeaves.length - LIST_PREVIEW_COUNT)}
              hasMore={myLeaves.length > LIST_PREVIEW_COUNT}
              onToggle={() => setShowAllLeaves((value) => !value)}
            />
          </section>
        </>
      ) : sub === 'maint' ? (
        <>
          <section className="card">
            <div className="section-head">
              <h2>차량 정비 요청하기</h2>
              <span className="tag tag-neutral">
                내 고정차 {profile.fixed_car ?? '미지정'}
              </span>
            </div>
            <form onSubmit={handleMaintSubmit}>
              <div className="form-2col form-row">
                <div>
                  <label className="field-label" htmlFor="maint-car">
                    차량 번호
                  </label>
                  <input
                    id="maint-car"
                    className="field"
                    type="text"
                    value={car}
                    onChange={(event) => setCar(event.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="maint-cat">
                    점검 항목
                  </label>
                  <select
                    id="maint-cat"
                    className="field"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                  >
                    {MAINT_CATEGORIES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <label className="field-label" htmlFor="maint-note">
                  증상 메모
                </label>
                <textarea
                  id="maint-note"
                  className="field"
                  placeholder="증상이나 이상 소리 등을 적어 주세요"
                  value={maintNote}
                  onChange={(event) => setMaintNote(event.target.value)}
                />
              </div>
              <div className="form-row">
                <label className="field-label" htmlFor="maint-photos">
                  사진 첨부 (선택 · 최대 {MAX_MAINT_PHOTOS}장)
                </label>
                <input
                  id="maint-photos"
                  className="field maint-photo-input"
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={photoBusy || maintPhotos.length >= MAX_MAINT_PHOTOS}
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = '';
                    void handleMaintPhotoPick(files);
                  }}
                />
                {maintPhotos.length > 0 && (
                  <div className="maint-photo-previews">
                    {maintPhotos.map((src, index) => (
                      <div className="maint-photo-thumb" key={index}>
                        <img src={src} alt={`첨부 사진 ${index + 1}`} />
                        <button
                          type="button"
                          className="maint-photo-remove"
                          aria-label={`첨부 사진 ${index + 1} 제거`}
                          onClick={() =>
                            setMaintPhotos((prev) => prev.filter((_, i) => i !== index))
                          }
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <p className="caption maint-photo-hint">
                  {photoBusy
                    ? '사진을 압축하는 중…'
                    : '사진은 자동으로 리사이즈·압축(최대 폭 1280px)되어 저장됩니다.'}
                </p>
              </div>
              <button type="submit" className="btn btn-brand btn-block" disabled={busy || photoBusy}>
                {busy ? '접수 중…' : '정비팀·관리자에게 요청 접수하기'}
              </button>
            </form>
          </section>

          <section className="card">
            <div className="section-head">
              <h2>내 정비 요청 · 대차 현황</h2>
              <span className="count">{myMaintenance.length}건</span>
            </div>
            {myMaintenance.length === 0 ? (
              <p className="empty-msg">접수한 정비 요청이 없어요.</p>
            ) : (
              myMaintenance.slice(0, showAllMaint ? myMaintenance.length : LIST_PREVIEW_COUNT).map((item) => {
                const metaLines = [`${item.note} (${item.date})`];
                if (item.replace_car && item.status !== '완료') {
                  metaLines.push(`대차 배정: ${item.replace_car}`);
                }
                if (item.admin_note) metaLines.push(`관리자 안내: ${item.admin_note}`);
                return (
                  <div className={`list-row maint-row${item.photos && item.photos.length > 0 ? ' has-photos' : ''}`} key={item.id}>
                    <div className="row-main">
                      <div className="row-title">
                        {item.car} · {item.category}
                      </div>
                      <div className="row-sub">{metaLines.join(' · ')}</div>
                      {item.photos && item.photos.length > 0 && (
                        <div className="maint-photos-row">
                          {item.photos.map((src, index) => (
                            <button
                              key={index}
                              type="button"
                              className="maint-thumb-btn"
                              aria-label={`${item.car} 정비 사진 ${index + 1} 크게 보기`}
                              onClick={() =>
                                setZoomPhoto({ src, title: `${item.car} · ${item.category} 사진 ${index + 1}` })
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
                );
              })
            )}
            <ShowMoreButton
              open={showAllMaint}
              hidden={Math.max(0, myMaintenance.length - LIST_PREVIEW_COUNT)}
              hasMore={myMaintenance.length > LIST_PREVIEW_COUNT}
              onToggle={() => setShowAllMaint((value) => !value)}
            />
          </section>
        </>
      ) : (
        <MyOffCalendarCard />
      )}
      <PhotoZoomModal photo={zoomPhoto} onClose={() => setZoomPhoto(null)} />
    </>
  );
}
