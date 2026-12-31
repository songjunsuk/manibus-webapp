import { useEffect, useMemo, useState } from 'react';
import { AmendedDispatchModal } from '../../components/AmendedDispatchModal';
import { DispatchBoard, visibleNoteText } from '../../components/DispatchBoard';
import { Icon } from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import {
  dateKeyToDow,
  ddayLabel,
  formatShortDateTime,
  parseTrip,
  resolveAutoDisplayDate,
  shortLabel,
  toDateKey,
} from '../../lib/date';
import { buildDayAlarms, departureAlarmTitle } from '../../lib/alarmSchedule';
import { findActiveReplacement, replacementCars } from '../../lib/directSwap';
import { noticeContent, noticeMeta, noticeSummary, pickImportantNotice } from '../../lib/notice';
import { loadTurnaroundFlags, resolveDriverTurnaround } from '../../lib/turnaround';
import { ROUTE_NAMES, type AmendedDispatch, type MyDay } from '../../types';

const DATE_KEY = 'manibus.driver.date';

export function DispatchPage({ onOpenNotices }: { onOpenNotices: () => void }) {
  const { profile, snapshot, store, refresh, alarm, setAlarmEnabled, notify } = useApp();
  const [now, setNow] = useState(() => new Date());
  // 사용자가 날짜 칩으로 직접 고른 날짜(세션 동안 유지). 없으면 자동 표시 날짜를 따른다.
  const [manualDate, setManualDate] = useState<string>(() => {
    try {
      return sessionStorage.getItem(DATE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  // 전체 탭 없음 — 로그인 기사의 소속 노선을 기본 선택(맨 앞)으로 둔다.
  const myRoute: string =
    profile?.route && (ROUTE_NAMES as string[]).includes(profile.route)
      ? profile.route
      : '9500번';
  const [routeFilter, setRouteFilter] = useState<string>(myRoute);
  const [zoomSheet, setZoomSheet] = useState<AmendedDispatch | null>(null);

  // 30초마다 + 화면 복귀 시 기기 로컬 시각을 다시 읽어 마지막 회차 종료 후 다음 날로 자동 전환
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  const today = toDateKey(now);
  const myDates = useMemo(() => snapshot?.dispatch.myDates ?? [], [snapshot]);
  const autoDisplay = useMemo(() => resolveAutoDisplayDate(myDates, now), [myDates, now]);

  if (!profile || !snapshot) {
    return <p className="empty-msg">배차 정보를 불러오는 중…</p>;
  }

  const selectDate = (key: string) => {
    setManualDate(key);
    try {
      sessionStorage.setItem(DATE_KEY, key);
    } catch {
      // 무시
    }
  };

  // 날짜 선택 칸: 기기 로컬 날짜 기준 정확히 4개(어제 · 오늘 · 내일 · 모레)
  const dayChips = [
    { delta: -1, rel: '어제' },
    { delta: 0, rel: '오늘' },
    { delta: 1, rel: '내일' },
    { delta: 2, rel: '모레' },
  ].map(({ delta, rel }) => {
    const key = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta));
    const day = myDates.find((d) => d.key === key);
    return { key, label: shortLabel(key), dow: dateKeyToDow(key), rel, type: day?.type ?? '' };
  });
  const manualValid = Boolean(manualDate && dayChips.some((c) => c.key === manualDate));
  const autoKey = dayChips.some((c) => c.key === autoDisplay.key) ? autoDisplay.key : today;
  const curKey = manualValid ? manualDate : autoKey;
  const cur: MyDay | undefined = myDates.find((d) => d.key === curKey);
  // 자동 전환으로 다음 날 일정을 보여 주는 중인지 (작은 배지로 오늘과 구분)
  const showNextBadge = Boolean(
    autoDisplay.autoAdvanced && cur && cur.key === autoDisplay.key && cur.key !== today,
  );
  // 관리자가 올린 최신 수정 배차표 이미지
  const latestAmended = snapshot.amendedDispatches?.[0] ?? null;

  const myMaintenance = snapshot.maintenance.filter(
    (m) => m.driver_id === profile.id || m.driver_name === profile.name,
  );
  const unreadDone = myMaintenance.filter(
    (m) => m.status === '완료' && m.unread_for_driver,
  );
  const activeReplacement = findActiveReplacement({
    maintenance: myMaintenance,
    profileId: profile.id,
    profileName: profile.name,
    fixedCar: profile.fixed_car,
    curKey,
    curCar: cur?.car,
  });
  const replaceInfo = activeReplacement
    ? replacementCars(activeReplacement, profile.fixed_car)
    : null;
  const isReplacement = Boolean(
    cur && activeReplacement && replaceInfo && replaceInfo.replaceCar,
  );
  const carDisplay = cur
    ? isReplacement && replaceInfo
      ? `${replaceInfo.replaceCar} (대차 · 원차 ${replaceInfo.origCar || cur.car})`
      : cur.car
    : '';
  const heroBadge = isReplacement
    ? '대차 운행'
    : cur
      ? cur.type === '오전'
        ? '오전 근무'
        : cur.type === '오후'
          ? '오후 근무'
          : cur.type
      : '';

  const routeOrder =
    snapshot.dispatch.routeOrder && snapshot.dispatch.routeOrder.length > 0
      ? snapshot.dispatch.routeOrder
      : [...ROUTE_NAMES];
  // 로그인 기사의 노선을 맨 앞으로 정렬 (없으면 기본 순서 9500·1000·1400·1500)
  const driverRouteOrder = [
    myRoute,
    ...routeOrder.filter((name) => name !== myRoute),
  ];
  const dayBoard = snapshot.dispatch.dates?.find((d) => d.key === curKey);
  const heroNote = visibleNoteText(cur?.note);
  // 홈 알람 카드: 그 날짜 회차들의 부평 출발 · 양재 출발 10분 전 시각
  const dayAlarms = buildDayAlarms(cur, dayBoard, profile.name, alarm.leadMinutes);
  const alarmTitle = departureAlarmTitle(cur?.route ?? myRoute, alarm.leadMinutes);
  // 히어로 카드 바로 아래 컴팩트 중요 공지 요약 바 (최신 안전/중요/긴급 공지 → 없으면 최신 공지)
  const importantNotice = pickImportantNotice(snapshot.notices);
  const importantSummary = importantNotice ? noticeSummary(importantNotice) : '';
  // 9500번 양재꽃시장 회차 후: 시간 기준(양재 도착 이후) 또는 GPS 회차지 통과 플래그로 양재 출발 시각 전환
  const turnaroundFlags = loadTurnaroundFlags();
  const turnaround = resolveDriverTurnaround(cur, dayBoard, profile.name, now, turnaroundFlags);

  const handleMarkRead = async (id: string) => {
    try {
      await store.markMaintenanceRead(id);
      await refresh();
      notify('정비 완료 알림을 확인했어요.');
    } catch (error) {
      notify(error instanceof Error ? error.message : '처리에 실패했어요.');
    }
  };

  return (
    <>
      {unreadDone.map((item) => (
        <div className="alert-banner done" key={item.id}>
          <div className="row-main">
            <div className="alert-banner-title">정비 완료 알림 · {item.car}</div>
            <div className="alert-banner-body">
              {item.admin_note || `${item.category} 정비가 완료되었습니다.`} · 고정차(
              {item.car})로 복귀 가능합니다.
              {item.updated_at ? ` (${formatShortDateTime(item.updated_at)})` : ''}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-green btn-sm"
            style={{ flexShrink: 0 }}
            onClick={() => void handleMarkRead(item.id)}
          >
            확인
          </button>
        </div>
      ))}

      <div className="date-strip">
        {dayChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            className={`date-chip${chip.key === curKey ? ' active' : ''}`}
            aria-label={`${chip.label} (${chip.dow}) ${chip.rel}${chip.type ? ` ${chip.type}` : ''}`}
            onClick={() => selectDate(chip.key)}
          >
            <span className="d-day">{chip.dow}</span>
            <span className="d-num">{chip.label}</span>
            <span className="d-tag">{chip.type ? `${chip.rel} · ${chip.type}` : chip.rel}</span>
          </button>
        ))}
      </div>

      {!dayBoard ? (
        <section className="card">
          <p className="empty-msg">아직 배차표가 올라오지 않았어요</p>
        </section>
      ) : (
        <>
      {latestAmended && (
        <section className="card amended-card">
          <div className="section-head">
            <h2>수정 배차표</h2>
            <span className="count">
              {shortLabel(latestAmended.date)}
              {latestAmended.memo ? ` · ${latestAmended.memo}` : ''}
            </span>
          </div>
          <button
            type="button"
            className="amended-photo-btn"
            onClick={() => setZoomSheet(latestAmended)}
            aria-label={`${shortLabel(latestAmended.date)} 수정 배차표 크게 보기`}
          >
            <img
              src={latestAmended.images[0]}
              alt={`${shortLabel(latestAmended.date)} 수정 배차표`}
              className="amended-photo"
            />
            {latestAmended.images.length > 1 && (
              <span className="amended-count-badge">+{latestAmended.images.length - 1}장</span>
            )}
          </button>
          <p className="caption">탭하면 크게 볼 수 있어요.</p>
        </section>
      )}

      {cur ? (
        <section className="card card-hero">
          <div className="hero-top">
            <div className="hero-route">
              <Icon name="calendar" size={16} />
              {cur.label}({cur.dow}) · {cur.route}
            </div>
            <div className="hero-badges">
              {turnaround.active && (
                <span className="tag pill-turnaround">{turnaround.badgeText}</span>
              )}
              {showNextBadge && <span className="tag pill-next">다음 일정</span>}
              <span className="tag pill-soft">{heroBadge}</span>
            </div>
          </div>
          {turnaround.trip ? (
            <>
              <div className={`hero-time${turnaround.active ? ' hero-time-yangjae' : ''}`}>
                <span className="hero-time-label">{turnaround.mainLabel}</span>
                <span className="hero-time-num">{turnaround.mainTime}</span>
              </div>
              <div className="hero-time-sub">{turnaround.subText}</div>
            </>
          ) : (
            <div className="hero-time">{cur.firstStart ?? cur.type}</div>
          )}
          <div className="hero-meta">
            {cur.order !== '-' && cur.car !== '-'
              ? `순번 ${cur.order} · 차량 ${carDisplay}`
              : heroNote || cur.type}
          </div>

          {isReplacement && activeReplacement && replaceInfo && (
            <div className="hero-replace-box">
              <strong>
                대차 배정 안내: {replaceInfo.origCar} → {replaceInfo.replaceCar}
              </strong>
              {activeReplacement.admin_note ||
                `${activeReplacement.category} ${activeReplacement.status} 중입니다.`}
            </div>
          )}

          {cur.trips.length > 0 && (
            <div className="hero-grid">
              <div className="hero-subbox">
                <div className="label">1회차</div>
                <div className="val">{parseTrip(cur.trips[0]).time}</div>
              </div>
              <div className="hero-subbox">
                <div className="label">2회차</div>
                <div className="val">
                  {cur.trips[1] ? parseTrip(cur.trips[1]).time : '없음'}
                </div>
              </div>
            </div>
          )}

          {heroNote && (
            <div className="hero-note">
              <Icon name="info" size={15} />
              <span>{heroNote}</span>
            </div>
          )}

          <div className="hero-alarm-row">
            <div className="hero-alarm-info">
              <Icon name="bell" size={18} />
              <span>
                {dayAlarms.length > 0
                  ? `${alarmTitle} (${dayAlarms.map((a) => a.alarmTime).join(' · ')})`
                  : `${alarmTitle} 자동 알람`}
              </span>
            </div>
            <button
              type="button"
              className="switch"
              aria-label={`${alarmTitle} 전환`}
              aria-pressed={alarm.enabled}
              onClick={() => void setAlarmEnabled(!alarm.enabled)}
            >
              <span className={`switch-track${alarm.enabled ? ' on' : ''}`}>
                <span className="switch-thumb" />
              </span>
            </button>
          </div>
          <p className="hero-alarm-note">
            {alarm.enabled
              ? `알람 켜짐 · 앱이 열려 있으면 ${cur.route === '9500번' ? '부평·양재' : '기점·회차지'} 출발 ${alarm.leadMinutes}분 전에 맞춰 알림 (백그라운드 푸시는 서버 연동 시 동작)`
              : `알람을 켜면 ${cur.route === '9500번' ? '부평·양재' : '기점·회차지'} 출발 ${alarm.leadMinutes}분 전에 알려드려요.`}
          </p>
        </section>
      ) : (
        <section className="card">
          <p className="empty-msg">
            등록된 배차표가 아직 없어요. 배차표가 올라오면 날짜별로 여기에 표시됩니다.
          </p>
        </section>
      )}

      {importantNotice && (
        <button
          type="button"
          className="notice-summary-bar"
          onClick={onOpenNotices}
          aria-label={`중요 공지 요약: ${importantSummary} — 공지 전체 보기`}
        >
          <span className="notice-summary-icon">
            <Icon name="megaphone" size={18} />
          </span>
          <span className="notice-summary-body">
            <span className="notice-summary-meta">{noticeMeta(importantNotice)}</span>
            <span className="notice-summary-text">{importantSummary}</span>
          </span>
          <span className="notice-summary-arrow">
            <Icon name="chevron-right" size={16} />
          </span>
        </button>
      )}

      <section className="card">
        <div className="section-head">
          <h2>다가오는 마감 일정</h2>
          <button type="button" className="link-btn" onClick={onOpenNotices}>
            전체 보기
          </button>
        </div>
        {snapshot.deadlines.length === 0 ? (
          <p className="empty-msg">등록된 마감 일정이 없어요.</p>
        ) : (
          snapshot.deadlines.slice(0, 2).map((dl) => {
            const label = ddayLabel(dl.due, today);
            const urgent = label === 'D-DAY' || label === 'D-1';
            return (
              <div className="list-row" key={dl.id}>
                <div className="row-main">
                  <div className="row-title">{dl.title}</div>
                  <div className="row-sub">
                    {dl.due} 마감 · {dl.desc}
                  </div>
                </div>
                <div className="row-right">
                  <span className={`tag ${urgent ? 'tag-red' : 'tag-blue'}`}>{label}</span>
                </div>
              </div>
            );
          })
        )}
      </section>

      <section className="card card-dispatch">
        <div className="section-head">
          <h2>노선별 배차표{cur ? ` (${cur.label})` : ''}</h2>
          <span className="count">{snapshot.dispatch.updatedAt} 기준</span>
        </div>

        {/* 전체 탭 없음: 9500·1000·1400·1500 노선 탭만, 로그인 기사의 노선이 맨 앞·기본 활성 */}
        <div className="chip-row" role="tablist" aria-label="노선 선택">
          {driverRouteOrder.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={routeFilter === name}
              className={`chip${routeFilter === name ? ' active' : ''}`}
              onClick={() => setRouteFilter(name)}
            >
              {name}
            </button>
          ))}
        </div>

        <DispatchBoard
          day={dayBoard}
          routeOrder={driverRouteOrder}
          routeFilter={routeFilter}
          query=""
          highlightName={profile.name}
        />
      </section>

      <section className="card">
        <div className="section-head">
          <h2>최근 공지</h2>
          <button type="button" className="link-btn" onClick={onOpenNotices}>
            전체 보기
          </button>
        </div>
        {snapshot.notices.length === 0 ? (
          <p className="empty-msg">등록된 공지가 없어요.</p>
        ) : (
          snapshot.notices.slice(0, 3).map((notice) => (
            <div className="list-row" key={notice.id}>
              <div className="row-main">
                <div className="row-title notice-content">{noticeContent(notice)}</div>
                <div className="row-sub">{noticeMeta(notice)}</div>
              </div>
            </div>
          ))
        )}
      </section>

      <AmendedDispatchModal sheet={zoomSheet} onClose={() => setZoomSheet(null)} />
        </>
      )}
    </>
  );
}
