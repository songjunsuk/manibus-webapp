import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/app.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// PWA Service Worker 등록: 배포(프로덕션 빌드)에서만 등록해 개발 중 HMR 캐시 충돌을 피합니다.
// `npm run build && npm run preview`, GitHub Pages(/manibus-webapp/), Vercel 배포에서 홈 화면 설치·오프라인·푸시가 동작합니다.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    navigator.serviceWorker.register(swUrl, { scope: import.meta.env.BASE_URL }).catch((error) => {
      console.warn('[manibus] 서비스 워커 등록 실패:', error);
    });
  });
}
