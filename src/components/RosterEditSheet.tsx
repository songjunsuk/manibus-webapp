import { useState } from 'react';
import { Icon } from './Icons';
import {
  normalizeRosterCar,
  ROSTER_GROUPS,
  ROSTER_ROUTES,
  ROSTER_SHIFTS,
  ROSTER_STATUSES,
  type RosterOverrideInput,
  type RosterShift,
  type RosterStatus,
} from '../lib/rosterOverrides';

export interface RosterEditDraft {
  driverName: string;
  /** 기본 편성에 없는 새 이름(이름 입력칸 표시) */
  isNew: boolean;
  /** 관리자 오버라이드 행이 이미 있는지(기본값 되돌리기 버튼) */
  overridden: boolean;
  status: RosterStatus;
  route: string | null;
  car: string | null;
  groupIdx: number | null;
  firstShift: RosterShift | null;
}

/**
 * 관리자 `기사별 편성 관리` — 기사 1명 편집 시트 (2027-01-02 · sw v44)
 * 상태(고정/예비/퇴사) · 노선 · 고정 차량 · 휴무조(0~3) · 첫 근무(오전/오후)를 한 화면에서 고친다.
 * 저장·되돌리기는 부모(RosterAdminCard)가 처리한다.
 */
export function RosterEditSheet({
  draft,
  onSave,
  onReset,
  onClose,
}: {
  draft: RosterEditDraft;
  /** 저장 성공 시 null, 실패 시 안내 문구 */
  onSave: (input: RosterOverrideInput) => Promise<string | null>;
  onReset: (driverName: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState(draft.driverName);
  const [status, setStatus] = useState<RosterStatus>(draft.status);
  const [route, setRoute] = useState<string | null>(draft.route ?? '9500번');
  const [car, setCar] = useState(draft.car ?? '');
  const [group, setGroup] = useState<number | null>(draft.groupIdx);
  const [shift, setShift] = useState<RosterShift | null>(draft.firstShift);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const title = draft.isNew ? '기사 추가' : `${draft.driverName} 편성 수정`;

  const handleSave = async () => {
    const driverName = draft.isNew ? name.trim() : draft.driverName;
    if (!driverName) {
      setError('기사 이름을 입력해 주세요.');
      return;
    }
    let input: RosterOverrideInput;
    if (status === '고정') {
      const cleanCar = normalizeRosterCar(car);
      if (!route) {
        setError('노선을 선택해 주세요.');
        return;
      }
      if (!cleanCar) {
        setError('고정 차량번호를 입력해 주세요.');
        return;
      }
      if (group === null) {
        setError('휴무조를 선택해 주세요.');
        return;
      }
      if (!shift) {
        setError('첫 근무를 선택해 주세요.');
        return;
      }
      input = { driverName, status, route, car: cleanCar, groupIdx: group, firstShift: shift };
    } else {
      input = {
        driverName,
        status,
        route,
        car: normalizeRosterCar(car),
        groupIdx: group,
        firstShift: shift,
      };
    }
    setError(null);
    setSaving(true);
    const message = await onSave(input);
    setSaving(false);
    if (message) setError(message);
  };

  const handleReset = async () => {
    setError(null);
    setSaving(true);
    const message = await onReset(draft.driverName);
    setSaving(false);
    if (message) setError(message);
  };

  return (
    <div
      className="overlay open"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet roster-sheet">
        <div className="sheet-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>

        {draft.isNew ? (
          <div className="form-row">
            <label className="field-label" htmlFor="roster-new-name">
              기사 이름
            </label>
            <input
              id="roster-new-name"
              className="field"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        ) : null}

        <div className="form-row">
          <span className="field-label">상태</span>
          <div className="chip-row" role="group" aria-label="상태">
            {ROSTER_STATUSES.map((option) => (
              <button
                key={option}
                type="button"
                className={`chip${status === option ? ' active' : ''}`}
                aria-pressed={status === option}
                onClick={() => setStatus(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {status === '고정' ? (
          <>
            <div className="form-row">
              <span className="field-label">노선</span>
              <div className="chip-row" role="group" aria-label="노선">
                {ROSTER_ROUTES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`chip${route === option ? ' active' : ''}`}
                    aria-pressed={route === option}
                    onClick={() => setRoute(option)}
                  >
                    {option.replace('번', '')}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-row">
              <label className="field-label" htmlFor="roster-car">
                고정 차번호
              </label>
              <div className="roster-car-row">
                <input
                  id="roster-car"
                  className="field roster-car-input"
                  type="text"
                  inputMode="numeric"
                  value={car}
                  onChange={(event) => setCar(event.target.value)}
                />
                <span className="roster-car-unit">호</span>
              </div>
            </div>

            <div className="form-row">
              <span className="field-label">휴무조</span>
              <div className="chip-row" role="group" aria-label="휴무조">
                {ROSTER_GROUPS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`chip${group === option ? ' active' : ''}`}
                    aria-pressed={group === option}
                    onClick={() => setGroup(option)}
                  >
                    조{option}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-row">
              <span className="field-label">첫 근무</span>
              <div className="chip-row" role="group" aria-label="첫 근무">
                {ROSTER_SHIFTS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`chip${shift === option ? ' active' : ''}`}
                    aria-pressed={shift === option}
                    onClick={() => setShift(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : status === '퇴사' ? (
          <p className="roster-note">
            퇴사 처리하면 로그인·출발 알람·예상 근무 캘린더에서 빠지고, 지난 배차·정비·연차 기록은 그대로
            남아요.
          </p>
        ) : (
          <p className="roster-note">
            예비는 고정 편성에서 빠져 예상 근무·순번 캘린더에 표시되지 않아요.
          </p>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="swap-actions roster-actions">
          <button type="button" className="btn btn-fill swap-action-btn" onClick={onClose}>
            닫기
          </button>
          {draft.overridden && !draft.isNew ? (
            <button
              type="button"
              className="btn btn-red swap-action-btn"
              disabled={saving}
              onClick={() => {
                if (!confirmReset) {
                  setConfirmReset(true);
                  return;
                }
                void handleReset();
              }}
            >
              {confirmReset ? '되돌리기 확인' : '기본값'}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-brand swap-action-btn"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            저장
          </button>
        </div>
      </div>
    </div>
  );
}
