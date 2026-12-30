import { Fragment } from 'react';
import {
  OFFICIAL_9500_NOTES,
  OFFICIAL_9500_ROUNDS,
  OFFICIAL_9500_SUBTITLE,
  OFFICIAL_9500_TITLE,
  OFFICIAL_9500_WEEKDAY,
} from '../data/official9500';
import officialImg from '../assets/official-9500-weekday.jpg';
import { Icon } from './Icons';

/** 9500번 공식 평일 운행시간표 크게 보기 (전사 표 + 원본 사진 + 주의 메모) */
export function OfficialTimetableModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  const numbers = Array.from({ length: 13 }, (_, i) => i + 1);

  return (
    <div
      className="overlay open official-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="9500번 공식 시간표 크게 보기"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet official-sheet">
        <div className="sheet-head">
          <h3>9500번 공식 시간표</h3>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <p className="official-sub">
          {OFFICIAL_9500_TITLE} · {OFFICIAL_9500_SUBTITLE}
        </p>

        <div className="official-table-scroll">
          <table className="official-table" aria-label="9500번 공식 평일 운행시간표">
            <thead>
              <tr>
                <th rowSpan={3} className="ot-no">
                  번
                </th>
                {OFFICIAL_9500_ROUNDS.map((round) => (
                  <th key={round} colSpan={4} className="ot-round">
                    {round}
                  </th>
                ))}
              </tr>
              <tr>
                {OFFICIAL_9500_ROUNDS.map((round) => (
                  <Fragment key={round}>
                    <th colSpan={2} className="ot-leg">
                      부평→양재
                    </th>
                    <th colSpan={2} className="ot-leg">
                      양재→부평
                    </th>
                  </Fragment>
                ))}
              </tr>
              <tr>
                {OFFICIAL_9500_ROUNDS.map((round) => (
                  <Fragment key={round}>
                    <th>출발</th>
                    <th className="ot-arr-head">도착</th>
                    <th>출발</th>
                    <th className="ot-arr-head">도착</th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {numbers.map((no) => (
                <tr key={no}>
                  <th className="ot-no">{no}번</th>
                  {OFFICIAL_9500_ROUNDS.map((round) => {
                    const entry = OFFICIAL_9500_WEEKDAY.find(
                      (item) => item.round === round && item.no === no,
                    );
                    if (!entry) {
                      return (
                        <td key={round} colSpan={4} className="ot-blank">
                          –
                        </td>
                      );
                    }
                    return (
                      <Fragment key={round}>
                        <td>{entry.upStart}</td>
                        <td className="ot-arr">{entry.upArrive || '-'}</td>
                        <td>{entry.downStart}</td>
                        <td className="ot-arr">{entry.returnArrive}</td>
                      </Fragment>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="official-scroll-hint">표와 사진은 좌우로 밀어서 전체를 볼 수 있어요.</p>

        <ul className="official-notes-list" aria-label="공식 시간표 주의 메모">
          {OFFICIAL_9500_NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>

        <details className="official-photo">
          <summary>원본 시간표 사진 보기</summary>
          <div className="official-photo-scroll">
            <img src={officialImg} alt="9500번 공식 평일 운행시간표 원본" />
          </div>
        </details>

        <button type="button" className="btn btn-fill btn-block official-close-btn" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}
