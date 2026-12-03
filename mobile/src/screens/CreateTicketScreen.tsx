import { ScreenScroll } from '../components/ScreenScroll';
// Phụ trách: Thuần — báo hỏng và tệp đính kèm đã xác nhận.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { API_ENDPOINTS } from '../api/endpoints';
import { tokenStore } from '../api/apiClient';
import {
  Attachment, clearPendingMedia, ConfirmedMedia, confirmUploadedMedia, loadPendingMedia,
  MediaTransferError, MediaTransferStage, PendingMediaConfirm, pickAttachment, uploadAttachment,
} from '../api/media';
import { Ticket, validateTicket } from '../api/maintenance';
import { errorMessage } from '../api/resident';
import { useSubmit } from '../api/useSubmit';
import { Action, ErrorBox, Field, s } from '../components/ResidentUI';

const stageLabels: Record<MediaTransferStage, string> = {
  signature: 'Đang xin quyền tải tệp...',
  upload: 'Đang tải tệp...',
  confirm: 'Đang xác nhận tệp...',
};

export function CreateTicketScreen() {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [common, setCommon] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Ticket | null>(null);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [working, setWorking] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [hasPendingConfirm, setHasPendingConfirm] = useState(false);
  const [recoveredNotice, setRecoveredNotice] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const [phase, setPhase] = useState('');
  const locked = useRef(false);
  const mounted = useRef(true);
  const touchedAttachment = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const confirmed = useRef<{ uri: string; version: number; media: ConfirmedMedia } | null>(null);
  const pendingConfirm = useRef<PendingMediaConfirm | null>(null);
  const request = useSubmit<Ticket>();
  useEffect(() => {
    mounted.current = true;
    void (async () => {
      try {
        const recovered = await loadPendingMedia();
        if (!mounted.current || !recovered || touchedAttachment.current) return;
        setAttachment(recovered.attachment);
        if (recovered.stage === 'confirmed_waiting_ticket') {
          confirmed.current = {
            uri: recovered.attachment.uri,
            version: recovered.sessionVersion,
            media: recovered.confirmed,
          };
          pendingConfirm.current = null;
          setHasPendingConfirm(false);
          setRecoveredNotice(false);
          setMediaNotice('Đã khôi phục tệp đính kèm đã xác nhận từ phiên trước. Bấm Gửi báo hỏng để hoàn tất phiếu mà không tải lại.');
        } else {
          confirmed.current = null;
          pendingConfirm.current = recovered.pending;
          setHasPendingConfirm(true);
          setRecoveredNotice(true);
        }
      } catch {
        // Ignore recovery errors so ticket form remains usable.
      }
    })();
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);
  async function choose(camera: boolean) {
    if (locked.current) return;
    locked.current = true; setWorking(true); setError(''); setMediaNotice('');
    try {
      const selected = await pickAttachment(camera);
      if (selected && mounted.current) {
        touchedAttachment.current = true;
        setAttachment(selected);
        confirmed.current = null;
        pendingConfirm.current = null;
        setHasPendingConfirm(false);
        setRecoveredNotice(false);
        await clearPendingMedia();
      }
    } catch (cause) { if (mounted.current) setError(errorMessage(cause)); }
    finally { locked.current = false; if (mounted.current) setWorking(false); }
  }
  async function confirmRecoveredAttachment() {
    if (locked.current || !attachment || !pendingConfirm.current) return;
    locked.current = true; setWorking(true); setTransferring(true);
    setError(''); setMediaNotice(''); setPhase(stageLabels.confirm);
    const abort = new AbortController(); controller.current = abort;
    try {
      const session = await tokenStore.snapshot();
      if (!session.token || pendingConfirm.current.sessionVersion !== session.version) {
        await clearPendingMedia();
        pendingConfirm.current = null;
        if (mounted.current) {
          setHasPendingConfirm(false);
          setRecoveredNotice(false);
          setError('Phiên đăng nhập đã thay đổi. Vui lòng chọn lại tệp.');
        }
        return;
      }
      const media = await confirmUploadedMedia(pendingConfirm.current, attachment, abort.signal);
      confirmed.current = { uri: attachment.uri, version: session.version, media };
      pendingConfirm.current = null;
      if (mounted.current) {
        setHasPendingConfirm(false);
        setRecoveredNotice(false);
        setMediaNotice('Đã xác nhận tệp đính kèm. Bạn có thể bấm Gửi báo hỏng để tạo phiếu.');
      }
    } catch (cause) {
      if (cause instanceof MediaTransferError) {
        pendingConfirm.current = cause.retryableConfirm && cause.pendingConfirm ? cause.pendingConfirm : null;
        if (mounted.current) {
          setHasPendingConfirm(Boolean(pendingConfirm.current));
          if (!cause.retryableConfirm) setRecoveredNotice(false);
        }
      }
      if (mounted.current) setError(errorMessage(cause));
    } finally {
      if (controller.current === abort) controller.current = null;
      locked.current = false;
      if (mounted.current) { setWorking(false); setTransferring(false); setPhase(''); }
    }
  }
  function cancelTransfer() {
    controller.current?.abort();
  }
  async function send() {
    if (locked.current) return;
    const invalid = validateTicket(title, category, description);
    setError(invalid); if (invalid) return;
    locked.current = true; setWorking(true); setPhase('Đang gửi...');
    const abort = new AbortController(); controller.current = abort;
    try {
      let mediaUrl: string | undefined;
      if (attachment) {
        const session = await tokenStore.snapshot();
        if (confirmed.current?.uri === attachment.uri && confirmed.current.version === session.version) {
          mediaUrl = confirmed.current.media.secureUrl;
        } else {
          confirmed.current = null;
          setTransferring(true);
          const resumePending =
            pendingConfirm.current?.uri === attachment.uri &&
            pendingConfirm.current.sessionVersion === session.version &&
            pendingConfirm.current.resourceType === attachment.kind
              ? pendingConfirm.current
              : null;
          setPhase(resumePending ? stageLabels.confirm : stageLabels.signature);
          const media = await uploadAttachment(attachment, abort.signal, {
            pendingConfirm: resumePending,
            onStage: stage => { if (mounted.current && !abort.signal.aborted) setPhase(stageLabels[stage]); },
            onPendingConfirm: pending => {
              pendingConfirm.current = pending;
              if (mounted.current) setHasPendingConfirm(Boolean(pending));
            },
          });
          confirmed.current = { uri: attachment.uri, version: session.version, media };
          pendingConfirm.current = null;
          if (mounted.current) { setHasPendingConfirm(false); setRecoveredNotice(false); }
          mediaUrl = media.secureUrl;
        }
        if ((await tokenStore.snapshot()).version !== session.version) throw new Error('Phiên đăng nhập đã thay đổi.');
      }
      if (mounted.current) setTransferring(false);
      if (!mounted.current || abort.signal.aborted) return;
      setPhase('Đang gửi...');
      const ticket = await request.submit(API_ENDPOINTS.TICKETS.CREATE, {
        ...(title.trim() ? { title: title.trim() } : {}), category: category.trim(), description: description.trim(),
        ...(common ? { roomId: null } : {}), ...(mediaUrl ? { mediaUrl } : {}),
      });
      if (ticket) {
        await clearPendingMedia();
        if (mounted.current) {
          setReceipt(ticket);
          confirmed.current = null;
          pendingConfirm.current = null;
          setHasPendingConfirm(false);
          setRecoveredNotice(false);
          setMediaNotice('');
        }
      }
    } catch (cause) {
      if (cause instanceof MediaTransferError) {
        pendingConfirm.current = cause.retryableConfirm && cause.pendingConfirm ? cause.pendingConfirm : null;
        if (mounted.current) {
          setHasPendingConfirm(Boolean(pendingConfirm.current));
          if (!cause.retryableConfirm) setRecoveredNotice(false);
        }
      }
      if (mounted.current) setError(errorMessage(cause));
    } finally {
      if (controller.current === abort) controller.current = null;
      locked.current = false;
      if (mounted.current) { setWorking(false); setTransferring(false); setPhase(''); }
    }
  }
  const busy = working || request.pending;
  return <ScreenScroll keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
    <Text style={s.title}>Báo hỏng / Sự cố</Text>
    {receipt ? <View style={s.card}>
      <Text accessibilityLiveRegion="polite" style={s.subtitle}>Đã tiếp nhận phiếu #{receipt.id}</Text>
      <Text style={s.muted}>{receipt.isDuplicate
        ? 'Có sự cố tương tự trong 24 giờ. Phiếu vẫn được tiếp nhận và đã được đánh dấu để Ban quản lý kiểm tra.'
        : 'Bạn có thể theo dõi xử lý tại mục Theo dõi tiến độ.'}</Text>
      <Action title="Tạo phiếu khác" onPress={() => {
        touchedAttachment.current = true;
        setReceipt(null); setTitle(''); setCategory(''); setDescription(''); setCommon(false); setError(''); setMediaNotice('');
        setAttachment(null); confirmed.current = null; pendingConfirm.current = null; setHasPendingConfirm(false); setRecoveredNotice(false);
        void clearPendingMedia();
      }} />
    </View> : <>
      <Field label="Tiêu đề (không bắt buộc)" value={title} onChangeText={setTitle} maxLength={100} editable={!busy} />
      <Field label="Danh mục sự cố" value={category} onChangeText={setCategory} maxLength={50} editable={!busy} placeholder="Điện, Nước, Internet..." />
      <Field label="Mô tả sự cố" value={description} onChangeText={setDescription} maxLength={2000} multiline editable={!busy} />
      <Text style={s.muted}>Vị trí: {common ? 'Khu vực chung' : 'Căn hộ của bạn; nếu chưa gắn căn hộ, gửi cho khu vực chung'}.</Text>
      <Action secondary title={common ? 'Chuyển sang căn hộ của tôi' : 'Chuyển sang khu vực chung'}
        disabled={busy} onPress={() => setCommon(value => !value)} />
      <View style={s.card}>
        <Text style={s.subtitle}>Ảnh/video đính kèm (không bắt buộc)</Text>
        <Text style={s.muted}>Ảnh JPG/PNG/WebP tối đa 5 MB; video MP4/MOV tối đa 20 MB. Tệp được tải lên khi gửi phiếu.</Text>
        <Action secondary title="Chọn ảnh hoặc video" disabled={busy} onPress={() => { void choose(false); }} />
        <Action secondary title="Chụp ảnh" disabled={busy} onPress={() => { void choose(true); }} />
        {attachment && <>
          <Text style={s.muted}>{attachment.name} · {(attachment.bytes / 1024 / 1024).toFixed(2)} MB</Text>
          {attachment.kind === 'image' && <Image accessibilityLabel="Ảnh sự cố đã chọn" source={{ uri: attachment.uri }}
            style={{ width: '100%', height: 180 }} resizeMode="contain" />}
          {!!mediaNotice && <Text accessibilityLiveRegion="polite" style={s.muted}>{mediaNotice}</Text>}
          {hasPendingConfirm && !transferring && <>
            <Text style={s.muted}>{recoveredNotice
              ? 'Đã khôi phục tệp đính kèm chưa xác nhận từ phiên trước. Bấm Xác nhận tệp đã tải hoặc gửi phiếu để hoàn tất mà không tải lại.'
              : 'Tệp đã lên lưu trữ; lần gửi lại tiếp theo sẽ chỉ xác nhận với máy chủ mà không tải lại tệp.'}</Text>
            <Action secondary title="Xác nhận tệp đã tải" disabled={busy} onPress={() => { void confirmRecoveredAttachment(); }} />
          </>}
          {transferring && <Action secondary title="Hủy tải tệp" onPress={cancelTransfer} />}
          <Action secondary title="Bỏ tệp đính kèm" disabled={busy} onPress={() => {
            touchedAttachment.current = true;
            setAttachment(null); confirmed.current = null; pendingConfirm.current = null;
            setHasPendingConfirm(false); setRecoveredNotice(false); setMediaNotice(''); setError('');
            void clearPendingMedia();
          }} />
        </>}
      </View>
      <ErrorBox message={error || request.error} />
      {!!request.error && <Text style={s.muted}>Nếu mất kết nối khi gửi, kiểm tra danh sách phiếu trước khi gửi lại.</Text>}
      <Action title={busy ? phase || 'Đang chọn tệp...' : 'Gửi báo hỏng'} disabled={busy} onPress={() => { void send(); }} />
    </>}
  </ScreenScroll>;
}
