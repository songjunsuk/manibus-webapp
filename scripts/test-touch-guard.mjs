// 터치 시 텍스트 선택 · 복사하기 팝업 · 더블탭 확대 방지 가드 테스트 (sw v58)
// 실행: npm run test:touch-guard  (node scripts/test-touch-guard.mjs)
// - src/styles/app.css: html/body·body * 에 user-select none · -webkit-user-select none ·
//   -webkit-touch-callout none · -webkit-tap-highlight-color transparent · touch-action manipulation
// - 예외 허용: input, textarea, select, [contenteditable='true'], .allow-select → text / default
// - index.html: 핀치 확대(user-scalable=no)는 막지 않음
// - public/sw.js v58 · package.json test:touch-guard 등록
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const results = [];
function check(name, ok) {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
}

const css = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
const index = readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

// ── 1. 일반 UI 전체 차단 규칙 ───────────────────────────────────────────
// v58 가드 섹션만 떼어 검사한다(앞쪽 기본 html, body 규칙과 섞이지 않게)
const guardCss = css.slice(css.indexOf('/* ── 터치 시 텍스트 선택'));
check('0-1 app.css: v58 터치 가드 섹션 존재', guardCss.length > 0 && guardCss.includes('sw v58'));
const htmlBody = guardCss.match(/(^|\n)html,\s*\nbody\s*\{([^}]*)\}/);
check('1-1 app.css: html, body 규칙 존재', Boolean(htmlBody));
const htmlBodyBody = htmlBody ? htmlBody[2] : '';
check(
  '1-2 html, body: user-select none · -webkit-user-select none · -webkit-touch-callout none',
  /(^|[;\s])user-select:\s*none;/.test(htmlBodyBody) &&
    /-webkit-user-select:\s*none;/.test(htmlBodyBody) &&
    /-webkit-touch-callout:\s*none;/.test(htmlBodyBody),
);
check(
  '1-3 html, body: -webkit-tap-highlight-color transparent · touch-action manipulation',
  /-webkit-tap-highlight-color:\s*transparent;/.test(htmlBodyBody) &&
    /touch-action:\s*manipulation;/.test(htmlBodyBody),
);

const star = guardCss.match(/(^|\n)body\s+\*\s*\{([^}]*)\}/);
check('1-4 app.css: body * 전체 규칙 존재', Boolean(star));
const starBody = star ? star[2] : '';
check(
  '1-5 body *: user-select none · -webkit-user-select none · -webkit-touch-callout none · touch-action manipulation',
  /(^|[;\s])user-select:\s*none;/.test(starBody) &&
    /-webkit-user-select:\s*none;/.test(starBody) &&
    /-webkit-touch-callout:\s*none;/.test(starBody) &&
    /touch-action:\s*manipulation;/.test(starBody),
);

// ── 2. 입력·편집 영역 예외 허용 ─────────────────────────────────────────────
const allow = guardCss.match(/body\s+input,\s*\nbody\s+textarea,\s*\nbody\s+select,\s*\nbody\s+\[contenteditable='true'\],\s*\nbody\s+\.allow-select\s*\{([^}]*)\}/);
check('2-1 app.css: 예외 규칙(body input · textarea · select · [contenteditable=true] · .allow-select) 존재', Boolean(allow));
const allowBody = allow ? allow[1] : '';
check(
  '2-2 예외 규칙: user-select text · -webkit-user-select text · -webkit-touch-callout default',
  /(^|[;\s])user-select:\s*text;/.test(allowBody) &&
    /-webkit-user-select:\s*text;/.test(allowBody) &&
    /-webkit-touch-callout:\s*default;/.test(allowBody),
);
check(
  '2-3 예외 규칙이 전체 차단 규칙(body *)보다 뒤에 있어 우선 적용됨',
  guardCss.lastIndexOf('body *') < guardCss.lastIndexOf('body .allow-select'),
);
check('2-4 차단 규칙에 !important 없음(예외 허용 유지)', !/user-select:[^;]*!important/.test(css) && !/touch-action:[^;]*!important/.test(css));

// ── 3. 확대·스크롤 보존 ────────────────────────────────────────────────
check('3-1 index.html viewport: user-scalable=no / maximum-scale=1 로 핀치 확대를 막지 않음', !/user-scalable\s*=\s*no/.test(index) && !/maximum-scale\s*=\s*1\b/.test(index));
check('3-2 touch-action: manipulation 은 pinch-zoom 허용(pan·pinch 차단하는 none / pinch-zoom 금지 없음)', !/touch-action:\s*(none|pan-x|pan-y)\b/.test(guardCss));

// ── 4. 서비스워커 버전 · 스크립트 등록 ────────────────────────────────────
check(
  '4-1 public/sw.js 캐시 manibus-shell-v58 · ICON_VER ?v=58',
  sw.includes("const CACHE_NAME = 'manibus-shell-v58'") && sw.includes("const ICON_VER = '?v=58'"),
);
check('4-2 package.json test:touch-guard 등록', pkg.scripts && pkg.scripts['test:touch-guard'] === 'node scripts/test-touch-guard.mjs');

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
