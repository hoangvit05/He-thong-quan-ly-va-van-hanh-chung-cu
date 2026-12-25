import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  formatRelativeTimeVi,
  getActivityTypeLabel,
} from '../utils/activityNotifications';
import { useActivityNotifications } from '../utils/useActivityNotifications';

export const NotificationsCenterPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSelectedId = searchParams.get('selected') || '';
  const markedUrlIdRef = useRef<string>('');

  const {
    items,
    unreadCount,
    loading,
    isUnread,
    markAsRead,
    markAllAsRead,
    refresh,
  } = useActivityNotifications(50);

  const [selectedId, setSelectedId] = useState<string>(urlSelectedId);

  // Đồng bộ lựa chọn khi URL ?selected=... thay đổi hoặc khi dữ liệu tải xong
  useEffect(() => {
    if (items.length === 0) return;

    if (urlSelectedId) {
      const matched = items.find((item) => item.id === urlSelectedId);
      if (matched) {
        setSelectedId(matched.id);
        if (markedUrlIdRef.current !== matched.id) {
          markedUrlIdRef.current = matched.id;
          markAsRead(matched.id);
        }
        return;
      }
    }

    setSelectedId((prev) => {
      if (prev && items.some((item) => item.id === prev)) {
        return prev;
      }
      return items[0].id;
    });
  }, [items, markAsRead, urlSelectedId]);

  const selectedItem = useMemo(() => {
    if (items.length === 0) return null;
    return items.find((item) => item.id === selectedId) ?? items[0];
  }, [items, selectedId]);

  const handleSelectItem = (itemId: string) => {
    setSelectedId(itemId);
    markedUrlIdRef.current = itemId;
    markAsRead(itemId);
    setSearchParams({ selected: itemId }, { replace: true });
  };

  const canNavigateTarget = Boolean(
    selectedItem?.targetPath && selectedItem.targetPath !== '/notifications'
  );

  return (
    <div className="space-y-4">
      {/* Tiêu đề trang */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Thông báo</h1>
          {unreadCount > 0 && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700">
              {unreadCount} chưa đọc
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllAsRead}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
            >
              <svg className="w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Đánh dấu tất cả đã đọc
            </button>
          )}
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
          >
            Làm mới
          </button>
        </div>
      </div>

      {/* Khung 2 cột kiểu Moodle Notifications */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-[320px_1fr] lg:grid-cols-[360px_1fr] min-h-[540px]">
        {/* Cột trái: Danh sách thông báo */}
        <aside
          aria-label="Danh sách thông báo"
          className="border-b md:border-b-0 md:border-r border-slate-200 max-h-[360px] md:max-h-[680px] overflow-y-auto divide-y divide-slate-200"
        >
          {loading && items.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">Đang tải thông báo...</div>
          ) : items.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">Chưa có thông báo nào.</div>
          ) : (
            items.map((item) => {
              const isSelected = selectedItem?.id === item.id;
              const unread = isUnread(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectItem(item.id)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`w-full text-left px-4 py-3.5 transition block ${
                    isSelected
                      ? 'bg-sky-600 text-white'
                      : unread
                      ? 'bg-sky-50/50 border-l-4 border-l-sky-500 text-slate-900 hover:bg-sky-50'
                      : 'bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`text-[13px] leading-snug line-clamp-2 ${
                      isSelected
                        ? 'font-semibold text-white'
                        : unread
                        ? 'font-bold text-slate-900'
                        : 'font-medium text-slate-800'
                    }`}
                  >
                    {item.title}
                  </div>
                  <div
                    className={`text-[11px] mt-1 font-medium ${
                      isSelected ? 'text-sky-100' : 'text-slate-500'
                    }`}
                  >
                    {formatRelativeTimeVi(item.createdAt)}
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Cột phải: Chi tiết thông báo */}
        <section aria-label="Chi tiết thông báo" className="flex flex-col min-w-0 bg-white">
          {!selectedItem ? (
            <div className="flex-1 flex items-center justify-center p-10 text-sm text-slate-500">
              {loading ? 'Đang tải nội dung thông báo...' : 'Chọn một thông báo ở danh sách bên trái để xem chi tiết.'}
            </div>
          ) : (
            <>
              {/* Khung tiêu đề bên phải + nút Đi tới */}
              <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-slate-900 leading-snug">
                    {selectedItem.title}
                  </h2>
                  <div className="mt-1 text-xs text-slate-500 font-medium">
                    {formatRelativeTimeVi(selectedItem.createdAt)}
                    {selectedItem.createdAt && (
                      <span> · {new Date(selectedItem.createdAt).toLocaleString('vi-VN')}</span>
                    )}
                  </div>
                </div>

                {canNavigateTarget && (
                  <button
                    type="button"
                    onClick={() => navigate(selectedItem.targetPath)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition"
                  >
                    <span>Đi tới</span>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                    </svg>
                  </button>
                )}
              </div>

              {/* Nội dung chi tiết thông báo */}
              <div className="p-6 flex-1 space-y-4 text-sm text-slate-700 leading-relaxed">
                <div>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                    {getActivityTypeLabel(selectedItem.type)}
                  </span>
                </div>

                {selectedItem.description && (
                  <p className="text-[15px] font-medium text-slate-800 whitespace-pre-wrap">
                    {selectedItem.description}
                  </p>
                )}

                {selectedItem.detail && selectedItem.detail.trim() !== selectedItem.description.trim() && (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 whitespace-pre-wrap">
                    {selectedItem.detail}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default NotificationsCenterPage;
