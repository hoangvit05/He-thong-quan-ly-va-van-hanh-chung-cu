import React, { useState } from 'react';
import { CreateTicketTab } from './tickets/CreateTicketTab';
import { TicketTimelineTab } from './tickets/TicketTimelineTab';
import { TicketRatingTab } from './tickets/TicketRatingTab';

type TicketTabKey = 'create' | 'timeline' | 'rating';

export const ResidentTicketsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TicketTabKey>('create');

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Hỗ trợ sửa chữa & sự cố</h1>
        <p className="text-sm text-slate-500 mt-1">
          Gửi yêu cầu báo hỏng, theo dõi tiến độ kỹ thuật viên và nghiệm thu đóng phiếu
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'create'}
          onClick={() => setActiveTab('create')}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition min-h-[44px] ${
            activeTab === 'create'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Báo sự cố mới
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'timeline'}
          onClick={() => setActiveTab('timeline')}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition min-h-[44px] ${
            activeTab === 'timeline'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Theo dõi tiến độ
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rating'}
          onClick={() => setActiveTab('rating')}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition min-h-[44px] ${
            activeTab === 'rating'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Nghiệm thu & đánh giá
        </button>
      </div>

      {activeTab === 'create' && (
        <CreateTicketTab onGoToTimeline={() => setActiveTab('timeline')} />
      )}
      {activeTab === 'timeline' && <TicketTimelineTab />}
      {activeTab === 'rating' && <TicketRatingTab />}
    </div>
  );
};

export default ResidentTicketsPage;
