import type { DemoGapResult } from '../lib/busApi';
import { BIS_GAP_NOTICE, parseIntervalMinutes } from '../lib/busApi';
import type { RouteName } from '../types';

export interface HeadwayGapCardProps {
  route: RouteName;
  /** 공식 배차간격 문자열 (예: "평일 18~28분 / 토·공휴일 25~35분") */
  interval: string;
  mode: 'idle' | 'gps' | 'sim';
  /** 현재 정류장 이름 (GPS·데모 내비 중) */
  currentStopName: string | null;
  /** 내 차량 번호 (예: "4559호") */
  carLabel: string;
  /** 데모 이동 재생 중일 때만 채워지는 모의 앞뒤차 간격 */
  demoGap: DemoGapResult | null;
}

function GapTile({
  kind,
  demo,
  value,
  valueSmall,
  sub,
}: {
  kind: 'ahead' | 'me' | 'behind';
  demo?: boolean;
  value: string;
  valueSmall?: boolean;
  sub: string;
}) {
  const label = kind === 'ahead' ? '앞차' : kind === 'me' ? '내차' : '뒤차';
  return (
    <div className={`gap-tile gap-tile-${kind}${demo ? ' is-demo' : ''}`}>
      <div className="gap-head">
        <span className="gap-label">{label}</span>
        {demo && <span className="gap-demo-badge">데모</span>}
      </div>
      <div className={`gap-val${valueSmall ? ' small' : ''}`}>{value}</div>
      <div className="gap-sub">{sub}</div>
    </div>
  );
}

/**
 * 앞차 · 내차 · 뒤차 간격 3단 카드.
 * - 평소(BIS API 미연결): 각 노선의 공식 배차간격을 `기준 배차간격`으로 표시
 * - 데모 이동 재생 중: 공식 배차간격을 28km/h로 환산한 모의 앞뒤차 간격(정거장 수·약 N분)을
 *   `데모` 배지와 함께 표시 (실제 차량 위치 아님)
 */
export function HeadwayGapCard({
  route,
  interval,
  mode,
  currentStopName,
  carLabel,
  demoGap,
}: HeadwayGapCardProps) {
  const { weekday, weekend } = parseIntervalMinutes(interval);
  const weekdayText = `평일 ${weekday[0]}~${weekday[1]}분`;
  const weekendText = `토·공휴일 ${weekend[0]}~${weekend[1]}분`;
  const inDemo = mode === 'sim' && demoGap !== null;
  const ahead = inDemo ? demoGap.ahead : null;
  const behind = inDemo ? demoGap.behind : null;

  let aheadValue = weekdayText;
  let aheadSub = '기준 배차간격 · 실시간 미연결';
  if (ahead) {
    if (ahead.outOfRange) {
      aheadValue = '종점 이후';
      aheadSub = `앞차 없음 · ${ahead.stopName ?? ''}`;
    } else {
      aheadValue = `약 ${ahead.minutes}분`;
      const aheadWhere = ahead.stopCount > 0 ? `${ahead.stopCount}정거장 앞` : '같은 구간';
      aheadSub = `${aheadWhere}${ahead.stopName ? ` · ${ahead.stopName}` : ''}`;
    }
  }

  let behindValue = weekendText;
  let behindSub = '기준 배차간격 · 실시간 미연결';
  if (behind) {
    if (behind.outOfRange) {
      behindValue = '기점 출발 전';
      behindSub = `뒤차 없음 · ${behind.stopName ?? ''}`;
    } else {
      behindValue = `약 ${behind.minutes}분`;
      const behindWhere = behind.stopCount > 0 ? `${behind.stopCount}정거장 뒤` : '같은 구간';
      behindSub = `${behindWhere}${behind.stopName ? ` · ${behind.stopName}` : ''}`;
    }
  }

  const meValue =
    currentStopName ?? (mode === 'gps' ? '위치 확인 중…' : '운행 대기');
  const meSub = `차량 ${carLabel}${mode === 'sim' ? ' · 모의 위치' : mode === 'gps' ? ' · GPS' : ''}`;

  let caption: string;
  if (inDemo) {
    caption = `데모 이동 재생의 모의 간격입니다(실제 차량 위치 아님). 공식 배차간격 평일 ${weekday[0]}~${weekday[1]}분의 평균 ${demoGap.headwayMinutes % 1 === 0 ? demoGap.headwayMinutes : demoGap.headwayMinutes.toFixed(1)}분을 약 28km/h로 환산했습니다. · ${BIS_GAP_NOTICE}.`;
  } else if (mode === 'gps') {
    caption = `GPS 내비로 내 차 위치만 추적 중입니다. ${BIS_GAP_NOTICE}. · 앞뒤 수치는 공식 배차간격(${weekdayText} / ${weekendText})입니다.`;
  } else {
    caption = `앞차·뒤차 수치는 각 노선 공식 배차간격(${weekdayText} / ${weekendText}) 기준입니다. ${BIS_GAP_NOTICE}.`;
  }

  return (
    <section className="card card-gap" aria-label={`${route} 앞차 내차 뒤차 간격`}>
      <div className="section-head">
        <h2>앞차 · 내차 · 뒤차 간격</h2>
        <span className={`tag ${inDemo ? 'tag-amber' : 'tag-neutral'}`}>
          {inDemo ? '데모 · 모의 간격' : '기준 배차간격'}
        </span>
      </div>

      <div className="gap-grid">
        <GapTile
          kind="ahead"
          demo={inDemo}
          value={aheadValue}
          valueSmall={!ahead}
          sub={aheadSub}
        />
        <GapTile
          kind="me"
          demo={inDemo}
          value={meValue}
          valueSmall
          sub={meSub}
        />
        <GapTile
          kind="behind"
          demo={inDemo}
          value={behindValue}
          valueSmall={!behind}
          sub={behindSub}
        />
      </div>

      <p className="caption gap-caption">{caption}</p>
    </section>
  );
}
