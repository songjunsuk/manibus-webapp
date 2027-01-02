// 탭·서브탭 전환 시 화면을 맨 위로 올린다.
// 이 앱은 document(window)가 단일 스크롤 컨테이너(app.css: html, body overscroll-behavior)이지만,
// 혹시 모를 내부 스크롤 컨테이너(.app / .app-content / main)까지 함께 초기화한다.
export function scrollAppToTop() {
  const toTop = () => {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    } catch {
      window.scrollTo(0, 0);
    }
    const root = document.scrollingElement;
    if (root && root.scrollTop !== 0) root.scrollTop = 0;
    if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0;
    if (document.body && document.body.scrollTop !== 0) document.body.scrollTop = 0;
    document.querySelectorAll<HTMLElement>('.app, .app-content, main').forEach((el) => {
      if (el.scrollTop !== 0) el.scrollTop = 0;
    });
  };
  toTop();
  // 새 탭 내용이 그려진 뒤 레이아웃이 바뀌어도 위치가 유지되도록 한 프레임 뒤 한 번 더 올린다.
  if (typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(toTop);
  }
}
