import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import {
  ApiEnvelope,
  clearAuthSession,
  saveAuthRedirectNotice,
} from '../../utils/auth';
import {
  ResidentProfile,
  getResidentRoomStatusLabel,
  validateResidentPasswordChange,
} from '../../utils/residentPortal';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  LoadingSpinner,
} from '../../components/common';

export const ResidentProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);
  const passwordLockRef = useRef(false);
  const passwordAbortRef = useRef<AbortController | null>(null);

  const [profile, setProfile] = useState<ResidentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordNotice, setPasswordNotice] = useState('');

  const [isEditingContact, setIsEditingContact] = useState(false);
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState('');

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
        setError('Không thể tải thông tin tài khoản cư dân.');
      }
    } catch (err: unknown) {
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      const msg = (err as { message?: string })?.message || 'Không thể tải hồ sơ cư dân.';
      setError(msg);
    } finally {
      if (seq === fetchSeqRef.current && isMountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadProfile();
    const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactBusy) return;
    setContactBusy(true);
    setContactError('');
    setPasswordNotice('');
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
      setPasswordNotice(res?.message || 'Cập nhật thông tin liên hệ thành công.');
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setContactError((err as { message?: string })?.message || 'Không thể cập nhật thông tin liên hệ.');
    } finally {
      if (isMountedRef.current) {
        setContactBusy(false);
      }
    }
  };

  return () => {
      isMountedRef.current = false;
      passwordAbortRef.current?.abort();
    };
  }, [loadProfile]);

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
    setPasswordNotice('');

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

      const notice =
        'Đã đổi mật khẩu thành công. Phiên cũ đã được thu hồi, vui lòng đăng nhập lại với mật khẩu mới.';
      saveAuthRedirectNotice(notice);
      clearAuthSession();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setIsChangingPassword(false);
      setPasswordNotice(notice);
      navigate('/login', { replace: true });
    } catch (err: unknown) {
      if (!isMountedRef.current || abort.signal.aborted) return;
      const msg = (err as { message?: string })?.message || 'Không thể đổi mật khẩu lúc này.';
      setPasswordError(msg);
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

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactBusy) return;
    setContactBusy(true);
    setContactError('');
    setPasswordNotice('');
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
      setPasswordNotice(res?.message || 'Cập nhật thông tin liên hệ thành công.');
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setContactError((err as { message?: string })?.message || 'Không thể cập nhật thông tin liên hệ.');
    } finally {
      if (isMountedRef.current) {
        setContactBusy(false);
      }
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Căn hộ của tôi</h1>
          <p className="text-sm text-slate-500 mt-1">
            Thông tin cá nhân, căn hộ đang cư trú và quản lý bảo mật tài khoản
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void loadProfile()}
          isLoading={loading}
        >
          Tải lại hồ sơ
        </Button>
      </div>

      {error && (
        <AlertBanner
          type="error"
          message={error}
          onClose={() => setError('')}
        />
      )}

      {passwordNotice && (
        <AlertBanner
          type="success"
          message={passwordNotice}
          onClose={() => setPasswordNotice('')}
        />
      )}

      {loading && !profile ? (
        <Card>
          <div className="py-12 flex justify-center">
            <LoadingSpinner size="lg" text="Đang tải thông tin cư dân..." />
          </div>
        </Card>
      ) : (
        profile && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>{profile.fullName}</CardTitle>
                  <Badge variant={profile.isApproved ? 'success' : 'warning'} dot>
                    {profile.isApproved ? 'Đã phê duyệt' : 'Chờ phê duyệt'}
                  </Badge>
                </div>
              </CardHeader>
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

              {!isEditingContact ? (
                <div className="mt-4 pt-3 border-t border-slate-100">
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
                </div>
              ) : (
                <form onSubmit={handleSaveContact} className="mt-4 pt-3 border-t border-slate-100 space-y-3">
                  {contactError && <AlertBanner type="error" message={contactError} />}
                  <div>
                    <label htmlFor="res-edit-phone" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Số điện thoại
                    </label>
                    <input
                      id="res-edit-phone"
                      type="text"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      disabled={contactBusy}
                      placeholder="0901234567"
                      className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="res-edit-email" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Email
                    </label>
                    <input
                      id="res-edit-email"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      disabled={contactBusy}
                      placeholder="cudan@example.com"
                      className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" variant="primary" size="sm" isLoading={contactBusy}>
                      Lưu liên hệ
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={contactBusy}
                      onClick={() => setIsEditingContact(false)}
                    >
                      Hủy
                    </Button>
                  </div>
                </form>
              )}
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Thông tin căn hộ</CardTitle>
              </CardHeader>
              {profile.room ? (
                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">Số phòng</dt>
                    <dd className="font-bold text-indigo-700">Phòng {profile.room.roomNumber}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">Tầng</dt>
                    <dd className="font-medium text-slate-800">Tầng {profile.room.floor}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">Diện tích</dt>
                    <dd className="font-medium text-slate-800">{profile.room.area} m²</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Trạng thái phòng</dt>
                    <dd className="font-medium text-slate-800">{getResidentRoomStatusLabel(profile.room.status)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-slate-600 leading-relaxed">
                  Tài khoản của bạn hiện chưa được gắn căn hộ. Vui lòng liên hệ Ban quản lý để được hỗ trợ cập nhật.
                </p>
              )}
            </Card>
          </div>
        )
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Bảo mật tài khoản</CardTitle>
              <p className="text-xs text-slate-500 mt-1">
                Đổi mật khẩu định kỳ để bảo vệ tài khoản. Sau khi đổi mật khẩu, hệ thống sẽ thu hồi phiên cũ.
              </p>
            </div>
            {!isChangingPassword && (
              <Button
                variant="secondary"
                onClick={() => {
                  setIsChangingPassword(true);
                  setPasswordError('');
                }}
              >
                Đổi mật khẩu
              </Button>
            )}
          </div>
        </CardHeader>

        {isChangingPassword && (
          <form onSubmit={handleChangePassword} className="space-y-4 max-w-lg">
            {passwordError && (
              <AlertBanner
                type="error"
                message={passwordError}
                onClose={() => setPasswordError('')}
              />
            )}

            <div>
              <label htmlFor="res-current-pw" className="block text-sm font-semibold text-slate-700 mb-1">
                Mật khẩu hiện tại
              </label>
              <input
                id="res-current-pw"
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
              <label htmlFor="res-new-pw" className="block text-sm font-semibold text-slate-700 mb-1">
                Mật khẩu mới (6–100 ký tự, tối đa 72 byte UTF-8)
              </label>
              <input
                id="res-new-pw"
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
              <label htmlFor="res-confirm-pw" className="block text-sm font-semibold text-slate-700 mb-1">
                Nhập lại mật khẩu mới
              </label>
              <input
                id="res-confirm-pw"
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

            <div className="flex flex-wrap gap-3 pt-2">
              <Button type="submit" variant="primary" isLoading={passwordBusy}>
                Lưu mật khẩu mới
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={passwordBusy}
                onClick={() => {
                  setIsChangingPassword(false);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setPasswordError('');
                }}
              >
                Hủy
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
};

export default ResidentProfilePage;
