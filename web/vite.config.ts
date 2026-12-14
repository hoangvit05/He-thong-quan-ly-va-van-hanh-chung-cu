import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => {
  const isTestServe = mode === 'test';
  const isBuild = command === 'build';

  return {
    plugins: [react()],
    // Bảo vệ Fail-Closed ở tầng bundler: mọi bản build luôn ép VITE_PORTAL_MODE='real'
    // và không bao giờ đóng gói VITE_API_URL test nếu lỡ chạy vite build --mode test.
    define: isBuild
      ? {
          'import.meta.env.VITE_PORTAL_MODE': JSON.stringify('real'),
          ...(isTestServe ? { 'import.meta.env.VITE_API_URL': JSON.stringify('') } : {}),
        }
      : undefined,
    server: {
      // Tách origin giữa Web Test (3001) và Web Real Development (3000)
      // để tránh dùng chung localStorage / sessionStorage trên cùng localhost.
      port: isTestServe ? 3001 : 3000,
      strictPort: true,
    },
    preview: {
      port: isTestServe ? 4174 : 4173,
      strictPort: true,
    },
  };
});
