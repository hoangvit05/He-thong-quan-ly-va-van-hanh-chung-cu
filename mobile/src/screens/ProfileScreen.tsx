import { ScreenScroll } from '../components/ScreenScroll';
import React, { useEffect, useRef, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { apiClient } from '../api/apiClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { Envelope, errorMessage, Resident, unwrap, validatePassword } from '../api/resident';
import { useResource } from '../api/useResource';
import { Action, ErrorBox, PasswordField, Loading, Row, s } from '../components/ResidentUI';

export function ProfileScreen() {
  const auth = useAuth();
  const profile = useResource<Resident>(API_ENDPOINTS.AUTH.ME);
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);
  async function changePassword() {
    if (pending.current) return;
    const invalid = validatePassword(current, next, confirm);
    if (invalid) { setError(invalid); return; }
    pending.current = true; setBusy(true); setError(''); setMessage('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const response = await apiClient.post<Envelope<null>>(
        API_ENDPOINTS.AUTH.CHANGE_PASSWORD,
        { currentPassword: current, newPassword: next, confirmPassword: confirm },
        { signal: abort.signal }
      );
      unwrap(response.data);
      if (mounted.current && !abort.signal.aborted) {
        setCurrent(''); setNext(''); setConfirm(''); setChanging(false);
        setMessage('Đã đổi mật khẩu thành công. Phiên cũ đã được thu hồi, vui lòng đăng nhập lại.');
        await auth.signOut({
          skipServerLogout: true,
          notice: 'Đã đổi mật khẩu thành công. Phiên cũ đã được thu hồi, vui lòng đăng nhập lại với mật khẩu mới.',
        });
      }
    } catch (cause) {
      if (mounted.current && !abort.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (controller.current === abort) controller.current = null;
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const user = profile.data;
  return <ScreenScroll keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={profile.loading} onRefresh={() => { void profile.reload(); }} />}>
      <Text style={s.title}>Căn hộ của tôi</Text>
      <Text style={s.muted}>Thông tin cư dân và quản lý tài khoản</Text>
      {profile.loading && <Loading />}
      <ErrorBox message={profile.error} retry={() => { void profile.reload(); }} />
      {user && <>
        <View style={s.card}><Text style={s.subtitle}>{user.fullName}</Text>
          <Row label="Tài khoản" value={user.username} /><Row label="Email" value={user.email || 'Chưa cập nhật'} />
          <Row label="Điện thoại" value={user.phone || 'Chưa cập nhật'} />
        </View>
        <View style={s.card}><Text style={s.subtitle}>Thông tin căn hộ</Text>
          {user.room ? <><Row label="Số phòng" value={user.room.roomNumber} />
            <Row label="Tầng" value={String(user.room.floor)} /><Row label="Diện tích" value={String(user.room.area) + ' m²'} /></>
            : <Text style={s.muted}>Tài khoản chưa được gắn căn hộ. Vui lòng liên hệ Ban quản lý.</Text>}
        </View>
      </>}
      {!!message && <Text accessibilityLiveRegion="polite" style={s.muted}>{message}</Text>}
      <View style={s.card}><Text style={s.subtitle}>Bảo mật tài khoản</Text>
        {changing ? <>
          <PasswordField label="Mật khẩu hiện tại" value={current} onChangeText={setCurrent} maxLength={100} editable={!busy} />
          <PasswordField label="Mật khẩu mới (6–100 ký tự)" value={next} onChangeText={setNext} maxLength={100} editable={!busy} />
          <PasswordField label="Nhập lại mật khẩu mới" value={confirm} onChangeText={setConfirm} maxLength={100} editable={!busy} />
          <ErrorBox message={error} />
          <Action title={busy ? 'Đang lưu…' : 'Lưu mật khẩu mới'} disabled={busy} onPress={() => { void changePassword(); }} />
          <Action secondary title="Hủy" disabled={busy} onPress={() => {
            setChanging(false); setCurrent(''); setNext(''); setConfirm(''); setError('');
          }} />
        </> : <Action secondary title="Đổi mật khẩu" onPress={() => { setChanging(true); setMessage(''); }} />}
        <Action title="Đăng xuất" disabled={busy} onPress={() => { void auth.signOut(); }} />
      </View>
    </ScreenScroll>
  ;
}
