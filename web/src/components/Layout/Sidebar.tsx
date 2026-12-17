import React from 'react';
import { NavLink } from 'react-router-dom';
import { MENU_ITEMS, AppRole, getRoleDisplayName } from '../../constants/menu';
import { useAuth } from '../../contexts/AuthContext';

export interface SidebarProps {
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const SIDEBAR_BRAND_META: Record<
  AppRole,
  {
    title: string;
    subtitle: string;
    badgeBg: string;
    shortCode: string;
    roleLabel: string;
  }
> = {
  ADMIN: {
    title: 'QUẢN TRỊ HỆ THỐNG',
    subtitle: 'Cổng quản trị',
    badgeBg: 'bg-rose-600',
    shortCode: 'QT',
    roleLabel: getRoleDisplayName('ADMIN'),
  },
  BQL: {
    title: 'BAN QUẢN LÝ',
    subtitle: 'Cổng vận hành',
    badgeBg: 'bg-indigo-600',
    shortCode: 'QL',
    roleLabel: getRoleDisplayName('BQL'),
  },
  TECHNICIAN: {
    title: 'ĐỘI KỸ THUẬT',
    subtitle: 'Cổng bảo trì',
    badgeBg: 'bg-emerald-600',
    shortCode: 'KT',
    roleLabel: getRoleDisplayName('TECHNICIAN'),
  },
  RESIDENT: {
    title: 'CỔNG CƯ DÂN',
    subtitle: 'Tiện ích căn hộ',
    badgeBg: 'bg-sky-600',
    shortCode: 'CD',
    roleLabel: getRoleDisplayName('RESIDENT'),
  },
};

export const Sidebar: React.FC<SidebarProps> = ({ isMobileOpen = false, onCloseMobile }) => {
  const { activeUser, activeRole } = useAuth();
  const userRole = (activeRole || '') as AppRole;

  // Lọc danh sách menu chuẩn xác theo role thực tế đang hoạt động trong AuthContext
  const accessibleMenu = MENU_ITEMS.filter((item) => item.roles.includes(userRole));
  const brand = SIDEBAR_BRAND_META[userRole] ?? {
    title: 'CỔNG CHUNG CƯ',
    subtitle: 'Cổng thông tin',
    badgeBg: 'bg-indigo-600',
    shortCode: 'CC',
    roleLabel: getRoleDisplayName(userRole),
  };

  return (
    <>
      {/* 1. Backdrop làm mờ khi mở Drawer trên màn hình di động/tablet (< lg) */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-300"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* 2. Container Sidebar (Cố định trên Desktop, Drawer trượt trên Mobile) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 lg:static lg:w-64 bg-slate-900 text-slate-100 min-h-screen flex flex-col p-4 shrink-0 transition-transform duration-300 ease-in-out shadow-xl lg:shadow-none ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Header thương hiệu thay đổi động theo active role */}
        <div className="flex items-center justify-between mb-6 px-2 pt-2 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg ${brand.badgeBg} flex items-center justify-center font-black text-white text-xs tracking-wider shadow shrink-0`}
            >
              {brand.shortCode}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-white tracking-wide truncate">{brand.title}</div>
              <div className="text-[11px] font-semibold text-indigo-300 uppercase tracking-widest truncate">
                {brand.subtitle}
              </div>
            </div>
          </div>

          {/* Nút đóng trên mobile */}
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
            aria-label="Đóng thanh điều hướng"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Danh sách mục điều hướng */}
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-3 mb-2">
          Danh mục chức năng
        </div>
        <nav className="flex-1 space-y-1.5 overflow-y-auto">
          {accessibleMenu.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all min-h-[44px] select-none ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <span className="truncate">{item.title}</span>
            </NavLink>
          ))}
        </nav>

        {/* Footer Sidebar: Thông tin phiên làm việc */}
        <div className="mt-auto pt-4 border-t border-slate-800 px-2 text-xs text-slate-400">
          <div className="font-semibold text-slate-200 truncate">
            {activeUser?.fullName || activeUser?.username || 'Chưa đăng nhập'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 truncate">Vai trò: {brand.roleLabel}</div>
        </div>
      </aside>
    </>
  );
};
