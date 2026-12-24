import React, { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { MENU_ITEMS } from '../constants/menu';
import { useAuth } from '../contexts/AuthContext';
import { setDemoSessionActive } from '../utils/portalMode';
import {
  setAuthSession,
  clearAuthSession,
  getRootRedirectPath,
  consumeAuthRedirectNotice,
  validateWebPassword,
  ApiEnvelope,
  LoginResponseData,
  AppRole,
  StoredUser,
} from '../utils/auth';
import { ResidentRegisterForm } from './login/ResidentRegisterForm';

function resolvePostLoginDestination(role: AppRole | undefined, fromState: unknown): string {
  const defaultTarget = getRootRedirectPath(role);
  if (!role || defaultTarget === '/login') return '/login';
  if (!fromState || typeof fromState !== 'object') return defaultTarget;

  const fromLoc = fromState as { pathname?: unknown; search?: unknown };
  const pathname = typeof fromLoc.pathname === 'string' ? fromLoc.pathname : '';
  if (!pathname.startsWith('/') || pathname.startsWith('//') || pathname === '/login' || pathname === '/unauthorized' || pathname === '/') {
    return defaultTarget;
  }

  const matchedItem = MENU_ITEMS.find((item) => item.path === pathname);
  if (matchedItem && matchedItem.roles.includes(role)) {
    const search = typeof fromLoc.search === 'string' && fromLoc.search.startsWith('?') ? fromLoc.search : '';
    return `${pathname}${search}`;
  }
  return defaultTarget;
}

interface DemoSessionsResponseData {
  defaultActor?: AppRole;
  sessions?: Partial<Record<AppRole, { token: string; user: StoredUser }>>;
}

export const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [regUsername, setRegUsername] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regRoomNumber, setRegRoomNumber] = useState('');
  const [regSuccess, setRegSuccess] = useState('');

  const navigate = useNavigate();
  const location = useLocation();
  const isMountedRef = useRef(true);
  const submitLockRef = useRef(false);

  const {
    activeUser,
    isAuthenticated,
    enterDemoMode,
  } = useAuth();

  useEffect(() => {
    isMountedRef.current = true;
    const notice = consumeAuthRedirectNotice();
    if (notice) {
      setSessionNotice(notice);
    }
    if (isAuthenticated && activeUser?.role) {
      const target = getRootRedirectPath(activeUser.role);
      if (target !== '/login') {
        navigate(target, { replace: true });
      }
    }
    return () => {
      isMountedRef.current = false;
    };
  }, [activeUser?.role, isAuthenticated, navigate]);

  const handleEnterDemo = async () => {
    if (submitLockRef.current || loading || demoLoading) return;
    setErrorMsg('');
    setSessionNotice('');
    setRegSuccess('');
    submitLockRef.current = true;
    setDemoLoading(true);

    try {
      const res = (await axiosClient.post(
        API_ENDPOINTS.AUTH.DEMO_SESSIONS,
        {},
        {
          _bypassSessionAbort: true,
          _skipSessionInvalidation: true,
        } as Record<string, unknown>
      )) as unknown as ApiEnvelope<DemoSessionsResponseData>;

      const sessions = res?.data?.sessions;
      const defaultActor: AppRole = res?.data?.defaultActor || 'BQL';
      if (!sessions) {
        setErrorMsg('Máy chủ không trả về đầy đủ phiên cho chế độ DEMO.');
        return;
      }

      const result = enterDemoMode(sessions, defaultActor);
      if (!result.ok) {
        setErrorMsg(result.error || 'Không thể kích hoạt chế độ DEMO.');
        return;
      }

      navigate(getRootRedirectPath(defaultActor), { replace: true });
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const errObj = err as { message?: string; data?: { message?: string }; raw?: { message?: string } };
      setErrorMsg(
        errObj?.message ||
          errObj?.data?.message ||
          errObj?.raw?.message ||
          'Không thể khởi tạo chế độ DEMO lúc này.'
      );
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) {
        setDemoLoading(false);
      }
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || loading || demoLoading) return;
    setErrorMsg('');
    setSessionNotice('');

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setErrorMsg('Vui lòng nhập tên đăng nhập, email hoặc số điện thoại.');
      return;
    }

    if (!password) {
      setErrorMsg('Vui lòng nhập mật khẩu.');
      return;
    }

    if (cleanUsername.length > 100) {
      setErrorMsg('Tên đăng nhập không được vượt quá 100 ký tự.');
      return;
    }

    if (password.length > 100) {
      setErrorMsg('Mật khẩu không được vượt quá 100 ký tự.');
      return;
    }

    submitLockRef.current = true;
    setLoading(true);

    try {
      const res = (await axiosClient.post(
        API_ENDPOINTS.AUTH.LOGIN,
        {
          username: cleanUsername,
          password,
        },
        {
          _bypassSessionAbort: true,
          _skipSessionInvalidation: true,
        } as Record<string, unknown>
      )) as unknown as ApiEnvelope<LoginResponseData> | { token?: string; user?: LoginResponseData['user'] };

      const envelopeData = (res as ApiEnvelope<LoginResponseData>)?.data;
      const token = envelopeData?.token || (res as { token?: string })?.token;
      const user = envelopeData?.user || (res as { user?: LoginResponseData['user'] })?.user;

      if (!token || typeof token !== 'string' || !user || typeof user !== 'object' || !user.role) {
        clearAuthSession('real');
        setErrorMsg('Phản hồi từ máy chủ không hợp lệ: Thiếu token xác thực hoặc dữ liệu người dùng.');
        return;
      }

      if (user.isActive === false) {
        clearAuthSession('real');
        setErrorMsg('Tài khoản của bạn đã bị vô hiệu hóa. Vui lòng liên hệ Quản trị viên.');
        return;
      }
      if (user.role === 'RESIDENT' && user.isApproved === false) {
        clearAuthSession('real');
        setErrorMsg('Tài khoản cư dân đang chờ Ban quản lý phê duyệt.');
        return;
      }

      // Đăng nhập thường luôn thoát chế độ DEMO và vào REAL MODE (1 phiên duy nhất trong localStorage)
      setDemoSessionActive(false);
      const saved = setAuthSession(token, user);
      if (!saved) {
        clearAuthSession('real');
        setErrorMsg('Không thể khởi tạo phiên đăng nhập an toàn. Vui lòng thử lại.');
        return;
      }

      const targetPath = getRootRedirectPath(user.role);
      if (targetPath === '/login') {
        clearAuthSession('real');
        setErrorMsg(`Vai trò người dùng [${user.role}] không được hỗ trợ trên cổng quản trị.`);
        return;
      }
      setPassword('');
      const fromState = (location.state as { from?: unknown } | null)?.from;
      navigate(resolvePostLoginDestination(user.role, fromState), { replace: true });
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const errObj = err as { status?: number; message?: string; data?: { message?: string }; raw?: { message?: string } };
      const message =
        errObj?.status === 503
          ? 'Dịch vụ xác thực đang tạm gián đoạn (503). Vui lòng thử lại sau.'
          : errObj?.message ||
            errObj?.data?.message ||
            errObj?.raw?.message ||
            (typeof err === 'string' ? err : 'Tài khoản hoặc mật khẩu không chính xác.');
      setErrorMsg(message);
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  const handleResidentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || loading || demoLoading) return;
    setErrorMsg('');
    setSessionNotice('');
    setRegSuccess('');

    const cleanUsername = regUsername.trim();
    const cleanFullName = regFullName.trim();
    if (cleanUsername.length < 3 || cleanUsername.length > 50 || !/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
      setErrorMsg('Tên đăng nhập phải dài 3–50 ký tự, chỉ gồm chữ không dấu, số và dấu gạch dưới (_).');
      return;
    }
    if (cleanFullName.length < 2 || cleanFullName.length > 100) {
      setErrorMsg('Họ và tên phải có độ dài từ 2 đến 100 ký tự.');
      return;
    }
    const pwdErr = validateWebPassword(regPassword, 'Mật khẩu');
    if (pwdErr) {
      setErrorMsg(pwdErr);
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg('Xác nhận mật khẩu không khớp.');
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    try {
      const res = (await axiosClient.post(API_ENDPOINTS.AUTH.REGISTER, {
        username: cleanUsername,
        fullName: cleanFullName,
        password: regPassword,
        confirmPassword: regConfirmPassword,
        phone: regPhone.trim() || undefined,
        email: regEmail.trim() || undefined,
        roomNumber: regRoomNumber.trim() || undefined,
      })) as unknown as ApiEnvelope<unknown>;

      if (!isMountedRef.current) return;
      setRegSuccess(
        res?.message ||
          'Đăng ký tài khoản cư dân thành công. Vui lòng chờ Ban Quản Lý phê duyệt trước khi đăng nhập.'
      );
      setUsername(cleanUsername);
      setRegPassword('');
      setRegConfirmPassword('');
      setIsRegisterMode(false);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const errObj = err as { message?: string; data?: { message?: string } };
      setErrorMsg(errObj?.message || errObj?.data?.message || 'Không thể đăng ký tài khoản cư dân.');
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 relative">
      {/* Nút DEMO ở góc trên bên phải màn hình đăng nhập */}
      <div className="fixed top-4 right-4 z-20">
        <button
          type="button"
          onClick={() => void handleEnterDemo()}
          disabled={loading || demoLoading}
          data-testid="demo-mode-button"
          title="Vào thẳng giao diện tổng hợp cả 4 vai trò (không cần nhập tài khoản mật khẩu)"
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white text-sm font-extrabold tracking-wide shadow-md shadow-amber-500/25 border border-amber-400 transition disabled:opacity-60"
        >
          <span>{demoLoading ? 'Đang vào DEMO...' : 'DEMO'}</span>
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-xl shadow-lg p-6 sm:p-8 border border-slate-200 border-t-4 border-t-indigo-600">
          <h1 className="text-2xl font-bold text-center text-slate-800 mb-2">
            {isRegisterMode ? 'Đăng ký Tài khoản Cư dân' : 'Đăng nhập Hệ thống Chung cư'}
          </h1>
          <p className="text-xs text-center text-slate-500 mb-5">
            {isRegisterMode
              ? 'Tài khoản mới cần Ban quản lý phê duyệt trước khi sử dụng'
              : 'Dành cho Ban quản lý, Quản trị viên, Kỹ thuật viên và Cư dân'}
          </p>

          {sessionNotice && !errorMsg && (
            <div role="status" className="mb-4 text-sm text-amber-800 bg-amber-50 p-3 rounded border border-amber-200">
              {sessionNotice}
            </div>
          )}
          {regSuccess && !errorMsg && (
            <div role="status" className="mb-4 text-sm text-emerald-700 bg-emerald-50 p-3 rounded border border-emerald-200">
              {regSuccess}
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="mb-4 text-sm text-red-600 bg-red-50 p-3 rounded border border-red-200">
              {errorMsg}
            </div>
          )}

          {isRegisterMode ? (
            <ResidentRegisterForm
              regUsername={regUsername}
              setRegUsername={setRegUsername}
              regFullName={regFullName}
              setRegFullName={setRegFullName}
              regPhone={regPhone}
              setRegPhone={setRegPhone}
              regRoomNumber={regRoomNumber}
              setRegRoomNumber={setRegRoomNumber}
              regEmail={regEmail}
              setRegEmail={setRegEmail}
              regPassword={regPassword}
              setRegPassword={setRegPassword}
              regConfirmPassword={regConfirmPassword}
              setRegConfirmPassword={setRegConfirmPassword}
              loading={loading}
              onSubmit={handleResidentRegister}
              onBackToLogin={() => {
                setIsRegisterMode(false);
                setErrorMsg('');
              }}
            />
          ) : (
            <>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-username" className="block text-sm font-medium text-slate-700 mb-1">
                    Tài khoản / Email / Số điện thoại
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Nhập tên đăng nhập, email hoặc SĐT"
                  />
                </div>
                <div>
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      className="w-full min-h-[44px] border rounded-lg pl-3 pr-20 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Nhập mật khẩu"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-slate-600 hover:text-indigo-600"
                    >
                      {showPassword ? 'Ẩn' : 'Hiện'}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading || demoLoading}
                  className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2 rounded-lg transition disabled:bg-indigo-400"
                >
                  {loading ? 'Đang xác thực...' : 'Đăng nhập'}
                </button>
              </form>

              <div className="mt-4 pt-3 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setIsRegisterMode(true);
                    setErrorMsg('');
                    setRegSuccess('');
                  }}
                  className="text-xs font-semibold text-sky-700 hover:text-sky-900"
                >
                  Cư dân mới? Đăng ký tài khoản chờ BQL duyệt
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
