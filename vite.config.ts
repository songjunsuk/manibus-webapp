import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Vite + React + TypeScript 설정
// - public/ 아래의 manifest.webmanifest, sw.js, icons/ 는 빌드 시 dist/ 로 그대로 복사됩니다.
// - GitHub Pages 배포 기본 경로는 /manibus-webapp/ 이며, 루트 경로 배포(Vercel 등) 시 VITE_BASE=/ 로 지정합니다.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const base = env.VITE_BASE || '/manibus-webapp/';
  return {
    base,
    plugins: [react()],
    server: {
      port: 5173,
      host: true,
    },
    preview: {
      port: 4173,
      host: true,
    },
  };
});
