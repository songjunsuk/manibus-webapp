// 홈 상단 중요 공지 요약 바 단위 테스트
// 실행: npm run test:notice  (node scripts/test-notice-summary.mjs)
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-notice');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/notice.ts')}';`,
    `export { SEED_NOTICES } from '${join('src/data/seedStore.ts')}';`,
  ].join('\n'),
);

await build({
  entryPoints: [entryFile],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: outFile,
  logLevel: 'silent',
});

const mod = await import(pathToFileURL(outFile).href);
const {
  noticeContent,
  noticeMeta,
  noticeSummary,
  isImportantNotice,
  pickImportantNotice,
  IMPORTANT_NOTICE_KEYWORDS,
  SEED_NOTICES,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

// ── 1. 시드 공지 요약 ──
const safety = SEED_NOTICES.find((n) => n.id === 'seed-2026-12-31-safety');
check(
  '1-1 안전 공지 summary = 요점 문구',
  safety && safety.summary === '오늘(12/31) 오후 눈·비 · 내일(1/1) 영하 10도 한파 → 감속·차간거리 확보 유의',
  safety?.summary,
);
const picked = pickImportantNotice(SEED_NOTICES);
check(
  '1-2 홈 요약 바 대표 공지 = 최신 안전/공지',
  picked && picked.id === 'seed-2026-12-31-safety' && noticeSummary(picked) === safety.summary && noticeMeta(picked) === '안전/공지 · 12/31',
  picked ? `${picked.id} / ${noticeMeta(picked)} / ${noticeSummary(picked)}` : 'null',
);
check('1-3 키워드 안전·중요·긴급', IMPORTANT_NOTICE_KEYWORDS.join(',') === '안전,중요,긴급');

// ── 2. 중요 공지 우선순위 ──
const notices = [
  { id: 'a', date: '12/31', category: '공지', body: '일반 공지', created_at: '2026-12-31T10:00:00+09:00' },
  { id: 'b', date: '12/30', category: '안전/공지', body: '안전 공지 옛날', created_at: '2026-12-30T08:00:00+09:00' },
  { id: 'c', date: '12/31', category: '중요', body: '중요 공지 새것', created_at: '2026-12-31T09:00:00+09:00' },
];
check('2-1 일반 공지보다 중요/안전 공지 우선, 그중 최신', pickImportantNotice(notices)?.id === 'c', pickImportantNotice(notices)?.id);
const noImportant = [
  { id: 'x', date: '12/30', category: '공지', body: '옛 일반', created_at: '2026-12-30T08:00:00+09:00' },
  { id: 'y', date: '12/31', category: '공지', body: '새 일반', created_at: '2026-12-31T08:00:00+09:00' },
];
check('2-2 중요 공지 없으면 최신 일반 공지', pickImportantNotice(noImportant)?.id === 'y', pickImportantNotice(noImportant)?.id);
check('2-3 created_at 없으면 목록 첫 항목', pickImportantNotice([{ id: 'first', category: '공지' }, { id: 'second', category: '공지' }])?.id === 'first');
check('2-4 빈 목록 → null', pickImportantNotice([]) === null);
check('2-5 긴급 카테고리 인식', isImportantNotice({ category: '긴급' }) === true && isImportantNotice({ category: '공지' }) === false);

// ── 3. 자동 축약 (summary 없을 때) ──
check(
  '3-1 summary 없으면 본문 첫 줄',
  noticeSummary({ body: '첫 줄 내용입니다.\n둘째 줄은 보이지 않음' }) === '첫 줄 내용입니다.',
  noticeSummary({ body: '첫 줄 내용입니다.\n둘째 줄은 보이지 않음' }),
);
const longLine = '가'.repeat(30) + ' ' + '나'.repeat(50);
const shortened = noticeSummary({ body: longLine });
check('3-2 60자 넘으면 60자 이내로 자르고 … 붙임', shortened.length <= 61 && shortened.endsWith('…') && shortened.startsWith('가'.repeat(30)), `${shortened.length}자 / ${shortened}`);
check('3-3 앞 기호(※·-) 제거', noticeSummary({ body: '※ 승무예정표 확인' }) === '승무예정표 확인', noticeSummary({ body: '※ 승무예정표 확인' }));
check('3-4 body 비면 title 사용', noticeContent({ title: '제목 공지', body: '' }) === '제목 공지' && noticeSummary({ title: '제목 공지', body: '' }) === '제목 공지');
check('3-5 summary가 있으면 본문보다 우선', noticeSummary({ summary: '정리된 요점', body: '본문 첫 줄' }) === '정리된 요점');
check('3-6 안전 공지 실제 본문 자동 축약(60자 이내)', noticeSummary({ body: safety.body }).length > 0 && noticeSummary({ body: safety.body }).length <= 61, noticeSummary({ body: safety.body }));

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
