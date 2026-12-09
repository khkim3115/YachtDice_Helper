/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** 빌드 id(커밋 앞 7자리, vite.config.ts 의 define). 설정 패널 버전 줄에 표시(#113). */
declare const __BUILD_ID__: string;
