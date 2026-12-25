import React, { Suspense, useEffect, useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { useAuth } from '../../contexts/AuthContext';
import { getActorTheme } from '../../constants/theme';
import { ResidentSettingsModal } from '../../pages/resident-portal/ResidentSettingsModal';

export const RouteLoadingFallback: React.FC = () => (
  <div className="flex items-center justify-center min-h-[400px] text-slate-500 font-medium">
    <div className="flex items-center space-x-3 bg-white px-6 py-4 rounded-xl border border-slate-200 shadow-sm">
      <svg
        className="animate-spin h-5 w-5 text-indigo-600"
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
      >
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
      </svg>
      <span className="text-sm font-semibold text-slate-700">Đang tải phân hệ...</span>
    </div>
  </div>
);

export const AppLayout: React.FC = () => {
  const { isAuthenticated, activeUser, activeRole, sessionEpoch, rememberActorPath } = useAuth();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [isResidentSettingsOpen, setIsResidentSettingsOpen] = useState<boolean>(false);

  // Ghi nhớ tuyến đường hợp lệ gần nhất của từng actor và đóng drawer khi chuyển phiên/route
  useEffect(() => {
    setIsMobileMenuOpen(false);
    if (isAuthenticated && activeRole) {
      rememberActorPath(activeRole, `${location.pathname}${location.search}`);
    }
  }, [activeRole, isAuthenticated, location.pathname, location.search, rememberActorPath]);

  useEffect(() => {
    setIsResidentSettingsOpen(false);
  }, [activeRole, activeUser?.id]);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const outletSessionKey = `${activeUser?.id ?? 'anon'}:${activeRole ?? 'guest'}:${sessionEpoch}`;
  const actorTheme = getActorTheme(activeRole);

  return (
    <div className={`flex min-h-screen ${actorTheme.layoutBgClass} font-sans text-slate-900 selection:bg-indigo-500 selection:text-white`}>
      {/* 1. Sidebar điều hướng đa màn hình theo active role */}
      <Sidebar
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      {/* 2. Khung nội dung chính */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          variant="app"
          onToggleMobile={() => setIsMobileMenuOpen((prev) => !prev)}
          onOpenSettings={
            activeRole === 'RESIDENT' ? () => setIsResidentSettingsOpen(true) : undefined
          }
        />
        <main className="flex-1 p-4 md:p-6 lg:p-8 overflow-y-auto">
          <Suspense fallback={<RouteLoadingFallback />}>
            {/* Key theo user/role/epoch giúp remount sạch mọi trang, polling, timer và Socket khi chuyển phiên */}
            <Outlet key={outletSessionKey} />
          </Suspense>
        </main>
      </div>

      {/* Modal Cài đặt tài khoản cho Cư dân (mở từ biểu tượng bánh răng góc trên bên phải) */}
      {activeRole === 'RESIDENT' && (
        <ResidentSettingsModal
          isOpen={isResidentSettingsOpen}
          onClose={() => setIsResidentSettingsOpen(false)}
        />
      )}
    </div>
  );
};
