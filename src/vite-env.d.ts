/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly HAS_SOUNDS?: boolean; // scripts/sound-files.ts
}

// Made by scripts/baked-maps.ts. Keyed by map id; empty in dev.
declare module 'virtual:baked-maps' {
  const baked: {
    lightmaps: Record<string, string | undefined>;
  };
  export default baked;
}
