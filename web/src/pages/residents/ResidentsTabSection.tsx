import React from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  Pagination,
} from '../../components/common';
import { PaginationMeta, ResidentItem } from './types';

interface ResidentsTabSectionProps {
  residents: ResidentItem[];
  residentsLoading: boolean;
  residentsError: string;
  residentsPagination: PaginationMeta;
  residentSearchInput: string;
  setResidentSearchInput: (v: string) => void;
  residentApprovalFilter: string;
  setResidentApprovalFilter: (v: string) => void;
  residentRoomFilter: string;
  onResetFilters: () => void;
  onOpenApproveConfirm: (resident: ResidentItem) => void;
  onOpenAssignModal: (resident: ResidentItem) => void;
  onRequestRevoke: (resident: ResidentItem) => void;
  onRequestMoveOut: (resident: ResidentItem) => void;
  onPageChange: (page: number) => void;
}

export const ResidentsTabSection: React.FC<ResidentsTabSectionProps> = ({
  residents,
  residentsLoading,
  residentsError,
  residentsPagination,
  residentSearchInput,
  setResidentSearchInput,
  residentApprovalFilter,
  setResidentApprovalFilter,
  residentRoomFilter,
  onResetFilters,
  onOpenApproveConfirm,
  onOpenAssignModal,
  onRequestRevoke,
  onRequestMoveOut,
  onPageChange,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <input
            type="text"
            value={residentSearchInput}
            onChange={(e) => setResidentSearchInput(e.target.value)}
            placeholder="Tìm theo họ tên, tên đăng nhập, số điện thoại..."
            className="w-full pl-10 pr-4 py-2.5 h-11 text-sm bg-slate-50 border border-slate-300 rounded-lg outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500 transition"
          />
          <svg className="w-5 h-5 absolute left-3 top-3 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>

        <select
          value={residentApprovalFilter}
          onChange={(e) => setResidentApprovalFilter(e.target.value)}
          className="px-3 py-2 h-11 text-sm font-medium bg-slate-50 border border-slate-300 rounded-lg outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500 text-slate-700"
        >
          <option value="ALL">-- Tất cả duyệt --</option>
          <option value="PENDING">Chờ phê duyệt</option>
          <option value="APPROVED">Đã phê duyệt</option>
        </select>

        {(residentSearchInput || residentApprovalFilter !== 'ALL' || residentRoomFilter) && (
          <Button variant="ghost" size="md" onClick={onResetFilters}>
            Đặt lại
          </Button>
        )}
      </div>

      {residentsError && <AlertBanner type="error" message={residentsError} />}

      {residentsLoading ? (
        <LoadingSpinner text="Đang nạp danh sách cư dân..." />
      ) : residents.length === 0 ? (
        <EmptyState
          title="Không có cư dân nào"
          description="Không tìm thấy bản ghi cư dân nào thỏa mãn bộ lọc hiện tại."
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold uppercase text-slate-600">
                  <th className="px-5 py-4">Họ và Tên</th>
                  <th className="px-5 py-4">Tên Đăng Nhập</th>
                  <th className="px-5 py-4">Căn Hộ</th>
                  <th className="px-5 py-4">Số Điện Thoại</th>
                  <th className="px-5 py-4">Trạng Thái</th>
                  <th className="px-5 py-4">Ngày Đăng Ký</th>
                  <th className="px-5 py-4 text-right">Hành Động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {residents.map((resident) => {
                  const roomLabel = resident.room
                    ? `Căn ${resident.room.roomNumber}`
                    : resident.roomId
                    ? `Phòng #${resident.roomId}`
                    : 'Chưa gán phòng';

                  return (
                    <tr key={resident.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-4 font-bold text-slate-900">{resident.fullName}</td>
                      <td className="px-5 py-4 font-mono text-xs text-slate-500">{resident.username}</td>
                      <td className="px-5 py-4">
                        <Badge variant={resident.room ? 'primary' : 'warning'}>
                          {roomLabel}
                        </Badge>
                      </td>
                      <td className="px-5 py-4">{resident.phone || '-'}</td>
                      <td className="px-5 py-4">
                        {resident.isApproved ? (
                          <Badge variant="success" dot>Đã duyệt</Badge>
                        ) : (
                          <Badge variant="danger" dot>Chờ duyệt</Badge>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-500">
                        {resident.createdAt ? new Date(resident.createdAt).toLocaleDateString('vi-VN') : '-'}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {!resident.isApproved && (
                            <Button
                              variant="success"
                              size="sm"
                              onClick={() => onOpenApproveConfirm(resident)}
                            >
                              Phê duyệt
                            </Button>
                          )}
                          {resident.isApproved && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => onRequestRevoke(resident)}
                            >
                              Thu hồi duyệt
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onOpenAssignModal(resident)}
                          >
                            {resident.roomId ? 'Đổi phòng' : 'Gán phòng'}
                          </Button>
                          {resident.roomId && (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => onRequestMoveOut(resident)}
                            >
                              Gỡ phòng
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="p-4 border-t border-slate-100">
            <Pagination
              currentPage={residentsPagination.page}
              totalPages={residentsPagination.totalPages}
              totalRecords={residentsPagination.total}
              onPageChange={onPageChange}
              isLoading={residentsLoading}
            />
          </div>
        </Card>
      )}
    </div>
  );
};
