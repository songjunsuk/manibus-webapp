/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_VAPID_PUBLIC_KEY?: string;
  /** 실시간 BIS 중계 Worker 주소 (예: https://manibus-bis-relay.<계정>.workers.dev). 비우면 시간표 추정 모드 */
  readonly VITE_BIS_RELAY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
