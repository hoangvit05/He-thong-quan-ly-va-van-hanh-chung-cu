export interface DashboardStats {
  roomsTotal: number;
  roomsOccupied: number;
  roomsVacant: number;
  roomsMaintenance: number;
  residentsApproved: number;
  residentsPending: number;
  ticketsTotal: number;
  ticketsPending: number;
  ticketsInProgress: number;
  invoicesTotal: number;
  invoicesUnpaid: number;
  feedbackPending: number;
}

export interface RecentTicket {
  id: number;
  category: string;
  description: string;
  status: string;
  createdAt: string;
  room?: { roomNumber: string } | null;
}

export interface RecentFeedback {
  id: number;
  title: string;
  content: string;
  isResolved: boolean;
  createdAt: string;
  resident?: { fullName: string } | null;
  room?: { roomNumber: string } | null;
}

export interface RecentAnnouncement {
  id: number;
  title: string;
  content: string;
  targetRoom?: string | null;
  createdAt: string;
}

export interface AdminSystemSummary {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  byRole: {
    ADMIN: number;
    BQL: number;
    TECHNICIAN: number;
    RESIDENT: number;
  };
  pendingResidents: number;
  recentUsers: Array<{
    id: number;
    username: string;
    fullName: string;
    role: string;
    isActive: boolean;
    isApproved: boolean;
    createdAt: string;
  }>;
}
