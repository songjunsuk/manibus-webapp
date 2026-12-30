import { useEffect, useState } from 'react';
import { DispatchBoard, countDayRows } from '../../components/DispatchBoard';
import { Icon } from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import {
  ddayLabel,
  formatShortDateTime,
  parseTrip,
  subtractMinutes,
  todayKey,
} from '../../lib/date';
import { ROUTE_NAMES, type MyDay } from '../../types';

const DATE_KEY = 'manibus.driver.date';

export function DispatchPage({ onOpenNotices }: { onOpenNotices: () => void }) {
  const { profile, snapshot, store, refresh, alarm, setAlarmEnabled, notify } = useApp();
  const [selectedDate, setSelectedDate] = useState('');
  // 전체 탭 없음 — 로그인 기사의 소속 노선을 기본 선택(맨 앞)으로 둔다.
  const myRoute: string =
    profile?.route && (ROUTE_NAMES as string[]).includes(profile.route)
      ? profile.route
      : '9500번';
  const [routeFilter, setRouteFilter] = useState<string>(myRoute);

  const today = todayKey();
  const myDates = snapshot?.dispatch.myDates ?? [];

  useEffect(() => {
    if (myDates.length === 0) return;
    if (selectedDate && myDates.some((d) => d.key === selectedDate)) return;

    let saved = '';
    try {
      saved = sessionStorage.getItem(DATE_KEY) ?? '';
    } catch {
      saved = '';
    }
    if (saved && myDates.some((d) => d.key === saved)) {
      setSelectedDate(saved);
      return;
    }
    if (myDates.some((d) => d.key === today)) {
      setSelectedDate(today);
      return;
    }
    const upcoming = myDates.find((d) => d.key >= today);
    setSelectedDate(upcoming ? upcoming.key : myDates[myDates.length - 1].key);
  }, [myDates, selectedDate, today]);

  if (!profile || !snapshot) {
    return <p className="empty-msg">배차 정보를 불러오는 중…</p>;
  }

  const selectDate = (key: string) => {
    setSelectedDate(key);
    try {
      sessionStorage.setItem(DATE_KEY, key);
    } catch {
      // 무시
    }
  };

  const cur: MyDay | undefined =
    myDates.find((d) => d.key === selectedDate) ?? myDates[0];

  const myMaintenance = snapshot.maintenance.filter(
    (m) => m.driver_id === profile.id || m.driver_name === profile.name,
  );
  const unreadDone = myMaintenance.filter(
    (m) => m.status === '완료' && m.unread_for_driver,
  );
  const activeReplacement =
    myMaintenance.find((m) => m.status !== '완료' && m.replace_car.trim() !== '') ?? null;

  const isReplacement = Boolean(cur && activeReplacement && cur.car === profile.fixed_car);
  const carDisplay = cur
    ? isReplacement && activeReplacement
      ? `${activeReplacement.replace_car} (대차 · 원차 ${cur.car})`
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
  const dayBoard = cur
    ? snapshot.dispatch.dates?.find((d) => d.key === cur.key)
    : undefined;
  const totalRows = countDayRows(dayBoard, [routeFilter]);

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

      {myDates.length > 0 && (
        <div className="date-strip">
          {myDates.map((day) => (
            <button
              key={day.key}
              type="button"
              className={`date-chip${day.key === cur?.key ? ' active' : ''}`}
              onClick={() => selectDate(day.key)}
            >
              <span className="d-day">{day.dow}</span>
              <span className="d-num">{day.label}</span>
              <span className="d-tag">{day.type}</span>
            </button>
          ))}
        </div>
      )}

      {cur ? (
        <section className="card card-hero">
          <div className="hero-top">
            <div className="hero-route">
              <Icon name="calendar" size={16} />
              {cur.label}({cur.dow}) · {cur.route}
            </div>
            <span className="tag pill-soft">{heroBadge}</span>
          </div>
          <div className="hero-time">{cur.firstStart ?? cur.type}</div>
          <div className="hero-meta">
            {cur.order !== '-' && cur.car !== '-'
              ? `순번 ${cur.order} · 차량 ${carDisplay}`
              : cur.note || cur.type}
          </div>

          {isReplacement && activeReplacement && (
            <div className="hero-replace-box">
              <strong>
                대차 배정 안내: {profile.fixed_car} → {activeReplacement.replace_car}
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

          {cur.note && (
            <div className="hero-note">
              <Icon name="info" size={15} />
              <span>{cur.note}</span>
            </div>
          )}

          <div className="hero-alarm-row">
            <div className="hero-alarm-info">
              <Icon name="bell" size={18} />
              <span>
                {cur.firstStart
                  ? `출발 ${alarm.leadMinutes}분 전 알람 (${subtractMinutes(cur.firstStart, alarm.leadMinutes)})`
                  : `출발 ${alarm.leadMinutes}분 전 자동 알람`}
              </span>
            </div>
            <button
              type="button"
              className="switch"
              aria-label="출발 10분 전 알람 전환"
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
              ? '알람 켜짐 · 앱이 열려 있으면 시간에 맞춰 알림 (백그라운드 푸시는 서버 연동 시 동작)'
              : '알람을 켜면 출발 10분 전에 알려드려요.'}
          </p>
        </section>
      ) : (
        <section className="card">
          <p className="empty-msg">
            등록된 배차표가 아직 없어요. 배차표가 올라오면 날짜별로 여기에 표시됩니다.
          </p>
        </section>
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
                <div className="row-title">{notice.title}</div>
                <div className="row-sub">
                  {notice.date} · {notice.body}
                </div>
              </div>
            </div>
          ))
        )}
      </section>

      <section className="card card-dispatch">
        <div className="section-head">
          <h2>노선별 배차표{cur ? ` (${cur.label})` : ''}</h2>
          <span className="count">{snapshot.dispatch.updatedAt} 기준</span>
        </div>

        <div className="reserve-grid" aria-label="노선별 예비차">
          {ROUTE_NAMES.map((name) => (
            <div className="reserve-tile" key={name}>
              <span className="r-route">{name}</span>
              <span className="r-car">예비차 {snapshot.dispatch.reserves[name] ?? '-'}</span>
            </div>
          ))}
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

        {dayBoard && (
          <div className="search-count">
            {routeFilter} {totalRows}건 · 내 이름({profile.name})은 진하게 표시됩니다
          </div>
        )}

        {!dayBoard ? (
          <p className="empty-msg">이 날짜의 전 노선 배차표는 아직 등록되지 않았어요.</p>
        ) : (
          <DispatchBoard
            day={dayBoard}
            routeOrder={driverRouteOrder}
            routeFilter={routeFilter}
            query=""
            highlightName={profile.name}
          />
        )}
      </section>
    </>
  );
}
