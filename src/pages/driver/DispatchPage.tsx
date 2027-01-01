import { useEffect, useMemo, useState } from 'react';
import { DispatchBoard, visibleNoteText } from '../../components/DispatchBoard';
import { Icon } from '../../components/Icons';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { useApp } from '../../context/AppContext';
import {
  dateKeyToDow,
  formatShortDateTime,
  parseTrip,
  resolveAutoDisplayDate,
  shortLabel,
  toDateKey,
} from '../../lib/date';
import { estimateDayNote, findMyDayForDate, summarizeMyDay } from '../../lib/dayLookup';
import { readStoredOffAnchor, resolveOffAnchor } from '../../lib/offCycle';
import { buildDayAlarms, departureAlarmTitle } from '../../lib/alarmSchedule';
import { findActiveReplacement, replacementCars } from '../../lib/directSwap';
import { noticeContent, noticeMeta, noticeSummary, pickImportantNotice } from '../../lib/notice';
import {
  personalNoticeReadLabel,
  readPersonalNotices,
  unreadPersonalNotices,
  visiblePersonalNotices,
} from '../../lib/personalNotice';
import { loadTurnaroundFlags, resolveDriverTurnaround } from '../../lib/turnaround';
import {
  HYDROGEN_POLL_INTERVAL_MS,
  fetchHydrogenStatus,
  formatHydrogenTime,
  hydrogenChipSeverity,
  hydrogenChipText,
  hydrogenPressureText,
  hydrogenUpdatedLabel,
  pickHydrogenStation,
  type HydrogenSnapshot,
} from '../../lib/hydrogenClient';
import {
  SEOUL_INCIDENTS_POLL_INTERVAL_MS,
  fetchSeoulIncidents,
  filterIncidentsNearRoutes,
  formatIncidentEnd,
  incidentBannerText,
  type SeoulIncidentsSnapshot,
} from '../../lib/seoulIncidentsClient';
import { ROUTES } from '../../data/routes';
import { ROUTE_NAMES, type MyDay, type PersonalNotice } from '../../types';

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
  // 개별 공지 '확인했어요' 처리 중인 공지 id
  const [ackBusyId, setAckBusyId] = useState<string | null>(null);
  // 날짜로 내 배차 조회 (YYYY-MM-DD · 비우면 조회 박스 없음)
  const [lookupDate, setLookupDate] = useState('');
  // 원창동 수소충전소 실시간 현황 — 날짜 조회 칸 옆 작은 칩(탭하면 상세)
  const [hydrogen, setHydrogen] = useState<HydrogenSnapshot | null>(null);
  const [hydrogenOpen, setHydrogenOpen] = useState(false);
  // 서울시 실시간 돌발(TOPIS) — 내 노선 경로 600m 이내만 한 줄 배너로 (0건이면 숨김)
  const [seoulIncidents, setSeoulIncidents] = useState<SeoulIncidentsSnapshot | null>(null);
  const [seoulRouteLines, setSeoulRouteLines] = useState<Array<[number, number]>[]>([]);
  const [seoulBannerOpen, setSeoulBannerOpen] = useState(false);

  // 서울 돌발정보 폴링 — 2분 주기, 탭이 보일 때만. 실패하면 조용히 비워 배너를 숨긴다.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      const snap = await fetchSeoulIncidents();
      if (cancelled) return;
      if (snap) setSeoulIncidents(snap);
    };
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, SEOUL_INCIDENTS_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // 수소충전소 현황 폴링 — 60초 주기, 탭이 보일 때만. 실패하면 조용히 비워 칩을 숨긴다.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      const snap = await fetchHydrogenStatus();
      if (cancelled) return;
      if (snap) setHydrogen(snap);
    };
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, HYDROGEN_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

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
  // 선택 노선의 상행·하행 경로 폴리라인 — 600m 이내 서울 돌발 판정용
  useEffect(() => {
    let cancelled = false;
    const routeNo =
      (ROUTES as Record<string, { routeNumber?: string } | undefined>)[routeFilter]?.routeNumber ??
      routeFilter.replace(/[^0-9]/g, '');
    const base = import.meta.env.BASE_URL || '/';
    Promise.all(
      ['up', 'down'].map((dir) =>
        fetch(`${base}routes-nav/${routeNo}-${dir}.json`)
          .then((res) => (res.ok ? res.json() : null))
          .catch(() => null),
      ),
    ).then((list) => {
      if (cancelled) return;
      const lines = list
        .map((json) => (json && Array.isArray(json.polyline) ? json.polyline : []))
        .filter((line): line is Array<[number, number]> => Array.isArray(line) && line.length > 0);
      setSeoulRouteLines(lines);
    });
    return () => {
      cancelled = true;
    };
  }, [routeFilter]);
  const seoulIncidentHits = useMemo(
    () => filterIncidentsNearRoutes(seoulIncidents?.incidents ?? [], seoulRouteLines),
    [seoulIncidents, seoulRouteLines],
  );
  const myDates = useMemo(() => snapshot?.dispatch.myDates ?? [], [snapshot]);
  const autoDisplay = useMemo(() => resolveAutoDisplayDate(myDates, now), [myDates, now]);

  if (!profile || !snapshot) {
    return <p className="empty-msg">배차 정보를 불러오는 중…</p>;
  }

  const selectDate = (key: string) => {
    setManualDate(key);
    // 날짜 칩을 누르면 날짜 조회 박스는 접는다
    setLookupDate('');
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

  // 개별 공지: 본인 것만 표시 (다른 기사에게는 RLS + 클라 필터로 보이지 않음)
  const myPersonalNotices = visiblePersonalNotices(snapshot.personalNotices ?? [], profile);
  const unreadPersonal = unreadPersonalNotices(myPersonalNotices);
  const readPersonal = readPersonalNotices(myPersonalNotices);

  // 날짜로 내 배차 조회 — 본인 기록만 한 장의 요약 박스로
  const hydrogenStation = pickHydrogenStation(hydrogen);
  const lookupDay = lookupDate
    ? findMyDayForDate(snapshot.dispatch, profile.name, lookupDate, profile.name)
    : null;
  const lookupSummary = lookupDay ? summarizeMyDay(lookupDay) : null;
  const lookupEstimate = lookupDate && !lookupDay
    ? estimateDayNote({
        dateKey: lookupDate,
        anchor: resolveOffAnchor(
          profile.name,
          snapshot.dispatch.dates,
          readStoredOffAnchor(profile.name),
        ).anchor,
        myLeaves: snapshot.leaves.filter(
          (item) => item.driver_id === profile.id || item.driver_name === profile.name,
        ),
        dates: snapshot.dispatch.dates,
      })
    : '';

  const handleAckPersonal = async (id: string) => {
    setAckBusyId(id);
    try {
      await store.markPersonalNoticeRead(id);
      await refresh();
      notify('개별 공지를 확인했어요.');
    } catch (error) {
      notify(error instanceof Error ? error.message : '확인 처리에 실패했어요.');
    } finally {
      setAckBusyId(null);
    }
  };

  return (
    <>
      {/* 미확인 개별 공지: 히어로 배차 카드 위 최상단 강조 배너 */}
      {unreadPersonal.map((notice) => (
        <section className="personal-notice-banner" key={notice.id} aria-label={`개별 공지: ${notice.title}`}>
          <div className="personal-notice-head">
            <span className="personal-notice-icon" aria-hidden="true">
              <Icon name="megaphone" size={18} />
            </span>
            <div className="personal-notice-headtext">
              <div className="personal-notice-label">
                개별 공지
              </div>
              <div className="personal-notice-title">{notice.title}</div>
            </div>
          </div>
          <div className="personal-notice-body">{notice.body}</div>
          <div className="personal-notice-foot">
            <span className="personal-notice-time">
              {formatShortDateTime(notice.created_at)}
              {notice.created_by ? ` · ${notice.created_by}` : ''}
            </span>
            <button
              type="button"
              className="btn btn-brand btn-sm personal-ack-btn"
              disabled={ackBusyId === notice.id}
              onClick={() => void handleAckPersonal(notice.id)}
            >
              {ackBusyId === notice.id ? '확인 중…' : '확인했어요'}
            </button>
          </div>
        </section>
      ))}

      {readPersonal.length > 0 && <PersonalReadDetails notices={readPersonal} />}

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

      {seoulIncidentHits.length > 0 && (
        <div className="seoul-banner-wrap">
          <button
            type="button"
            className={`seoul-banner${seoulBannerOpen ? ' open' : ''}`}
            aria-expanded={seoulBannerOpen}
            aria-label={`서울 돌발 ${seoulIncidentHits.length}건 ${seoulBannerOpen ? '접기' : '자세히 보기'}`}
            onClick={() => setSeoulBannerOpen((open) => !open)}
          >
            <span className="seoul-banner-text">{incidentBannerText(seoulIncidentHits)}</span>
            <span className="seoul-banner-caret" aria-hidden="true">
              {seoulBannerOpen ? '▲' : '▼'}
            </span>
          </button>
          {seoulBannerOpen && (
            <ul className="seoul-incident-list seoul-banner-list">
              {seoulIncidentHits.map(({ incident }) => (
                <li key={incident.id} className="seoul-incident-item">
                  <span className="tag tag-amber seoul-incident-type">{incident.typeLabel}</span>
                  <span className="seoul-incident-title">{incident.title}</span>
                  {incident.expectedEndAt && (
                    <span className="seoul-incident-end">
                      {formatIncidentEnd(incident.expectedEndAt, now)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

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

      <div className="day-lookup-row">
        <label className="day-lookup-label" htmlFor="driver-day-lookup">
          날짜로 내 배차 조회
        </label>
        <input
          id="driver-day-lookup"
          className="field day-lookup-input"
          type="date"
          aria-label="날짜로 내 배차 조회"
          value={lookupDate}
          onChange={(event) => setLookupDate(event.target.value)}
        />
        {lookupDate && (
          <button type="button" className="btn btn-fill btn-sm" onClick={() => setLookupDate('')}>
            지우기
          </button>
        )}
        {hydrogenStation && (
          <button
            type="button"
            className={`h2-chip is-${hydrogenChipSeverity(hydrogenStation)}${hydrogenOpen ? ' open' : ''}`}
            aria-expanded={hydrogenOpen}
            aria-label={`${hydrogenStation.name} 실시간 현황 ${hydrogenOpen ? '접기' : '자세히 보기'}`}
            onClick={() => setHydrogenOpen((open) => !open)}
          >
            {hydrogenChipText(hydrogenStation)}
          </button>
        )}
      </div>

      {hydrogenOpen && hydrogenStation && hydrogen && (
        <section className="card h2-detail" aria-live="polite">
          <div className="h2-detail-head">
            <strong>{hydrogenStation.name}</strong>
            <span className="h2-detail-time">{hydrogenUpdatedLabel(hydrogenStation, now)}</span>
          </div>
          <div className="h2-detail-grid">
            <span>
              운영 <b>{hydrogenStation.operStatus || '정보 없음'}</b>
            </span>
            <span>
              POS <b>{hydrogenStation.posStatus || '정보 없음'}</b>
            </span>
            <span>
              혼잡 <b>{hydrogenStation.congestion && hydrogenStation.congestion !== '-' ? hydrogenStation.congestion : '정보 없음'}</b>
            </span>
            <span>
              TT 압력 <b>{hydrogenPressureText(hydrogenStation)}</b>
            </span>
            <span>
              전체 대기 <b>{hydrogenStation.waitAll === null ? '정보 없음' : `${hydrogenStation.waitAll}대`}</b>
            </span>
            <span>
              버스 대기 <b>{hydrogenStation.waitBus === null ? '정보 없음' : `${hydrogenStation.waitBus}대`}</b>
            </span>
            <span>
              승용 대기 <b>{hydrogenStation.waitCar === null ? '정보 없음' : `${hydrogenStation.waitCar}대`}</b>
            </span>
            {hydrogenStation.collectedAt && (
              <span>
                대기 수집 <b>{formatHydrogenTime(hydrogenStation.collectedAt, now)}</b>
              </span>
            )}
          </div>
          {!hydrogen.currentSourceOk && (
            <p className="h2-note">
              운영·혼잡·TT 압력 정보는 아직 제공되지 않아요
              {hydrogen.currentError ? ` (${hydrogen.currentError})` : ''}
            </p>
          )}
        </section>
      )}

      {lookupDate && (
        <section className="card day-lookup-result" aria-live="polite">
          {lookupSummary ? (
            <>
              <div className={`day-lookup-main${lookupSummary.isOff ? ' off' : ''}`}>
                {lookupSummary.line}
              </div>
              {lookupSummary.detail && (
                <div className="day-lookup-detail">{lookupSummary.detail}</div>
              )}
            </>
          ) : (
            <>
              <div className="day-lookup-empty">해당 날짜 배차표가 없어요.</div>
              {lookupEstimate && <div className="day-lookup-estimate">{lookupEstimate}</div>}
            </>
          )}
        </section>
      )}

      {!dayBoard ? (
        <section className="card">
          <p className="empty-msg">아직 배차표가 올라오지 않았어요</p>
        </section>
      ) : (
        <>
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

        </>
      )}
    </>
  );
}

/** 확인한 개별 공지 — 접힌 목록(최근 5건 + 더보기/접기) */
function PersonalReadDetails({ notices }: { notices: PersonalNotice[] }) {
  const show = useShowMore(notices.length);
  return (
    <details className="card personal-read-details">
      <summary>확인한 개별 공지 {notices.length}건</summary>
      {notices.slice(0, show.shown).map((notice) => (
        <div className="personal-read-row" key={notice.id}>
          <div className="row-main">
            <div className="row-title">
              {notice.title}
            </div>
            <div className="row-sub">{notice.body}</div>
          </div>
          <span className="tag tag-green">{personalNoticeReadLabel(notice)}</span>
        </div>
      ))}
      <ShowMoreButton
        open={show.open}
        hidden={show.hidden}
        hasMore={show.hasMore}
        onToggle={show.toggle}
      />
    </details>
  );
}
