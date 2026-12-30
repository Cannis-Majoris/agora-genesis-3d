import { defineConfig } from 'vite';
import thinkHandler from './api/think.js';

function apiThinkPlugin() {
  const attach = (middlewares) => {
    middlewares.use('/api/think', (req, res) => {
      thinkHandler(req, res);
    });
  };
  return {
    name: 'agora-api-think-local',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [apiThinkPlugin()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
