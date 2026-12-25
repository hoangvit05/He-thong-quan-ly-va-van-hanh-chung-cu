import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  formatRelativeTimeVi,
  getActivitySeeAllPath,
} from '../../utils/activityNotifications';
import { useActivityNotifications } from '../../utils/useActivityNotifications';

export const NotificationBell: React.FC = () => {
  const navigate = useNavigate();
  const { activeRole, activeUser } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setIsOpen(false);
  }, [activeRole, activeUser?.id]);

  const {
    items,
    unreadCount,
    loading,
    isUnread,
    markAsRead,
    markAllAsRead,
    refresh,
  } = useActivityNotifications();

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        void refresh();
      }
      return next;
    });
  };

  const handleOpenItem = (itemId: string) => {
    markAsRead(itemId);
    setIsOpen(false);
    navigate(`/notifications?selected=${encodeURIComponent(itemId)}`);
  };

  const handleSeeAll = () => {
    setIsOpen(false);
    navigate(getActivitySeeAllPath(activeRole));
  };

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={handleToggle}
        title="Thông báo"
        aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo'}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={`relative inline-flex items-center justify-center w-10 h-10 rounded-lg border transition ${
          isOpen
            ? 'bg-slate-100 text-slate-900 border-slate-300'
            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <svg
          className="w-5 h-5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <span
            data-testid="notification-bell-badge"
            className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm border-2 border-white leading-none"
          >
            {badgeText}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="region"
          aria-label="Danh sách thông báo mới"
          className="absolute right-0 mt-2 w-[340px] sm:w-[390px] max-w-[calc(100vw-1.5rem)] bg-white rounded-xl border border-slate-200 shadow-2xl z-50 overflow-hidden"
        >
          {/* Header popup */}
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">Thông báo</span>
              {unreadCount > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                  {unreadCount} mới
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={markAllAsRead}
                title="Đánh dấu tất cả đã đọc"
                aria-label="Đánh dấu tất cả đã đọc"
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 flex items-center justify-center transition"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Đóng"
                aria-label="Đóng thông báo"
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center transition"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Danh sách thông báo cuộn dọc */}
          <div className="max-h-[400px] overflow-y-auto divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">Đang tải thông báo...</div>
            ) : items.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">Chưa có thông báo mới nào.</div>
            ) : (
              items.map((item) => {
                const unread = isUnread(item);
                return (
                  <div
                    key={item.id}
                    onClick={() => handleOpenItem(item.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenItem(item.id);
                      }
                    }}
                    className={`px-4 py-3 cursor-pointer transition hover:bg-slate-50 ${
                      unread ? 'bg-sky-50/55 border-l-4 border-l-sky-500' : 'bg-white'
                    }`}
                  >
                    <div
                      className={`text-[13px] leading-snug ${
                        unread ? 'font-bold text-slate-900' : 'font-medium text-slate-700'
                      }`}
                    >
                      {item.title}
                    </div>
                    {item.description && (
                      <div className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                        {item.description}
                      </div>
                    )}
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400 font-medium">
                        {formatRelativeTimeVi(item.createdAt)}
                      </span>
                      <span className="font-semibold text-sky-600 hover:text-sky-800 hover:underline">
                        Xem chi tiết
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Xem tất cả */}
          <div className="border-t border-slate-200 bg-slate-50/70">
            <button
              type="button"
              onClick={handleSeeAll}
              className="w-full py-2.5 text-xs font-bold text-sky-700 hover:bg-sky-50 transition"
            >
              Xem tất cả
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
