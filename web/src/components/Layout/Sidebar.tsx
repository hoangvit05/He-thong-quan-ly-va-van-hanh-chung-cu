import React, { useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import { MENU_ITEMS, AppRole, getRoleDisplayName, type MenuItem } from '../../constants/menu';
import { FEATURE_ACCENT_STYLES, getActorTheme, type FeatureAccent } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';

export interface SidebarProps {
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  onOpenResidentSettings?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isMobileOpen = false,
  onCloseMobile,
  onOpenResidentSettings,
}) => {
  const { activeUser, activeRole } = useAuth();
  const userRole = (activeRole || '') as AppRole;

  const accessibleMenu = useMemo(
    () => MENU_ITEMS.filter((item) => item.roles.includes(userRole)),
    [userRole]
  );

  const groupedMenu = useMemo(() => {
    const groups: { name: string; items: MenuItem[] }[] = [];
    for (const item of accessibleMenu) {
      let existing = groups.find((g) => g.name === item.group);
      if (!existing) {
        existing = { name: item.group, items: [] };
        groups.push(existing);
      }
      existing.items.push(item);
    }
    return groups;
  }, [accessibleMenu]);

  const actorTheme = getActorTheme(userRole);
  const roleLabel = getRoleDisplayName(userRole);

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
        className={`fixed inset-y-0 left-0 z-50 w-72 lg:static lg:w-64 bg-slate-900 text-slate-100 min-h-screen flex flex-col shrink-0 transition-transform duration-300 ease-in-out shadow-xl lg:shadow-none ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Thanh màu nhận diện Actor ở đỉnh Sidebar */}
        <div className={`h-1.5 w-full shrink-0 ${actorTheme.sidebarTopAccent}`} />

        <div className="flex-1 flex flex-col p-4 min-h-0">
          {/* Header thương hiệu thay đổi động theo active role */}
          <div
            className={`flex items-center justify-between mb-5 px-3 py-3 rounded-xl border ${actorTheme.sidebarHeaderBg}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg ${actorTheme.sidebarBadgeBg} flex items-center justify-center font-black text-white text-xs tracking-wider shadow shrink-0`}
              >
                {actorTheme.shortCode}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-black text-white tracking-wide truncate">
                  {actorTheme.portalTitle}
                </div>
                <div
                  className={`text-[11px] font-semibold uppercase tracking-widest truncate ${actorTheme.sidebarSubtitleColor}`}
                >
                  {actorTheme.portalSubtitle}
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

          {/* Danh sách mục điều hướng được phân nhóm và phân màu rõ ràng */}
          <nav className="flex-1 space-y-4 overflow-y-auto pr-0.5" aria-label="Điều hướng chức năng">
            {groupedMenu.map((group) => (
              <div key={group.name} className="space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-3 py-1 flex items-center gap-2">
                  <span>{group.name}</span>
                  <span className="h-px flex-1 bg-slate-800" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const effectiveAccent: FeatureAccent =
                      item.path === '/dashboard' && userRole === 'ADMIN' ? 'rose' : item.accent;
                    const accentStyle = FEATURE_ACCENT_STYLES[effectiveAccent];

                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        onClick={onCloseMobile}
                        className={({ isActive }) =>
                          `flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all min-h-[44px] select-none ${
                            isActive
                              ? accentStyle.navActive
                              : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span className="flex items-center gap-2.5 min-w-0">
                              {item.badgeIcon && (
                                <span
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm shrink-0 transition ${
                                    isActive ? 'bg-white/20 text-white' : accentStyle.navBadgeBg
                                  }`}
                                  aria-hidden="true"
                                >
                                  {item.badgeIcon}
                                </span>
                              )}
                              <span className="truncate">{item.title}</span>
                            </span>
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isActive ? 'bg-white' : accentStyle.navDot
                              }`}
                              aria-hidden="true"
                            />
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Footer Sidebar: Thông tin phiên làm việc */}
          <div className="mt-auto pt-4 border-t border-slate-800 px-2 text-xs text-slate-400 space-y-3">
            {userRole === 'RESIDENT' && onOpenResidentSettings && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile?.();
                  onOpenResidentSettings();
                }}
                aria-label="Mở cài đặt tài khoản"
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-200 bg-slate-800/80 hover:bg-slate-700 hover:text-white border border-slate-700 transition min-h-[44px]"
              >
                <svg className="w-5 h-5 shrink-0 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span>Cài đặt</span>
              </button>
            )}
            <div>
              <div className="font-semibold text-slate-200 truncate">
                {activeUser?.fullName || activeUser?.username || 'Chưa đăng nhập'}
              </div>
              <div className="flex items-center justify-between gap-2 mt-1">
                <span className="text-[11px] text-slate-400 truncate">Vai trò:</span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${actorTheme.rolePillClass}`}
                >
                  {roleLabel}
                </span>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
