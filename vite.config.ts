import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visualCode } from './dist/vite.js';
export default defineConfig({
  root: 'fixture',
  plugins: [visualCode({ write: true }), react()],
  server: { strictPort: true, open: false },
});
