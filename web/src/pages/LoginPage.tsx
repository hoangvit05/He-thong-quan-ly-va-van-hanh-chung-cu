import React, { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { Header } from '../components/Layout/Header';
import { MENU_ITEMS } from '../constants/menu';
import { useAuth } from '../contexts/AuthContext';
import {
  setAuthSession,
  clearAuthSession,
  getRootRedirectPath,
  consumeAuthRedirectNotice,
  validateWebPassword,
  ApiEnvelope,
  LoginResponseData,
  AppRole,
  WEB_PORTAL_ROLES,
} from '../utils/auth';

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

const SLOT_DESCRIPTIONS: Record<AppRole, string> = {
  ADMIN: 'Quản trị hệ thống & tài khoản nhân sự',
  BQL: 'Ban quản lý tòa nhà, cư dân, sự cố & thu phí',
  TECHNICIAN: 'Kỹ thuật viên xử lý bảo trì & vật tư',
  RESIDENT: 'Cổng cư dân tra cứu căn hộ, hóa đơn & báo hỏng',
};

export const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const [loading, setLoading] = useState(false);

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
    isTestMode,
    activeActor,
    activeUser,
    isAuthenticated,
    actorSlots,
    loginIntoSession,
    getActorDestinationPath,
  } = useAuth();

  const stateTargetSlot = (location.state as { targetSlot?: unknown } | null)?.targetSlot;
  const initialSlot: AppRole =
    typeof stateTargetSlot === 'string' && WEB_PORTAL_ROLES.includes(stateTargetSlot as AppRole)
      ? (stateTargetSlot as AppRole)
      : activeActor ?? 'ADMIN';

  const [selectedSlot, setSelectedSlot] = useState<AppRole>(initialSlot);

  useEffect(() => {
    if (isTestMode && activeActor) {
      setSelectedSlot(activeActor);
      setErrorMsg('');
      setPassword('');
      if (activeActor !== 'RESIDENT') {
        setIsRegisterMode(false);
      }
    }
  }, [activeActor, isTestMode]);

  useEffect(() => {
    isMountedRef.current = true;
    const notice = consumeAuthRedirectNotice();
    if (notice) {
      setSessionNotice(notice);
    }
    if (isAuthenticated && activeUser?.role) {
      const target = isTestMode
        ? getActorDestinationPath(activeUser.role)
        : getRootRedirectPath(activeUser.role);
      if (target !== '/login') {
        navigate(target, { replace: true });
      }
    }
    return () => {
      isMountedRef.current = false;
    };
  }, [activeUser?.role, getActorDestinationPath, isAuthenticated, isTestMode, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || loading) return;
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

      // 1. Trích xuất đúng token và user theo Backend response envelope: { success: true, data: { token, user }, message }
      const envelopeData = (res as ApiEnvelope<LoginResponseData>)?.data;
      const token = envelopeData?.token || (res as { token?: string })?.token;
      const user = envelopeData?.user || (res as { user?: LoginResponseData['user'] })?.user;

      // 2. Kiểm tra token và user hợp lệ từ Backend
      if (!token || typeof token !== 'string' || !user || typeof user !== 'object' || !user.role) {
        if (!isTestMode) clearAuthSession();
        setErrorMsg('Phản hồi từ máy chủ không hợp lệ: Thiếu token xác thực hoặc dữ liệu người dùng.');
        return;
      }

      // 3. Chặn tài khoản bị vô hiệu hóa hoặc cư dân chưa được phê duyệt
      if (user.isActive === false) {
        if (!isTestMode) clearAuthSession();
        setErrorMsg('Tài khoản của bạn đã bị vô hiệu hóa. Vui lòng liên hệ Quản trị viên.');
        return;
      }
      if (user.role === 'RESIDENT' && user.isApproved === false) {
        if (!isTestMode) clearAuthSession();
        setErrorMsg('Tài khoản cư dân đang chờ Ban quản lý phê duyệt.');
        return;
      }

      // 4. Trong TEST MODE: bắt buộc Role từ Backend phải khớp khe đang chọn và lưu vào Session Vault độc lập
      if (isTestMode) {
        if (user.role !== selectedSlot) {
          setErrorMsg(
            `Tài khoản [${user.username || cleanUsername}] có vai trò ${user.role}, không khớp với khe [${selectedSlot}] đang chọn. Vui lòng chọn nút ${user.role} ở thanh trên hoặc đăng nhập bằng tài khoản ${selectedSlot}.`
          );
          return;
        }
        const slotResult = loginIntoSession(token, user, selectedSlot);
        if (!slotResult.ok) {
          setErrorMsg(slotResult.error || 'Không thể lưu phiên vào khe đã chọn.');
          return;
        }
      } else {
        // REAL MODE: lưu 1 phiên duy nhất qua setAuthSession(token, user)
        const sessionSaved = setAuthSession(token, user);
        if (!sessionSaved) {
          clearAuthSession();
          setErrorMsg('Không thể khởi tạo phiên đăng nhập an toàn. Vui lòng thử lại.');
          return;
        }
      }

      // 5. Điều hướng đúng phân hệ theo role
      const targetPath = getRootRedirectPath(user.role);
      if (targetPath === '/login') {
        if (!isTestMode) clearAuthSession();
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

  const activeSlotInfo = actorSlots.find((s) => s.role === selectedSlot);
  const canShowResidentRegister = !isTestMode || selectedSlot === 'RESIDENT';

  const handleResidentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || loading) return;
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
    <div className="min-h-screen flex flex-col bg-slate-100">
      {isTestMode && (
        <Header
          variant="login"
          selectedLoginSlot={selectedSlot}
          onSelectLoginSlot={(role) => {
            setSelectedSlot(role);
            setErrorMsg('');
            setRegSuccess('');
            setPassword('');
            if (role !== 'RESIDENT') {
              setIsRegisterMode(false);
            }
          }}
        />
      )}

      <div className="flex-1 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-xl shadow-lg p-6 sm:p-8 border border-slate-200">
          <h1 className="text-2xl font-bold text-center text-slate-800 mb-2">
            {isRegisterMode && canShowResidentRegister
              ? 'Đăng Ký Tài Khoản Cư Dân'
              : 'Đăng Nhập Hệ Thống Chung Cư'}
          </h1>
          <p className="text-xs text-center text-slate-500 mb-5">
            {isRegisterMode && canShowResidentRegister
              ? 'Tài khoản mới cần Ban Quản Lý phê duyệt trước khi sử dụng'
              : 'Dành cho Ban Quản Lý, Quản trị viên, Kỹ thuật viên và Cư dân'}
          </p>

          {isTestMode && (
            <div className="mb-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600">Khe đăng nhập (TEST MODE):</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                  {selectedSlot}
                </span>
              </div>
              <p className="text-slate-500">{SLOT_DESCRIPTIONS[selectedSlot]}</p>
              {activeSlotInfo?.isLoggedIn ? (
                <p className="text-emerald-700 font-medium">
                  Khe này đã có phiên hợp lệ ({activeSlotInfo.user?.username}). Bạn có thể chuyển trực tiếp từ thanh trên.
                </p>
              ) : (
                <p className="text-amber-700 font-medium">
                  Khe {selectedSlot} chưa đăng nhập. Vui lòng xác thực bằng tài khoản đúng vai trò {selectedSlot}.
                </p>
              )}
            </div>
          )}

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

          {isRegisterMode && canShowResidentRegister ? (
            <form onSubmit={handleResidentRegister} className="space-y-3">
              <div>
                <label htmlFor="reg-username" className="block text-sm font-medium text-slate-700 mb-1">
                  Tên đăng nhập <span className="text-rose-500">*</span>
                </label>
                <input
                  id="reg-username"
                  type="text"
                  required
                  className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="vd: cudan_205"
                />
              </div>
              <div>
                <label htmlFor="reg-fullname" className="block text-sm font-medium text-slate-700 mb-1">
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  placeholder="Nguyễn Văn An"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-phone" className="block text-sm font-medium text-slate-700 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    id="reg-phone"
                    type="text"
                    className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="0901234567"
                  />
                </div>
                <div>
                  <label htmlFor="reg-room" className="block text-sm font-medium text-slate-700 mb-1">
                    Số căn hộ (nếu có)
                  </label>
                  <input
                    id="reg-room"
                    type="text"
                    className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                    value={regRoomNumber}
                    onChange={(e) => setRegRoomNumber(e.target.value)}
                    placeholder="vd: 101"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700 mb-1">
                  Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="cudan@example.com"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700 mb-1">
                    Mật khẩu <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                  />
                </div>
                <div>
                  <label htmlFor="reg-confirm" className="block text-sm font-medium text-slate-700 mb-1">
                    Nhập lại MK <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="reg-confirm"
                    type="password"
                    required
                    className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Khớp mật khẩu"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] bg-sky-600 hover:bg-sky-700 text-white font-medium py-2 rounded-lg transition disabled:bg-sky-400"
              >
                {loading ? 'Đang gửi đăng ký...' : 'Gửi Đăng Ký Cư Dân'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsRegisterMode(false);
                  setErrorMsg('');
                }}
                className="w-full text-center text-xs font-semibold text-indigo-600 hover:text-indigo-800 py-1.5"
              >
                Quay lại đăng nhập
              </button>
            </form>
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
                  disabled={loading}
                  className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2 rounded-lg transition disabled:bg-indigo-400"
                >
                  {loading
                    ? 'Đang xác thực...'
                    : isTestMode
                    ? `Đăng Nhập Slot ${selectedSlot}`
                    : 'Đăng Nhập'}
                </button>
              </form>

              {canShowResidentRegister && (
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
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
