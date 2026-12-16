/// <reference types="vite/client" />

declare module '*.glb?url' {
  const src: string;
  export default src;
}

declare module '*.json?url' {
  const src: string;
  export default src;
}

interface MeaWindowBridge {
  isElectron: boolean;
  platform: string;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  onMaximizedChange: (cb: (isMax: boolean) => void) => () => void;
}

interface Window {
  meaWindow?: MeaWindowBridge;
}
