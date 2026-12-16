/// <reference types="vite/client" />

declare module '*.glb?url' {
  const src: string;
  export default src;
}

declare module '*.json?url' {
  const src: string;
  export default src;
}

interface UpdateProgressPayload {
  status: 'idle' | 'downloading' | 'launching' | 'cancelled' | 'error';
  percent: number;
  receivedBytes: number;
  totalBytes: number;
  error?: string;
}

interface MeaWindowBridge {
  isElectron: boolean;
  platform: string;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  onMaximizedChange: (cb: (isMax: boolean) => void) => () => void;
  downloadAndInstallUpdate: (
    url: string,
    filename: string
  ) => Promise<{ ok: boolean; cancelled?: boolean; filePath?: string; error?: string }>;
  cancelUpdateDownload: () => Promise<boolean>;
  onUpdateProgress: (cb: (data: UpdateProgressPayload) => void) => () => void;
}

interface Window {
  meaWindow?: MeaWindowBridge;
}
