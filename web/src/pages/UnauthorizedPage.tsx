import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getRoleDisplayName } from '../constants/menu';
import { getRootRedirectPath } from '../utils/auth';
import { Header } from '../components/Layout/Header';

interface UnauthorizedPageProps {
  requiredRoles?: string[];
  standalone?: boolean;
}

export const UnauthorizedPage: React.FC<UnauthorizedPageProps> = ({ requiredRoles, standalone = false }) => {
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const { activeUser: user, activeRole, isTestMode, logoutActiveSlot, clearActiveSession } = useAuth();
  const userRole = activeRole || user?.role || 'GUEST';

  const handleGoHome = () => {
    const targetPath = getRootRedirectPath(user?.role);
    if (targetPath === '/login') {
      clearActiveSession();
    }
    navigate(targetPath, { replace: true });
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logoutActiveSlot();
    } finally {
      setLoggingOut(false);
      navigate('/login', { replace: true });
    }
  };

  const cardContent = (
    <div className="min-h-[400px] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white border border-red-200 rounded-xl shadow-sm p-6 text-center space-y-4">
        <div className="w-14 h-14 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto text-2xl font-bold">
          403
        </div>
        <h2 className="text-xl font-bold text-gray-800">
          Từ chối truy cập
        </h2>

        <p className="text-sm text-gray-600">
          Vai trò hiện tại của bạn là <b>[{userRole === 'GUEST' ? 'Chưa xác thực' : getRoleDisplayName(userRole)}]</b>. Bạn không có quyền truy cập vào phân hệ này.
          {requiredRoles && requiredRoles.length > 0 && (
            <span className="block mt-1 text-xs text-gray-500">
              Quyền hạn yêu cầu: <b>{requiredRoles.map((r) => getRoleDisplayName(r)).join(', ')}</b>
            </span>
          )}
          {isTestMode && (
            <span className="block mt-2 text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg p-2">
              Đang ở <b>chế độ thử nghiệm</b>: Bạn có thể chọn trực tiếp vai trò phù hợp trên thanh điều hướng phía trên mà không làm mất phiên hiện tại.
            </span>
          )}
        </p>

        <div className="pt-2 flex justify-center gap-3 flex-wrap">
          {getRootRedirectPath(user?.role) !== '/login' && (
            <button
              type="button"
              onClick={handleGoHome}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition min-h-[40px]"
            >
              Về trang làm việc
            </button>
          )}
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-semibold rounded-lg transition disabled:opacity-60 min-h-[40px]"
          >
            {loggingOut
              ? 'Đang đăng xuất...'
              : isTestMode && user?.role
              ? `Đăng xuất ${getRoleDisplayName(user.role)}`
              : 'Đăng xuất'}
          </button>
        </div>
      </div>
    </div>
  );

  if (standalone && isTestMode) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-100">
        <Header variant="login" />
        <div className="flex-1 flex items-center justify-center">{cardContent}</div>
      </div>
    );
  }

  return cardContent;
};
