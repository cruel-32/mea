import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { meaMcpBridgePlugin } from './mcp/viteBridgePlugin';

export default defineConfig({
  plugins: [react(), meaMcpBridgePlugin()],
  assetsInclude: ['**/*.glb', '**/*.gltf'],
  server: {
    port: 5180,
    strictPort: true,
  },
});
