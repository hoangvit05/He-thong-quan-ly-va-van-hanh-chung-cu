import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { getRoleDisplayName } from '../../constants/menu';
import { getActorTheme } from '../../constants/theme';
import { getRootRedirectPath, WEB_PORTAL_ROLES, type AppRole } from '../../utils/auth';
import { Badge } from '../common/Badge';

export interface HeaderProps {
  onToggleMobile?: () => void;
  variant?: 'app' | 'login';
  selectedLoginSlot?: AppRole;
  onSelectLoginSlot?: (role: AppRole) => void;
}

const ACTOR_META: Record<
  AppRole,
  {
    name: string;
    shortDesc: string;
    activeClass: string;
    dotColor: string;
  }
> = {
  ADMIN: {
    name: 'Quản trị',
    shortDesc: 'Quản trị hệ thống',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-600/25',
    dotColor: 'bg-emerald-400',
  },
  BQL: {
    name: 'Ban quản lý',
    shortDesc: 'Ban quản lý tòa nhà',
    activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/25',
    dotColor: 'bg-emerald-400',
  },
  TECHNICIAN: {
    name: 'Kỹ thuật',
    shortDesc: 'Kỹ thuật viên',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/25',
    dotColor: 'bg-lime-300',
  },
  RESIDENT: {
    name: 'Cư dân',
    shortDesc: 'Cư dân căn hộ',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-600/25',
    dotColor: 'bg-emerald-300',
  },
};

function renderActorIcon(role: AppRole) {
  switch (role) {
    case 'ADMIN':
      return (
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
          />
        </svg>
      );
    case 'BQL':
      return (
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
          />
        </svg>
      );
    case 'TECHNICIAN':
      return (
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
          />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      );
    case 'RESIDENT':
      return (
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
          />
        </svg>
      );
  }
}

export const Header: React.FC<HeaderProps> = ({
  onToggleMobile,
  variant = 'app',
  selectedLoginSlot,
  onSelectLoginSlot,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);

  const {
    isTestMode,
    activeUser,
    activeRole,
    activeActor,
    actorSlots,
    loggedInCount,
    switchActor,
    logoutActiveSlot,
    logoutAllSlots,
    getActorDestinationPath,
  } = useAuth();

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      if (isTestMode) {
        await logoutAllSlots();
      } else {
        await logoutActiveSlot();
      }
    } finally {
      setLoggingOut(false);
      navigate('/login', { replace: true });
    }
  };

  const handleLogoutAll = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logoutAllSlots();
    } finally {
      setLoggingOut(false);
      navigate('/login', { replace: true });
    }
  };

  const handleSelectActor = (targetRole: AppRole) => {
    if (!isTestMode) {
      return;
    }

    const res = switchActor(targetRole);
    if (!res.switched) return;

    if (res.hasSession) {
      const targetDest =
        activeRole === targetRole && location.pathname !== '/unauthorized'
          ? getRootRedirectPath(targetRole)
          : getActorDestinationPath(targetRole);
      navigate(targetDest, { replace: false });
      return;
    }

    onSelectLoginSlot?.(targetRole);
    if (location.pathname !== '/login') {
      navigate('/login', { state: { targetSlot: targetRole } });
    }
  };

  const displayName = activeUser?.fullName || activeUser?.username || 'Chưa đăng nhập';
  const displayRole = activeUser?.role || activeActor || 'GUEST';

  const getRoleBadgeVariant = (role: string) => {
    switch (role) {
      case 'ADMIN':
        return 'danger';
      case 'BQL':
        return 'primary';
      case 'TECHNICIAN':
        return 'success';
      case 'RESIDENT':
        return 'info';
      default:
        return 'neutral';
    }
  };

  const getRoleLabel = (role: string) => {
    if (role === 'GUEST') return 'Chưa xác thực';
    return getRoleDisplayName(role);
  };

  const effectiveHighlightedRole =
    variant === 'login' && isTestMode ? selectedLoginSlot ?? activeActor : activeRole ?? activeActor;
  const headerTheme = getActorTheme(effectiveHighlightedRole ?? displayRole);
  const topLeftActorRole: AppRole | null =
    activeRole && WEB_PORTAL_ROLES.includes(activeRole) ? activeRole : null;
  const topLeftIconBg: Record<AppRole, string> = {
    ADMIN: 'bg-rose-600 shadow-rose-600/25',
    BQL: 'bg-indigo-600 shadow-indigo-600/25',
    TECHNICIAN: 'bg-emerald-600 shadow-emerald-600/25',
    RESIDENT: 'bg-sky-600 shadow-sky-600/25',
  };

  const actorNavContent = (
    <nav
      aria-label="Điều hướng phân hệ theo vai trò"
      className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5"
    >
      {WEB_PORTAL_ROLES.map((role) => {
        const slot = actorSlots.find((s) => s.role === role);
        const meta = ACTOR_META[role];
        const isCurrent = effectiveHighlightedRole === role;
        const isLoggedIn = Boolean(slot?.isLoggedIn);
        const isLocked = Boolean(slot?.isLocked);

        const buttonTitle = isTestMode
          ? isLoggedIn
            ? `${meta.name} (${meta.shortDesc}) — Đã đăng nhập: ${slot?.user?.username || 'Hợp lệ'}`
            : `${meta.name} (${meta.shortDesc}) — Chưa đăng nhập vai trò này`
          : isLocked
          ? `${meta.name}: Khóa theo phân quyền của tài khoản ${getRoleDisplayName(activeRole)}`
          : `${meta.name} (${meta.shortDesc}) — Đang hoạt động`;

        return (
          <button
            key={role}
            type="button"
            disabled={isLocked}
            onClick={() => handleSelectActor(role)}
            title={buttonTitle}
            aria-current={isCurrent ? 'page' : undefined}
            aria-disabled={isLocked}
            data-actor-role={role}
            data-actor-active={isCurrent ? 'true' : 'false'}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[36px] rounded-lg border text-xs font-bold tracking-wide transition-all shrink-0 whitespace-nowrap select-none ${
              isLocked
                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-65'
                : isCurrent
                ? meta.activeClass
                : isLoggedIn
                ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400'
                : 'bg-slate-50 text-slate-600 border-dashed border-slate-300 hover:bg-white hover:text-slate-900 hover:border-slate-400'
            }`}
          >
            {renderActorIcon(role)}
            <span>{meta.name}</span>
            {isTestMode && (
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isLoggedIn
                    ? isCurrent
                      ? meta.dotColor
                      : 'bg-emerald-500'
                    : isCurrent
                    ? 'bg-white/75'
                    : 'bg-slate-300'
                }`}
                aria-hidden="true"
              />
            )}
            {isLocked && (
              <svg
                className="w-3 h-3 shrink-0 text-slate-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                />
              </svg>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <header className="bg-white border-b border-slate-200 shadow-sm shrink-0 sticky top-0 z-30">
      <div className={`h-1 w-full ${headerTheme.topBarClass}`} aria-hidden="true" />
      <div className={`px-3 sm:px-4 md:px-6 min-h-[56px] xl:h-16 flex items-center justify-between gap-3 ${headerTheme.headerSurfaceTint}`}>
        {/* Khối trái: Hamburger trên mobile + Tiêu đề cổng hợp nhất */}
        <div className="flex items-center gap-2.5 min-w-0">
          {variant === 'app' && onToggleMobile && (
            <button
              type="button"
              onClick={onToggleMobile}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
              aria-label="Mở danh mục điều hướng"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          )}
          {variant === 'app' && topLeftActorRole && (
            <div
              className={`w-9 h-9 rounded-lg text-white flex items-center justify-center shadow-sm shrink-0 ${topLeftIconBg[topLeftActorRole]}`}
              title={`Vai trò đang đăng nhập: ${ACTOR_META[topLeftActorRole].name}`}
              aria-label={`Biểu tượng ${ACTOR_META[topLeftActorRole].name}`}
              data-actor-icon={topLeftActorRole}
            >
              {renderActorIcon(topLeftActorRole)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm md:text-[15px] font-bold text-slate-800 tracking-tight truncate">
                CỔNG THÔNG TIN CHUNG CƯ
              </h1>
              {isTestMode && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                  DEMO
                </span>
              )}
            </div>
            <p className="hidden sm:block text-[11px] text-slate-500 font-medium truncate">
              {displayRole === 'RESIDENT'
                ? 'Cổng thông tin & tiện ích dành cho Cư dân'
                : displayRole === 'TECHNICIAN'
                ? 'Không gian tiếp nhận & xử lý bảo trì kỹ thuật'
                : displayRole === 'ADMIN'
                ? 'Cổng quản trị tài khoản & phân quyền hệ thống'
                : displayRole === 'BQL'
                ? 'Trung tâm điều hành & quản lý chung cư'
                : 'Chọn vai trò để đăng nhập & làm việc'}
            </p>
          </div>
        </div>

        {/* Khối giữa (Desktop xl+): Chỉ hiện 4 nút chuyển đổi Actor khi ở chế độ DEMO */}
        {isTestMode && (
          <div className="hidden xl:flex items-center justify-center shrink-0">{actorNavContent}</div>
        )}

        {/* Khối phải: Thông tin phiên hiện tại & Nút Đăng xuất */}
        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          {variant === 'app' && activeUser ? (
            <>
              <div className="hidden sm:flex flex-col items-end">
                <span className="text-xs md:text-sm font-bold text-slate-800 truncate max-w-[140px] md:max-w-[180px]">
                  {displayName}
                </span>
                <Badge variant={getRoleBadgeVariant(displayRole)} dot className="mt-0.5">
                  {getRoleLabel(displayRole)}
                </Badge>
              </div>

              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                title={
                  isTestMode
                    ? 'Thoát chế độ DEMO và quay về màn hình đăng nhập'
                    : 'Đăng xuất khỏi hệ thống'
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-3 py-1.5 rounded-lg transition min-h-[38px] shadow-sm active:bg-rose-200 disabled:opacity-60 whitespace-nowrap"
                aria-label="Đăng xuất khỏi hệ thống"
              >
                <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                  />
                </svg>
                <span>{isTestMode ? 'Thoát DEMO' : 'Đăng xuất'}</span>
              </button>

              {isTestMode && loggedInCount > 1 && (
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={handleLogoutAll}
                  title={`Đăng xuất tất cả ${loggedInCount} phiên đang mở`}
                  className="hidden"
                >
                  Thoát hết ({loggedInCount})
                </button>
              )}
            </>
          ) : (
            isTestMode && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-500 hidden sm:inline">
                  Đã lưu: <b className="text-slate-800">{loggedInCount}/4</b> vai trò
                </span>
                {loggedInCount > 0 && (
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={handleLogoutAll}
                    className="inline-flex items-center text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 px-2.5 py-1.5 rounded-lg transition min-h-[36px] disabled:opacity-60"
                  >
                    Xóa hết ({loggedInCount})
                  </button>
                )}
              </div>
            )
          )}
        </div>
      </div>

      {/* Thanh điều hướng 4 Actor cho Tablet/Mobile (< xl), chỉ hiển thị ở chế độ DEMO */}
      {isTestMode && (
        <div className="xl:hidden px-3 sm:px-4 md:px-6 py-1.5 bg-slate-50/90 border-t border-slate-200">
          {actorNavContent}
        </div>
      )}
    </header>
  );
};
