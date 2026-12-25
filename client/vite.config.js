import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // The browser only talks to Vite, so cookies work and CORS isn't needed.
    proxy: {
      '/api': 'http://localhost:4000',
      // Live seat updates. ws: true passes the WebSocket upgrade through too.
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
});
