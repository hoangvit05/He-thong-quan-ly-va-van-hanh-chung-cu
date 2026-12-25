import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import { useAuth } from '../../contexts/AuthContext';
import {
  ApiEnvelope,
  clearAuthSession,
  saveAuthRedirectNotice,
} from '../../utils/auth';
import {
  ResidentProfile,
  validateResidentPasswordChange,
} from '../../utils/residentPortal';
import {
  AlertBanner,
  Badge,
  Button,
  LoadingSpinner,
  Modal,
} from '../../components/common';

interface ResidentSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsTab = 'profile' | 'security';

export const ResidentSettingsModal: React.FC<ResidentSettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const navigate = useNavigate();
  const { isTestMode, logoutActiveSlot, logoutAllSlots } = useAuth();
  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);
  const passwordLockRef = useRef(false);
  const passwordAbortRef = useRef<AbortController | null>(null);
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
      onClose();
      navigate('/login', { replace: true });
    }
  };

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');
  const [profile, setProfile] = useState<ResidentProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [isEditingContact, setIsEditingContact] = useState(false);
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState('');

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
      const res = (await axiosClient.get(
        API_ENDPOINTS.AUTH.ME
      )) as unknown as ApiEnvelope<ResidentProfile>;
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      if (res?.success && res.data) {
        setProfile(res.data);
        setContactPhone(res.data.phone || '');
        setContactEmail(res.data.email || '');
      } else {
        setError('Không thể tải thông tin cá nhân cư dân.');
      }
    } catch (err: unknown) {
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      setError((err as { message?: string })?.message || 'Không thể tải thông tin cá nhân.');
    } finally {
      if (seq === fetchSeqRef.current && isMountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      passwordAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('profile');
      setNotice('');
      setError('');
      setContactError('');
      setIsEditingContact(false);
      setPasswordError('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswords(false);
      void loadProfile();
    } else {
      passwordAbortRef.current?.abort();
    }
  }, [isOpen, loadProfile]);

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactBusy) return;
    setContactBusy(true);
    setContactError('');
    setNotice('');
    try {
      const res = (await axiosClient.put(API_ENDPOINTS.AUTH.ME, {
        phone: contactPhone.trim() || null,
        email: contactEmail.trim() || null,
      })) as unknown as ApiEnvelope<ResidentProfile>;
      if (!isMountedRef.current) return;
      if (res?.data) {
        setProfile(res.data);
        setContactPhone(res.data.phone || '');
        setContactEmail(res.data.email || '');
      }
      setIsEditingContact(false);
      setNotice(res?.message || 'Cập nhật thông tin liên hệ thành công.');
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setContactError((err as { message?: string })?.message || 'Không thể cập nhật thông tin liên hệ.');
    } finally {
      if (isMountedRef.current) {
        setContactBusy(false);
      }
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordLockRef.current || passwordBusy) return;

    const validationErr = validateResidentPasswordChange(
      currentPassword,
      newPassword,
      confirmPassword
    );
    if (validationErr) {
      setPasswordError(validationErr);
      return;
    }

    passwordLockRef.current = true;
    setPasswordBusy(true);
    setPasswordError('');
    setNotice('');

    const abort = new AbortController();
    passwordAbortRef.current = abort;

    try {
      await axiosClient.post(
        API_ENDPOINTS.AUTH.CHANGE_PASSWORD,
        {
          currentPassword,
          newPassword,
          confirmPassword,
        },
        { signal: abort.signal }
      );

      if (!isMountedRef.current || abort.signal.aborted) return;

      const redirectMsg =
        'Đã đổi mật khẩu thành công. Phiên cũ đã được thu hồi, vui lòng đăng nhập lại với mật khẩu mới.';
      saveAuthRedirectNotice(redirectMsg);
      clearAuthSession();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onClose();
      navigate('/login', { replace: true });
    } catch (err: unknown) {
      if (!isMountedRef.current || abort.signal.aborted) return;
      setPasswordError((err as { message?: string })?.message || 'Không thể đổi mật khẩu lúc này.');
    } finally {
      if (passwordAbortRef.current === abort) {
        passwordAbortRef.current = null;
      }
      passwordLockRef.current = false;
      if (isMountedRef.current) {
        setPasswordBusy(false);
      }
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!passwordBusy && !contactBusy) onClose();
      }}
      title="Cài đặt tài khoản"
      description="Quản lý thông tin cá nhân, căn hộ và đổi mật khẩu"
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" role="tablist" aria-label="Cài đặt tài khoản">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => setActiveTab('profile')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold min-h-[44px] transition ${
              activeTab === 'profile'
                ? 'bg-sky-100 text-sky-900 border border-sky-200'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Thông tin cá nhân
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'security'}
            onClick={() => setActiveTab('security')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold min-h-[44px] transition ${
              activeTab === 'security'
                ? 'bg-rose-100 text-rose-900 border border-rose-200'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Đổi mật khẩu
          </button>
        </div>

        {notice && (
          <AlertBanner type="success" message={notice} onClose={() => setNotice('')} />
        )}

        {activeTab === 'profile' && (
          <div className="space-y-4">
            {error && <AlertBanner type="error" message={error} onClose={() => setError('')} />}

            {loading && !profile ? (
              <div className="py-8 flex justify-center">
                <LoadingSpinner text="Đang tải thông tin cá nhân..." />
              </div>
            ) : profile ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <h3 className="text-base font-bold text-slate-900">{profile.fullName}</h3>
                  <Badge variant="sky" dot>
                    Cư dân
                  </Badge>
                </div>

                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">Tên đăng nhập</dt>
                    <dd className="font-semibold text-slate-800">{profile.username}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">Email</dt>
                    <dd className="font-medium text-slate-800">{profile.email || 'Chưa cập nhật'}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Số điện thoại</dt>
                    <dd className="font-medium text-slate-800">{profile.phone || 'Chưa cập nhật'}</dd>
                  </div>
                </dl>

                <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-3.5 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-blue-800">
                    Thông tin căn hộ
                  </h4>
                  {profile.room ? (
                    <dl className="space-y-2 text-sm">
                      <div className="flex justify-between gap-4 border-b border-blue-100/80 pb-2">
                        <dt className="text-slate-500">Số phòng</dt>
                        <dd className="font-bold text-blue-700">Phòng {profile.room.roomNumber}</dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-blue-100/80 pb-2">
                        <dt className="text-slate-500">Tầng</dt>
                        <dd className="font-medium text-slate-800">Tầng {profile.room.floor}</dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-slate-500">Diện tích</dt>
                        <dd className="font-medium text-slate-800">{profile.room.area} m²</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Tài khoản của bạn hiện chưa được gắn căn hộ. Vui lòng liên hệ Ban quản lý để được hỗ trợ cập nhật.
                    </p>
                  )}
                </div>

                {!isEditingContact ? (
                  <div className="pt-2 flex justify-end gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setContactPhone(profile.phone || '');
                        setContactEmail(profile.email || '');
                        setContactError('');
                        setIsEditingContact(true);
                      }}
                    >
                      Cập nhật liên hệ
                    </Button>
                    <Button variant="ghost" size="sm" onClick={onClose}>
                      Đóng
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleSaveContact} className="pt-3 border-t border-slate-100 space-y-3">
                    {contactError && <AlertBanner type="error" message={contactError} />}
                    <div>
                      <label htmlFor="settings-edit-phone" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Số điện thoại
                      </label>
                      <input
                        id="settings-edit-phone"
                        type="text"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        disabled={contactBusy}
                        placeholder="0901234567"
                        className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="settings-edit-email" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Email
                      </label>
                      <input
                        id="settings-edit-email"
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        disabled={contactBusy}
                        placeholder="cudan@example.com"
                        className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={contactBusy}
                        onClick={() => setIsEditingContact(false)}
                      >
                        Hủy
                      </Button>
                      <Button type="submit" variant="primary" size="sm" isLoading={contactBusy}>
                        Lưu liên hệ
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            ) : null}
          </div>
        )}

        {activeTab === 'security' && (
          <form onSubmit={handleChangePassword} className="space-y-4">
            <p className="text-xs text-slate-500">
              Đổi mật khẩu định kỳ để bảo vệ tài khoản. Sau khi đổi mật khẩu, hệ thống sẽ thu hồi phiên cũ và yêu cầu đăng nhập lại.
            </p>

            {passwordError && (
              <AlertBanner
                type="error"
                message={passwordError}
                onClose={() => setPasswordError('')}
              />
            )}

            <div>
              <label htmlFor="settings-current-pw" className="block text-sm font-semibold text-slate-700 mb-1">
                Mật khẩu hiện tại
              </label>
              <input
                id="settings-current-pw"
                type={showPasswords ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={passwordBusy}
                maxLength={100}
                required
                className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="settings-new-pw" className="block text-sm font-semibold text-slate-700 mb-1">
                Mật khẩu mới (6–100 ký tự, tối đa 72 byte UTF-8)
              </label>
              <input
                id="settings-new-pw"
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={passwordBusy}
                maxLength={100}
                required
                className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="settings-confirm-pw" className="block text-sm font-semibold text-slate-700 mb-1">
                Nhập lại mật khẩu mới
              </label>
              <input
                id="settings-confirm-pw"
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={passwordBusy}
                maxLength={100}
                required
                className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showPasswords}
                onChange={(e) => setShowPasswords(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600"
              />
              <span>Hiển thị mật khẩu</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="secondary"
                disabled={passwordBusy}
                onClick={onClose}
              >
                Đóng
              </Button>
              <Button type="submit" variant="primary" isLoading={passwordBusy}>
                Lưu mật khẩu mới
              </Button>
            </div>
          </form>
        )}

        <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {isTestMode ? 'Đang ở chế độ DEMO' : 'Kết thúc phiên đăng nhập hiện tại'}
          </span>
          <button
            type="button"
            disabled={loggingOut || passwordBusy || contactBusy}
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-3.5 py-2 rounded-lg transition min-h-[38px] disabled:opacity-60"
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
      </div>
    </Modal>
  );
};

export default ResidentSettingsModal;
