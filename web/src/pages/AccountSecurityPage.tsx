import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { useAuth } from '../contexts/AuthContext';
import { ApiEnvelope, saveAuthRedirectNotice } from '../utils/auth';
import { getRoleDisplayName } from '../constants/menu';
import { validateResidentPasswordChange } from '../utils/residentPortal';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FeatureHeader,
  LoadingSpinner,
} from '../components/common';

function getRoleBadgeVariant(role: string) {
  switch (role) {
    case 'ADMIN':
      return 'danger' as const;
    case 'BQL':
      return 'primary' as const;
    case 'TECHNICIAN':
      return 'success' as const;
    default:
      return 'neutral' as const;
  }
}

interface StaffProfileData {
  id: number;
  username: string;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  role: string;
  isActive?: boolean;
  createdAt?: string;
}

export const AccountSecurityPage: React.FC = () => {
  const navigate = useNavigate();
  const { isTestMode, logoutActiveSlot, logoutAllSlots, clearActiveSession } = useAuth();
  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut || passwordBusy || contactBusy) return;
    setLoggingOut(true);
    try {
      if (isTestMode) {
        await logoutAllSlots();
      } else {
        await logoutActiveSlot();
      }
    } finally {
      if (isMountedRef.current) {
        setLoggingOut(false);
      }
      navigate('/login', { replace: true });
    }
  };

  const [profile, setProfile] = useState<StaffProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [contactMsg, setContactMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const loadProfile = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = (await axiosClient.get(API_ENDPOINTS.AUTH.ME)) as unknown as ApiEnvelope<StaffProfileData>;
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      if (res?.success && res.data) {
        setProfile(res.data);
        setPhoneInput(res.data.phone || '');
        setEmailInput(res.data.email || '');
      } else {
        setError('Không thể tải thông tin tài khoản cá nhân.');
      }
    } catch (err: unknown) {
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      setError((err as { message?: string })?.message || 'Không thể tải thông tin tài khoản.');
    } finally {
      if (seq === fetchSeqRef.current && isMountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadProfile();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadProfile]);

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactBusy) return;
    setContactBusy(true);
    setContactMsg(null);
    try {
      const res = (await axiosClient.put(API_ENDPOINTS.AUTH.ME, {
        phone: phoneInput.trim() || null,
        email: emailInput.trim() || null,
      })) as unknown as ApiEnvelope<StaffProfileData>;
      if (!isMountedRef.current) return;
      if (res?.data) {
        setProfile(res.data);
        setPhoneInput(res.data.phone || '');
        setEmailInput(res.data.email || '');
      }
      setContactMsg({
        type: 'success',
        text: res?.message || 'Cập nhật thông tin liên hệ thành công.',
      });
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setContactMsg({
        type: 'error',
        text: (err as { message?: string })?.message || 'Không thể cập nhật thông tin liên hệ.',
      });
    } finally {
      if (isMountedRef.current) {
        setContactBusy(false);
      }
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordBusy) return;

    const validationErr = validateResidentPasswordChange(currentPassword, newPassword, confirmPassword);
    if (validationErr) {
      setPasswordError(validationErr);
      return;
    }

    setPasswordBusy(true);
    setPasswordError('');
    try {
      await axiosClient.post(API_ENDPOINTS.AUTH.CHANGE_PASSWORD, {
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (!isMountedRef.current) return;
      saveAuthRedirectNotice(
        'Đã đổi mật khẩu thành công. Phiên cũ của tài khoản này đã được thu hồi, vui lòng đăng nhập lại.'
      );
      clearActiveSession();
      navigate('/login', { replace: true });
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setPasswordError((err as { message?: string })?.message || 'Không thể đổi mật khẩu lúc này.');
    } finally {
      if (isMountedRef.current) {
        setPasswordBusy(false);
      }
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <FeatureHeader
        accent="violet"
        eyebrow="Cá nhân & Bảo mật"
        icon=""
        title="Tài khoản & Bảo mật"
        description="Cập nhật thông tin liên hệ cá nhân và thay đổi mật khẩu đăng nhập"
      />

      {error && <AlertBanner type="error" message={error} onClose={() => setError('')} />}

      {loading && !profile ? (
        <Card>
          <CardContent>
            <div className="py-12 flex justify-center">
              <LoadingSpinner size="lg" text="Đang tải hồ sơ tài khoản..." />
            </div>
          </CardContent>
        </Card>
      ) : (
        profile && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="border-t-4 border-t-indigo-500">
              <CardHeader className="bg-indigo-50/40">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>{profile.fullName}</CardTitle>
                  <Badge variant={getRoleBadgeVariant(profile.role)} dot>
                    {getRoleDisplayName(profile.role)}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveContact} className="space-y-4">
                  {contactMsg && (
                    <AlertBanner
                      type={contactMsg.type}
                      message={contactMsg.text}
                      onClose={() => setContactMsg(null)}
                    />
                  )}
                  <div className="text-sm flex justify-between border-b border-slate-100 pb-2">
                    <span className="text-slate-500">Tên đăng nhập</span>
                    <span className="font-semibold text-slate-800">{profile.username}</span>
                  </div>
                  <div>
                    <label htmlFor="staff-phone" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Số điện thoại liên hệ
                    </label>
                    <input
                      id="staff-phone"
                      type="text"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      disabled={contactBusy}
                      placeholder="0901234567"
                      className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="staff-email" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Email
                    </label>
                    <input
                      id="staff-email"
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      disabled={contactBusy}
                      placeholder="staff@chungcu.internal"
                      className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <Button type="submit" variant="primary" isLoading={contactBusy}>
                    Lưu thông tin liên hệ
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-t-4 border-t-rose-500">
              <CardHeader className="bg-rose-50/40">
                <CardTitle className="text-rose-950">Đổi mật khẩu</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleChangePassword} className="space-y-4">
                  {passwordError && (
                    <AlertBanner
                      type="error"
                      message={passwordError}
                      onClose={() => setPasswordError('')}
                    />
                  )}
                  <div>
                    <label htmlFor="staff-cur-pw" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Mật khẩu hiện tại
                    </label>
                    <input
                      id="staff-cur-pw"
                      type={showPasswords ? 'text' : 'password'}
                      required
                      maxLength={100}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      disabled={passwordBusy}
                      className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="staff-new-pw" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Mật khẩu mới (6–100 ký tự)
                    </label>
                    <input
                      id="staff-new-pw"
                      type={showPasswords ? 'text' : 'password'}
                      required
                      maxLength={100}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      disabled={passwordBusy}
                      className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="staff-confirm-pw" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Xác nhận mật khẩu mới
                    </label>
                    <input
                      id="staff-confirm-pw"
                      type={showPasswords ? 'text' : 'password'}
                      required
                      maxLength={100}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      disabled={passwordBusy}
                      className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showPasswords}
                      onChange={(e) => setShowPasswords(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-rose-600"
                    />
                    <span>Hiển thị mật khẩu</span>
                  </label>
                  <div>
                    <Button type="submit" variant="primary" isLoading={passwordBusy}>
                      Cập nhật mật khẩu
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )
      )}

      <Card className="border-t-4 border-t-rose-400">
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Phiên đăng nhập</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isTestMode
                  ? 'Thoát khỏi chế độ DEMO và quay lại màn hình đăng nhập.'
                  : 'Đăng xuất an toàn khỏi tài khoản hiện tại trên thiết bị này.'}
              </p>
            </div>
            <button
              type="button"
              disabled={loggingOut || passwordBusy || contactBusy}
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 text-sm font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-4 py-2 rounded-lg transition min-h-[42px] shadow-sm disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
              <span>{isTestMode ? 'Thoát DEMO' : 'Đăng xuất'}</span>
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default AccountSecurityPage;
