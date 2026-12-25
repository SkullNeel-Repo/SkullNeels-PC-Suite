import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  server: {
    host: process.env.HOST || '127.0.0.1',
    port: 3000,
    strictPort: false,
    ...(process.env.VITE_ALLOWED_HOSTS
      ? {
          allowedHosts: process.env.VITE_ALLOWED_HOSTS.split(',')
            .map((h) => h.trim())
            .filter(Boolean)
        }
      : {}),
    hmr: process.env.DISABLE_HMR === 'true' ? false : undefined
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Lazy-loaded Three.js (`vendor-3d`) is ~865 kB minified (~240 kB gzip) and never preloaded in index.html
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/
            },
            {
              name: 'vendor-icons',
              test: /[\\/]node_modules[\\/]lucide-react[\\/]/
            },
            {
              name: 'vendor-3d-webgpu',
              test: /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.(webgpu|tsl)/
            },
            {
              name: 'vendor-3d',
              test: /[\\/]node_modules[\\/]three[\\/]/
            }
          ]
        }
      }
    }
  }
});
