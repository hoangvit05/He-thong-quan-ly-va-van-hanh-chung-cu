import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => {
  const isBuild = command === 'build';
  const isTestServe = mode === 'test';

  return {
    plugins: [react()],
    define: isBuild
      ? {
          'import.meta.env.VITE_PORTAL_MODE': JSON.stringify('real'),
          ...(isTestServe ? { 'import.meta.env.VITE_API_URL': JSON.stringify('') } : {}),
        }
      : undefined,
    server: {
      port: 3000,
      strictPort: true,
    },
    preview: {
      port: 4173,
      strictPort: true,
    },
  };
});
