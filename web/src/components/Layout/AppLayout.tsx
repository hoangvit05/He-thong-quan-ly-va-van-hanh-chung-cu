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
        onOpenResidentSettings={
          activeRole === 'RESIDENT' ? () => setIsResidentSettingsOpen(true) : undefined
        }
      />

      {/* 2. Khung nội dung chính */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header variant="app" onToggleMobile={() => setIsMobileMenuOpen((prev) => !prev)} />
        <main className="flex-1 p-4 md:p-6 lg:p-8 overflow-y-auto">
          <Suspense fallback={<RouteLoadingFallback />}>
            {/* Key theo user/role/epoch giúp remount sạch mọi trang, polling, timer và Socket khi chuyển phiên */}
            <Outlet key={outletSessionKey} />
          </Suspense>
        </main>
      </div>

      {/* Nút bánh răng Cài đặt nổi góc dưới bên trái trên mobile/tablet cho Cư dân */}
      {activeRole === 'RESIDENT' && (
        <>
          <button
            type="button"
            onClick={() => setIsResidentSettingsOpen(true)}
            aria-label="Mở cài đặt tài khoản"
            title="Cài đặt tài khoản"
            className="lg:hidden fixed bottom-4 left-4 z-30 w-12 h-12 rounded-full bg-slate-900 text-sky-400 hover:bg-slate-800 hover:text-white shadow-lg border border-slate-700 flex items-center justify-center transition"
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>

          <ResidentSettingsModal
            isOpen={isResidentSettingsOpen}
            onClose={() => setIsResidentSettingsOpen(false)}
          />
        </>
      )}
    </div>
  );
};
