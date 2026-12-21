import React from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  LoadingSpinner,
} from '../../components/common';
import { formatTicketCategoryLabel } from '../../constants/ticketCategories';
import {
  DashboardStats,
  RecentAnnouncement,
  RecentFeedback,
  RecentTicket,
} from './types';

interface BqlDashboardDetailsSectionProps {
  isBql: boolean;
  loading: boolean;
  stats: DashboardStats;
  urgentTickets: RecentTicket[];
  urgentFeedback: RecentFeedback[];
  recentNotices: RecentAnnouncement[];
  onNavigate: (path: string) => void;
}

export const BqlDashboardDetailsSection: React.FC<BqlDashboardDetailsSectionProps> = ({
  isBql,
  loading,
  stats,
  urgentTickets,
  urgentFeedback,
  recentNotices,
  onNavigate,
}) => {
  return (
    <>
      {/* 3. Lối Tắt Thao Tác Nhanh (Quick Actions Bar) */}
      <Card className="border-t-4 border-t-indigo-500">
        <CardHeader className="pb-3 bg-indigo-50/40">
          <CardTitle className="text-sm uppercase tracking-wider text-indigo-900 font-bold">
            {isBql ? 'Thao tác nhanh cho Ban Quản Lý (Phân màu theo phân hệ)' : 'Lối tắt điều hướng theo vai trò'}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {isBql ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('/residents')}
                className="min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border border-blue-200 border-l-4 border-l-blue-600 bg-blue-50/60 hover:bg-blue-50 text-blue-950 font-semibold text-sm transition flex items-center justify-between gap-2"
              >
                <span>🏢 Quản lý Căn hộ</span>
                <span className="text-xs font-bold text-blue-700">Mở →</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/residents')}
                className="min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border border-sky-200 border-l-4 border-l-sky-600 bg-sky-50/60 hover:bg-sky-50 text-sky-950 font-semibold text-sm transition flex items-center justify-between gap-2"
              >
                <span>👤 Duyệt Cư dân mới</span>
                <span className="text-xs font-bold text-sky-700">Mở →</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/tickets/dispatch')}
                className="min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border border-orange-200 border-l-4 border-l-orange-600 bg-orange-50/60 hover:bg-orange-50 text-orange-950 font-semibold text-sm transition flex items-center justify-between gap-2"
              >
                <span>🔧 Bảng điều phối sự cố</span>
                <span className="text-xs font-bold text-orange-700">Mở →</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/billing')}
                className="min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border border-emerald-200 border-l-4 border-l-emerald-600 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-950 font-semibold text-sm transition flex items-center justify-between gap-2"
              >
                <span>💳 Lập hóa đơn & Biểu phí</span>
                <span className="text-xs font-bold text-emerald-700">Mở →</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/announcements')}
                className="min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border border-cyan-200 border-l-4 border-l-cyan-600 bg-cyan-50/60 hover:bg-cyan-50 text-cyan-950 font-semibold text-sm transition flex items-center justify-between gap-2"
              >
                <span>📢 Phát thông báo tòa nhà</span>
                <span className="text-xs font-bold text-cyan-700">Mở →</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/feedback')}
                className="min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border border-violet-200 border-l-4 border-l-violet-600 bg-violet-50/60 hover:bg-violet-50 text-violet-950 font-semibold text-sm transition flex items-center justify-between gap-2"
              >
                <span>📬 Hòm thư góp ý ({stats.feedbackPending} chờ xử lý)</span>
                <span className="text-xs font-bold text-violet-700">Mở →</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600 m-0">
                Tài khoản Quản trị viên có thể xem tổng quan số liệu tại đây và thao tác quản trị nhân sự tại phân hệ Tài khoản.
              </p>
              <Button variant="primary" size="md" onClick={() => onNavigate('/admin/accounts')}>
                👤 Quản lý tài khoản nhân sự
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Nhiệm Vụ Cần Xử Lý Ngay (Split Grid 2 Cột) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-t-4 border-t-orange-500">
          <CardHeader className="flex flex-row items-center justify-between pb-3 bg-orange-50/45">
            <div>
              <CardTitle className="text-orange-950">Sự cố cần gán Thợ gấp</CardTitle>
              <p className="text-xs text-slate-600">Các phiếu báo hỏng mới gửi đang chờ tiếp nhận</p>
            </div>
            {isBql && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigate('/tickets/dispatch')}
                className="shrink-0"
              >
                Xem tất cả
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <LoadingSpinner text="Đang nạp sự cố..." />
            ) : urgentTickets.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm font-medium">
                ✨ Không có sự cố nào đang chờ gán thợ.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {urgentTickets.map((t) => (
                  <div key={t.id} className="p-4 hover:bg-slate-50 transition flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="danger" dot>
                          {t.room?.roomNumber ? `Căn ${t.room.roomNumber}` : 'Khu vực chung'}
                        </Badge>
                        <span className="text-xs font-bold text-slate-700 uppercase">
                          {formatTicketCategoryLabel(t.category)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800 line-clamp-1">{t.description}</p>
                      <span className="text-[11px] text-slate-400">
                        Gửi lúc: {new Date(t.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    {isBql && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => onNavigate('/tickets/dispatch')}
                        className="shrink-0"
                      >
                        Gán việc
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-t-4 border-t-violet-500">
          <CardHeader className="flex flex-row items-center justify-between pb-3 bg-violet-50/45">
            <div>
              <CardTitle className="text-violet-950">Ý kiến cư dân chờ phản hồi</CardTitle>
              <p className="text-xs text-slate-600">Các góp ý, phản ánh chưa được BQL đánh dấu giải quyết</p>
            </div>
            {isBql && (
              <Button variant="outline" size="sm" onClick={() => onNavigate('/feedback')} className="shrink-0">
                Xem hòm thư
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <LoadingSpinner text="Đang nạp góp ý..." />
            ) : urgentFeedback.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm font-medium">
                ✨ Đã phản hồi và giải quyết hết ý kiến cư dân.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {urgentFeedback.map((f) => (
                  <div key={f.id} className="p-4 hover:bg-slate-50 transition flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="warning">
                          {f.room?.roomNumber ? `Căn ${f.room.roomNumber}` : 'Chung tòa nhà'}
                        </Badge>
                        <span className="text-xs text-slate-500 font-medium">
                          {f.resident?.fullName || 'Cư dân'}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 line-clamp-1">{f.title}</h4>
                      <p className="text-xs text-slate-600 line-clamp-1">{f.content}</p>
                    </div>
                    {isBql && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onNavigate('/feedback')}
                        className="shrink-0"
                      >
                        Trả lời
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 5. Bảng Tin Tòa Nhà Mới Phát Hành */}
      <Card className="border-t-4 border-t-cyan-500">
        <CardHeader className="flex flex-row items-center justify-between pb-3 bg-cyan-50/45">
          <div>
            <CardTitle className="text-cyan-950">Thông báo tòa nhà gần đây</CardTitle>
            <p className="text-xs text-slate-600">Các thông báo mới phát hành tới cư dân</p>
          </div>
          {isBql && (
            <Button variant="outline" size="sm" onClick={() => onNavigate('/announcements')}>
              Tạo thông báo mới
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 flex justify-center">
              <LoadingSpinner size="sm" text="Đang tải thông báo..." />
            </div>
          ) : recentNotices.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-sm font-medium">
              Chưa có thông báo nào được phát hành.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentNotices.map((n) => (
                <div key={n.id} className="p-4 hover:bg-slate-50 transition flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={n.targetRoom ? 'info' : 'primary'}>
                        {n.targetRoom ? `Gửi riêng căn ${n.targetRoom}` : 'Toàn tòa nhà'}
                      </Badge>
                      <span className="text-xs text-slate-400">
                        {new Date(n.createdAt).toLocaleDateString('vi-VN')}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900">{n.title}</h4>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{n.content}</p>
                  </div>
                  {isBql && (
                    <Button variant="ghost" size="sm" onClick={() => onNavigate('/announcements')}>
                      Chi tiết
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
};
