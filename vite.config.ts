import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build`          → normal production build in dist/
// `npm run build:preview`  → one self-contained HTML file in dist-preview/ (no backend; data stays in the browser)
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'preview' ? [viteSingleFile()] : [])],
  build: mode === 'preview' ? { outDir: 'dist-preview', chunkSizeWarningLimit: 6000 } : { outDir: 'dist', chunkSizeWarningLimit: 1500 },
}));
