import React, { useState } from 'react';
import { FeatureHeader } from '../../components/common';
import { CreateTicketTab } from './tickets/CreateTicketTab';
import { TicketTimelineTab } from './tickets/TicketTimelineTab';
import { TicketRatingTab } from './tickets/TicketRatingTab';

type TicketTabKey = 'create' | 'timeline' | 'rating';

export const ResidentTicketsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TicketTabKey>('create');

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <FeatureHeader
        accent="orange"
        eyebrow="Hỗ trợ kỹ thuật"
        icon="🔧"
        title="Hỗ trợ sửa chữa & sự cố"
        description="Gửi yêu cầu báo hỏng, theo dõi tiến độ kỹ thuật viên và nghiệm thu đóng phiếu"
      />

      <div className="flex flex-wrap gap-2.5 border-b border-slate-200 pb-3" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'create'}
          onClick={() => setActiveTab('create')}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition min-h-[44px] border ${
            activeTab === 'create'
              ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
              : 'bg-orange-50/60 text-orange-800 border-orange-200 hover:bg-orange-50'
          }`}
        >
          📝 Báo sự cố mới
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'timeline'}
          onClick={() => setActiveTab('timeline')}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition min-h-[44px] border ${
            activeTab === 'timeline'
              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
              : 'bg-blue-50/60 text-blue-800 border-blue-200 hover:bg-blue-50'
          }`}
        >
          ⏱️ Theo dõi tiến độ
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rating'}
          onClick={() => setActiveTab('rating')}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition min-h-[44px] border ${
            activeTab === 'rating'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
              : 'bg-emerald-50/60 text-emerald-800 border-emerald-200 hover:bg-emerald-50'
          }`}
        >
          ⭐ Nghiệm thu & đánh giá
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
