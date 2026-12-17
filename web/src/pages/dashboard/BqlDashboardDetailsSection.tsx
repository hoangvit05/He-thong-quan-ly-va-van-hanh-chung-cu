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
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm uppercase tracking-wider text-slate-500 font-bold">
            {isBql ? 'Thao tác nhanh cho Ban Quản Lý' : 'Lối tắt điều hướng theo vai trò'}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {isBql ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" size="md" onClick={() => onNavigate('/residents')}>
                🏢 Quản lý Căn hộ
              </Button>
              <Button variant="secondary" size="md" onClick={() => onNavigate('/residents')}>
                👤 Duyệt Cư dân mới
              </Button>
              <Button variant="secondary" size="md" onClick={() => onNavigate('/tickets/dispatch')}>
                🔧 Bảng điều phối sự cố
              </Button>
              <Button variant="secondary" size="md" onClick={() => onNavigate('/billing')}>
                💳 Lập hóa đơn & Biểu phí
              </Button>
              <Button variant="secondary" size="md" onClick={() => onNavigate('/announcements')}>
                📢 Phát thông báo tòa nhà
              </Button>
              <Button variant="secondary" size="md" onClick={() => onNavigate('/feedback')}>
                📬 Hòm thư góp ý ({stats.feedbackPending} chờ xử lý)
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600 m-0">
                Tài khoản Quản trị viên (ADMIN) có thể xem tổng quan số liệu tại đây và thao tác quản trị nhân sự tại phân hệ Tài khoản.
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
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle>Sự cố cần gán Thợ gấp</CardTitle>
              <p className="text-xs text-slate-500">Các phiếu báo hỏng mới gửi đang ở trạng thái PENDING</p>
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
                          Căn {t.room?.roomNumber || 'Khu chung'}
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

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle>Ý kiến cư dân chờ phản hồi</CardTitle>
              <p className="text-xs text-slate-500">Các góp ý, phản ánh chưa được BQL đánh dấu giải quyết</p>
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
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle>Thông báo tòa nhà gần đây</CardTitle>
            <p className="text-xs text-slate-500">Các thông báo mới phát hành tới cư dân</p>
          </div>
          {isBql && (
            <Button variant="outline" size="sm" onClick={() => onNavigate('/announcements')}>
              Tạo thông báo mới
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {recentNotices.length === 0 ? (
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
