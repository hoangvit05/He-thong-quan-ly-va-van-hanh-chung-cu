// =========================================================================
// TRANG QUẢN LÝ CĂN HỘ VÀ PHÊ DUYỆT CƯ DÂN (RESIDENTS & ROOMS MANAGEMENT)
// Phụ trách: Thành viên Đức (Senior React + TypeScript Frontend Developer)
// Phạm vi: web/src/pages/ResidentsPage.tsx
// Chuẩn hóa: Civic Clarity + Warm Modern Design System (WCAG 2.2 AA)
// =========================================================================

import React, { useState, useEffect, useCallback, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { ApiEnvelope, getStoredUser, validateWebPassword } from '../utils/auth';
import { fetchAllPaginatedItems, formatPaginationWarning } from '../utils/apiPagination';
import { validateRoomForAssignment } from '../utils/roomValidation';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  StatCard,
  Badge,
  ConfirmDialog,
  Pagination,
  LoadingSpinner,
  EmptyState,
  AlertBanner,
  FeatureHeader,
} from '../components/common';
import {
  ApiErrorShape,
  PaginationMeta,
  ResidentItem,
  RoomFormData,
  RoomItem,
  RoomStatusType,
} from './residents/types';
import { RoomFormModal } from './residents/RoomFormModal';
import { AssignRoomModal } from './residents/AssignRoomModal';
import { CreateResidentModal, CreateResidentFormData } from './residents/CreateResidentModal';
import { ResidentsOverviewStats } from './residents/ResidentsOverviewStats';
import { RoomsTabSection } from './residents/RoomsTabSection';
import { ResidentsTabSection } from './residents/ResidentsTabSection';

export * from './residents/types';

// -------------------------------------------------------------------------
// COMPONENT CHÍNH: ResidentsPage
// -------------------------------------------------------------------------

export const ResidentsPage: React.FC = () => {
  // Tab điều hướng: 'ROOMS' (Căn hộ) | 'RESIDENTS' (Cư dân)
  const [activeTab, setActiveTab] = useState<'ROOMS' | 'RESIDENTS'>('ROOMS');

  // Chống rò rỉ bộ nhớ & cập nhật state khi unmount
  const isMountedRef = useRef<boolean>(true);
  const assignCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const createResCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimerRef = (ref: React.MutableRefObject<ReturnType<typeof setTimeout> | null>) => {
    if (ref.current) {
      clearTimeout(ref.current);
      ref.current = null;
    }
  };
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearTimerRef(assignCloseTimerRef);
      clearTimerRef(createResCloseTimerRef);
      clearTimerRef(roomCloseTimerRef);
    };
  }, []);

  // Chống Race Condition bằng Request Sequence Counter độc lập cho từng nhóm request
  const roomsReqSeqRef = useRef<number>(0);
  const residentsReqSeqRef = useRef<number>(0);
  const residentsStatsReqSeqRef = useRef<number>(0);

  // -----------------------------------------------------------------------
  // STATE: THỐNG KÊ TỔNG QUAN HỆ THỐNG (ACCURATE REAL COUNTS)
  // -----------------------------------------------------------------------
  const [stats, setStats] = useState<{
    totalRooms: number | null;
    occupiedRooms: number | null;
    vacantRooms: number | null;
    totalResidents: number | null;
  }>({
    totalRooms: null,
    occupiedRooms: null,
    vacantRooms: null,
    totalResidents: null,
  });
  const [statsLoading, setStatsLoading] = useState<boolean>(false);
  const [statsError, setStatsError] = useState<string>('');

  // -----------------------------------------------------------------------
  // STATE: QUẢN LÝ CĂN HỘ (ROOMS)
  // -----------------------------------------------------------------------
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [roomsLoading, setRoomsLoading] = useState<boolean>(false);
  const [roomsError, setRoomsError] = useState<string>('');
  const [roomsPagination, setRoomsPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  // Bộ lọc căn hộ kèm Debounce tìm kiếm
  const [roomSearchInput, setRoomSearchInput] = useState<string>('');
  const [roomSearchDebounced, setRoomSearchDebounced] = useState<string>('');
  const [roomFloorFilter, setRoomFloorFilter] = useState<string>('');
  const [roomStatusFilter, setRoomStatusFilter] = useState<string>('');

  // Debounce search input cho căn hộ (400ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setRoomSearchDebounced(roomSearchInput);
    }, 400);
    return () => clearTimeout(timer);
  }, [roomSearchInput]);

  // Modal tạo / sửa căn hộ
  const [isRoomModalOpen, setIsRoomModalOpen] = useState<boolean>(false);
  const [editingRoom, setEditingRoom] = useState<RoomItem | null>(null);
  const [roomFormData, setRoomFormData] = useState<RoomFormData>({
    roomNumber: '',
    floor: '',
    area: '',
    status: 'VACANT' as RoomStatusType,
  });
  const [roomFormSubmitting, setRoomFormSubmitting] = useState<boolean>(false);
  const [roomFormError, setRoomFormError] = useState<string>('');
  const [roomFormSuccess, setRoomFormSuccess] = useState<string>('');

  // -----------------------------------------------------------------------
  // STATE: QUẢN LÝ CƯ DÂN (RESIDENTS)
  // -----------------------------------------------------------------------
  const [residents, setResidents] = useState<ResidentItem[]>([]);
  const [residentsLoading, setResidentsLoading] = useState<boolean>(false);
  const [residentsError, setResidentsError] = useState<string>('');
  const [residentsApiUnavailable, setResidentsApiUnavailable] = useState<boolean>(false);
  const [residentsPagination, setResidentsPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  // Bộ lọc cư dân kèm Debounce tìm kiếm
  const [residentSearchInput, setResidentSearchInput] = useState<string>('');
  const [residentSearchDebounced, setResidentSearchDebounced] = useState<string>('');
  const [residentRoomFilter, setResidentRoomFilter] = useState<string>('');

  // Debounce search input cho cư dân (400ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setResidentSearchDebounced(residentSearchInput);
    }, 400);
    return () => clearTimeout(timer);
  }, [residentSearchInput]);

  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal gán / đổi căn hộ cho cư dân (BUG-05 Room Assignment)
  const [isAssignModalOpen, setIsAssignModalOpen] = useState<boolean>(false);
  const [assigningResident, setAssigningResident] = useState<ResidentItem | null>(null);
  const [selectedAssignRoomId, setSelectedAssignRoomId] = useState<string>('');
  const [assignRoomsList, setAssignRoomsList] = useState<RoomItem[]>([]);
  const [assignRoomsWarning, setAssignRoomsWarning] = useState<string>('');
  const [assignLoadingRooms, setAssignLoadingRooms] = useState<boolean>(false);
  const [assignSubmitting, setAssignSubmitting] = useState<boolean>(false);
  const [assignError, setAssignError] = useState<string>('');
  const [assignSuccess, setAssignSuccess] = useState<string>('');

  // Modal tạo tài khoản cư dân mới (BQL)
  const [isCreateResidentModalOpen, setIsCreateResidentModalOpen] = useState<boolean>(false);
  const [createResidentData, setCreateResidentData] = useState<CreateResidentFormData>({
    username: '',
    fullName: '',
    password: '',
    phone: '',
    email: '',
    roomId: '',
    isApproved: false,
  });
  const [createResidentSubmitting, setCreateResidentSubmitting] = useState<boolean>(false);
  const [createResidentError, setCreateResidentError] = useState<string>('');
  const [createResidentSuccess, setCreateResidentSuccess] = useState<string>('');

  // Xác nhận gỡ phòng (Move-out)
  const [residentMoveOutTarget, setResidentMoveOutTarget] = useState<ResidentItem | null>(null);
  const [residentMoveOutLoading, setResidentMoveOutLoading] = useState<boolean>(false);

  // -----------------------------------------------------------------------
  // TIỆN ÍCH TRÍCH XUẤT LỖI TỪ API RESPONSE
  // -----------------------------------------------------------------------
  const parseErrorMessage = (err: unknown, fallback: string): string => {
    if (typeof err === 'object' && err !== null) {
      const apiErr = err as ApiErrorShape;
      if (typeof apiErr.message === 'string' && apiErr.message.trim()) {
        return apiErr.message;
      }
    }
    return fallback;
  };

  // -----------------------------------------------------------------------
  // API: CẬP NHẬT THỐNG KÊ THỰC TẾ
  // -----------------------------------------------------------------------
  const fetchOverviewStats = useCallback(async () => {
    const seq = ++residentsStatsReqSeqRef.current;
    setStatsLoading(true);
    setStatsError('');
    try {
      const [totalRes, vacantRes, occupiedRes] = await Promise.allSettled([
        axiosClient.get('/api/rooms?page=1&limit=1'),
        axiosClient.get('/api/rooms?status=VACANT&page=1&limit=1'),
        axiosClient.get('/api/rooms?status=OCCUPIED&page=1&limit=1'),
      ]);

      if (seq !== residentsStatsReqSeqRef.current || !isMountedRef.current) {
        return;
      }

      let hasStatsFailure = false;
      const parseSafeTotal = (res: PromiseSettledResult<unknown>): number | null => {
        if (res.status === 'fulfilled') {
          const env = res.value as unknown as ApiEnvelope<unknown[]>;
          if (
            typeof env?.pagination?.total === 'number' &&
            Number.isFinite(env.pagination.total) &&
            env.pagination.total >= 0
          ) {
            return env.pagination.total;
          }
        }
        hasStatsFailure = true;
        return null;
      };

      const totalR = parseSafeTotal(totalRes);
      const vacantR = parseSafeTotal(vacantRes);
      const occupiedR = parseSafeTotal(occupiedRes);

      let totalResCount: number | null = null;
      try {
        const [residentsRes] = await Promise.allSettled([
          axiosClient.get(`${API_ENDPOINTS.AUTH.RESIDENTS}?page=1&limit=1`),
        ]);

        if (seq !== residentsStatsReqSeqRef.current || !isMountedRef.current) {
          return;
        }

        totalResCount = parseSafeTotal(residentsRes);
      } catch {
        hasStatsFailure = true;
      }

      if (seq === residentsStatsReqSeqRef.current && isMountedRef.current) {
        setStats({
          totalRooms: totalR,
          vacantRooms: vacantR,
          occupiedRooms: occupiedR,
          totalResidents: totalResCount,
        });
        if (hasStatsFailure) {
          setStatsError('Không thể nạp đầy đủ số liệu thống kê cư dân từ máy chủ. Vui lòng thử lại.');
        } else {
          setStatsError('');
        }
      }
    } catch (e) {
      console.error('[ResidentsPage] Lỗi thống kê:', e);
      if (seq === residentsStatsReqSeqRef.current && isMountedRef.current) {
        setStatsError('Không thể nạp số liệu thống kê từ máy chủ.');
      }
    } finally {
      if (seq === residentsStatsReqSeqRef.current && isMountedRef.current) {
        setStatsLoading(false);
      }
    }
  }, []);

  // -----------------------------------------------------------------------
  // API: TẢI DANH MỤC CĂN HỘ
  // -----------------------------------------------------------------------
  const fetchRooms = useCallback(
    async (targetPage = 1) => {
      const currentSeq = ++roomsReqSeqRef.current;
      setRoomsLoading(true);
      setRoomsError('');

      try {
        const queryParams = new URLSearchParams();
        queryParams.set('page', String(targetPage));
        queryParams.set('limit', String(roomsPagination.limit));

        if (roomSearchDebounced.trim()) {
          queryParams.set('search', roomSearchDebounced.trim());
        }
        if (roomFloorFilter !== '') {
          queryParams.set('floor', roomFloorFilter);
        }
        if (roomStatusFilter !== '') {
          queryParams.set('status', roomStatusFilter);
        }

        const res = (await axiosClient.get(`/api/rooms?${queryParams.toString()}`)) as unknown as
          | ApiEnvelope<RoomItem[]>
          | { data: RoomItem[]; pagination?: PaginationMeta };

        if (currentSeq !== roomsReqSeqRef.current || !isMountedRef.current) {
          return;
        }

        let list: RoomItem[] = [];
        let meta: PaginationMeta = {
          page: targetPage,
          limit: roomsPagination.limit,
          total: 0,
          totalPages: 1,
        };

        if (res && typeof res === 'object') {
          if ('data' in res && Array.isArray(res.data)) {
            list = res.data;
          }
          if ('pagination' in res && res.pagination) {
            meta = res.pagination;
          }
        }

        if (list.length === 0 && targetPage > 1 && meta.total > 0 && targetPage > meta.totalPages) {
          void fetchRooms(Math.max(1, meta.totalPages));
          return;
        }
        setRooms(list);
        setRoomsPagination(meta);
      } catch (err: unknown) {
        if (currentSeq !== roomsReqSeqRef.current || !isMountedRef.current) {
          return;
        }
        const msg = parseErrorMessage(err, 'Không thể tải danh mục căn hộ từ máy chủ.');
        setRoomsError(msg);
        setRooms([]);
      } finally {
        if (currentSeq === roomsReqSeqRef.current && isMountedRef.current) {
          setRoomsLoading(false);
        }
      }
    },
    [roomSearchDebounced, roomFloorFilter, roomStatusFilter, roomsPagination.limit]
  );

  // -----------------------------------------------------------------------
  // API: TẢI DANH SÁCH CƯ DÂN
  // -----------------------------------------------------------------------
  const fetchResidents = useCallback(
    async (targetPage = 1) => {
      const currentSeq = ++residentsReqSeqRef.current;
      setResidentsLoading(true);
      setResidentsError('');
      setResidentsApiUnavailable(false);

      try {
        const queryParams = new URLSearchParams();
        queryParams.set('page', String(targetPage));
        queryParams.set('limit', String(residentsPagination.limit));

        if (residentSearchDebounced.trim()) {
          queryParams.set('search', residentSearchDebounced.trim());
        }
        if (residentRoomFilter !== '') {
          queryParams.set('roomId', residentRoomFilter);
        }

        let res: unknown;
        let usedFallback = false;

        try {
          res = await axiosClient.get(`${API_ENDPOINTS.AUTH.RESIDENTS}?${queryParams.toString()}`);
        } catch (primaryErr: unknown) {
          const apiErr = primaryErr as ApiErrorShape;
          if (apiErr?.status === 404 || apiErr?.status === 501) {
            const currentUser = getStoredUser();
            if (currentUser?.role === 'ADMIN') {
              usedFallback = true;
              const fallbackParams = new URLSearchParams();
              fallbackParams.set('role', 'RESIDENT');
              fallbackParams.set('page', String(targetPage));
              fallbackParams.set('limit', String(residentsPagination.limit));
              if (residentSearchDebounced.trim()) {
                fallbackParams.set('search', residentSearchDebounced.trim());
              }
              res = await axiosClient.get(`${API_ENDPOINTS.AUTH.ADMIN_USERS}?${fallbackParams.toString()}`);
            } else {
              if (isMountedRef.current) {
                setResidentsApiUnavailable(true);
                setResidentsError(
                  'API danh sách cư dân (/api/apartments/residents) chưa khả dụng trên máy chủ (HTTP ' +
                    (apiErr?.status || 404) +
                    '). Phân quyền Ban quản lý không hỗ trợ nạp cư dân qua API quản trị nội bộ.'
                );
                setResidents([]);
              }
              return;
            }
          } else {
            throw primaryErr;
          }
        }

        if (currentSeq !== residentsReqSeqRef.current || !isMountedRef.current) {
          return;
        }

        let list: ResidentItem[] = [];
        let meta: PaginationMeta = {
          page: targetPage,
          limit: residentsPagination.limit,
          total: 0,
          totalPages: 1,
        };

        if (res && typeof res === 'object') {
          const envelope = res as ApiEnvelope<ResidentItem[]>;
          if (Array.isArray(envelope.data)) {
            list = envelope.data;
          }
          if (envelope.pagination) {
            meta = envelope.pagination;
          }
        }

        if (usedFallback) {
          list = list.filter((item) => item.role === 'RESIDENT');
          if (residentRoomFilter !== '') {
            const rId = Number(residentRoomFilter);
            list = list.filter((item) => item.roomId === rId);
          }
        }

        if (list.length === 0 && targetPage > 1 && meta.total > 0 && targetPage > meta.totalPages) {
          void fetchResidents(Math.max(1, meta.totalPages));
          return;
        }
        setResidents(list);
        setResidentsPagination(meta);
      } catch (err: unknown) {
        if (currentSeq !== residentsReqSeqRef.current || !isMountedRef.current) {
          return;
        }
        const msg = parseErrorMessage(err, 'Không thể tải danh sách cư dân từ máy chủ.');
        setResidentsError(msg);
        setResidents([]);
      } finally {
        if (currentSeq === residentsReqSeqRef.current && isMountedRef.current) {
          setResidentsLoading(false);
        }
      }
    },
    [residentSearchDebounced, residentRoomFilter, residentsPagination.limit]
  );

  useEffect(() => {
    fetchRooms(1);
  }, [fetchRooms]);

  useEffect(() => {
    fetchResidents(1);
  }, [fetchResidents]);

  useEffect(() => {
    fetchOverviewStats();
  }, [fetchOverviewStats]);

  // -----------------------------------------------------------------------
  // XỬ LÝ GÁN CĂN HỘ CHO CƯ DÂN
  // -----------------------------------------------------------------------
  const handleOpenAssignModal = async (resident: ResidentItem) => {
    setAssigningResident(resident);
    setSelectedAssignRoomId(resident.roomId ? String(resident.roomId) : '');
    setAssignError('');
    setAssignSuccess('');
    setAssignRoomsWarning('');
    setIsAssignModalOpen(true);
    setAssignLoadingRooms(true);

    try {
      const fetchedRoomsRes = await fetchAllPaginatedItems<RoomItem>(API_ENDPOINTS.ROOMS.LIST);
      if (isMountedRef.current) {
        setAssignRoomsList(fetchedRoomsRes.items.length > 0 ? fetchedRoomsRes.items : rooms);
        setAssignRoomsWarning(
          fetchedRoomsRes.truncated && !fetchedRoomsRes.aborted
            ? formatPaginationWarning('căn hộ gán phòng', fetchedRoomsRes)
            : ''
        );
      }
    } catch {
      if (isMountedRef.current) {
        setAssignRoomsList(rooms);
      }
    } finally {
      if (isMountedRef.current) {
        setAssignLoadingRooms(false);
      }
    }
  };

  const handleSubmitAssignRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningResident || assignSubmitting) return;

    if (!selectedAssignRoomId) {
      setAssignError('Vui lòng chọn căn hộ để gán cho cư dân.');
      return;
    }

    const targetRoomId = Number(selectedAssignRoomId);
    const targetRoom = assignRoomsList.find((r) => r.id === targetRoomId);
    if (targetRoom) {
      const check = validateRoomForAssignment(targetRoom);
      if (!check.canAssign) {
        setAssignError(check.reason || 'Căn hộ không hợp lệ để gán.');
        return;
      }
    }

    setAssignSubmitting(true);
    setAssignError('');
    setAssignSuccess('');

    try {
      await axiosClient.put(API_ENDPOINTS.AUTH.ASSIGN_ROOM(assigningResident.id), {
        roomId: targetRoomId,
      });

      if (isMountedRef.current) {
        setAssignSuccess(`Gán căn hộ thành công cho cư dân: ${assigningResident.fullName}`);
        await fetchResidents(residentsPagination.page);
        await fetchRooms(roomsPagination.page);
        await fetchOverviewStats();

        clearTimerRef(assignCloseTimerRef);
        assignCloseTimerRef.current = setTimeout(() => {
          assignCloseTimerRef.current = null;
          if (isMountedRef.current) {
            setIsAssignModalOpen(false);
            setAssignSuccess('');
            setAssigningResident(null);
          }
        }, 800);
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        const msg = parseErrorMessage(err, 'Lỗi khi gán căn hộ cho cư dân.');
        setAssignError(msg);
      }
    } finally {
      if (isMountedRef.current) {
        setAssignSubmitting(false);
      }
    }
  };

  const handleOpenCreateResidentModal = async () => {
    setCreateResidentData({
      username: '',
      fullName: '',
      password: '',
      phone: '',
      email: '',
      roomId: '',
      isApproved: false,
    });
    setCreateResidentError('');
    setCreateResidentSuccess('');
    setIsCreateResidentModalOpen(true);

    setAssignLoadingRooms(true);
    try {
      const fetchedRoomsRes = await fetchAllPaginatedItems<RoomItem>(API_ENDPOINTS.ROOMS.LIST);
      if (isMountedRef.current) {
        setAssignRoomsList(fetchedRoomsRes.items.length > 0 ? fetchedRoomsRes.items : rooms);
      }
    } catch {
      if (isMountedRef.current) {
        setAssignRoomsList(rooms);
      }
    } finally {
      if (isMountedRef.current) {
        setAssignLoadingRooms(false);
      }
    }
  };

  const handleSubmitCreateResident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createResidentSubmitting) return;
    setCreateResidentError('');
    setCreateResidentSuccess('');

    const cleanUsername = createResidentData.username.trim();
    const cleanFullName = createResidentData.fullName.trim();
    if (cleanUsername.length < 3 || cleanUsername.length > 50 || !/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
      setCreateResidentError('Tên đăng nhập phải dài 3–50 ký tự, chỉ gồm chữ không dấu, số và dấu gạch dưới (_).');
      return;
    }
    const pwdErr = validateWebPassword(createResidentData.password, 'Mật khẩu');
    if (pwdErr) {
      setCreateResidentError(pwdErr);
      return;
    }
    if (cleanFullName.length < 2 || cleanFullName.length > 100) {
      setCreateResidentError('Họ và tên phải có độ dài từ 2 đến 100 ký tự.');
      return;
    }

    setCreateResidentSubmitting(true);
    try {
      const selectedRoomId = createResidentData.roomId ? Number(createResidentData.roomId) : null;
      await axiosClient.post(API_ENDPOINTS.AUTH.RESIDENTS, {
        username: cleanUsername,
        fullName: cleanFullName,
        password: createResidentData.password,
        phone: createResidentData.phone.trim() || undefined,
        email: createResidentData.email.trim() || undefined,
        roomId: selectedRoomId,
        isApproved: selectedRoomId !== null,
      });

      if (!isMountedRef.current) return;
      setCreateResidentSuccess(`Đã tạo thành công tài khoản cư dân ${cleanFullName}.`);
      await Promise.all([
        fetchResidents(1),
        fetchRooms(roomsPagination.page),
        fetchOverviewStats(),
      ]);
      clearTimerRef(createResCloseTimerRef);
      createResCloseTimerRef.current = setTimeout(() => {
        createResCloseTimerRef.current = null;
        if (isMountedRef.current) {
          setIsCreateResidentModalOpen(false);
          setCreateResidentSuccess('');
        }
      }, 700);
    } catch (err: unknown) {
      if (isMountedRef.current) {
        setCreateResidentError(parseErrorMessage(err, 'Không thể tạo tài khoản cư dân mới.'));
      }
    } finally {
      if (isMountedRef.current) {
        setCreateResidentSubmitting(false);
      }
    }
  };

  const handleExecuteMoveOut = async () => {
    if (!residentMoveOutTarget || residentMoveOutLoading) return;
    setResidentMoveOutLoading(true);
    setActionNotice(null);

    try {
      await axiosClient.put(API_ENDPOINTS.AUTH.ASSIGN_ROOM(residentMoveOutTarget.id), { roomId: null });
      if (isMountedRef.current) {
        setActionNotice({
          type: 'success',
          text: `Đã gỡ cư dân ${residentMoveOutTarget.fullName} khỏi căn hộ.`,
        });
        setResidentMoveOutTarget(null);
        await Promise.all([
          fetchResidents(residentsPagination.page),
          fetchRooms(roomsPagination.page),
          fetchOverviewStats(),
        ]);
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        setResidentMoveOutTarget(null);
        setActionNotice({
          type: 'error',
          text: parseErrorMessage(err, 'Không thể gỡ cư dân khỏi căn hộ.'),
        });
      }
    } finally {
      if (isMountedRef.current) {
        setResidentMoveOutLoading(false);
      }
    }
  };

  // -----------------------------------------------------------------------
  // XỬ LÝ MODAL CĂN HỘ
  // -----------------------------------------------------------------------
  const handleOpenCreateRoomModal = () => {
    setEditingRoom(null);
    setRoomFormData({
      roomNumber: '',
      floor: '1',
      area: '50',
      status: 'VACANT',
    });
    setRoomFormError('');
    setRoomFormSuccess('');
    setIsRoomModalOpen(true);
  };

  const handleOpenEditRoomModal = (room: RoomItem) => {
    setEditingRoom(room);
    setRoomFormData({
      roomNumber: room.roomNumber,
      floor: String(room.floor),
      area: String(room.area),
      status: room.status,
    });
    setRoomFormError('');
    setRoomFormSuccess('');
    setIsRoomModalOpen(true);
  };

  const handleSubmitRoomForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (roomFormSubmitting) return;
    setRoomFormError('');
    setRoomFormSuccess('');

    if (!roomFormData.roomNumber.trim()) {
      setRoomFormError('Vui lòng nhập số căn hộ (ví dụ: A-101).');
      return;
    }

    const floorNum = parseInt(roomFormData.floor, 10);
    if (isNaN(floorNum) || floorNum <= 0) {
      setRoomFormError('Tầng phải là số nguyên dương.');
      return;
    }

    const areaNum = parseFloat(roomFormData.area);
    if (isNaN(areaNum) || areaNum <= 0) {
      setRoomFormError('Diện tích phải lớn hơn 0 m².');
      return;
    }

    setRoomFormSubmitting(true);
    try {
      if (editingRoom) {
        await axiosClient.put(API_ENDPOINTS.ROOMS.UPDATE(editingRoom.id), {
          roomNumber: roomFormData.roomNumber.trim(),
          floor: floorNum,
          area: areaNum,
          status: roomFormData.status,
        });
        setRoomFormSuccess(`Cập nhật căn hộ [${roomFormData.roomNumber}] thành công!`);
      } else {
        await axiosClient.post(API_ENDPOINTS.ROOMS.CREATE, {
          roomNumber: roomFormData.roomNumber.trim(),
          floor: floorNum,
          area: areaNum,
          status: roomFormData.status,
        });
        setRoomFormSuccess(`Tạo mới căn hộ [${roomFormData.roomNumber}] thành công!`);
      }

      if (!isMountedRef.current) return;
      await fetchRooms(roomsPagination.page);
      await fetchOverviewStats();

      clearTimerRef(roomCloseTimerRef);
      roomCloseTimerRef.current = setTimeout(() => {
        roomCloseTimerRef.current = null;
        if (isMountedRef.current) {
          setIsRoomModalOpen(false);
          setRoomFormSuccess('');
        }
      }, 700);
    } catch (err: unknown) {
      if (isMountedRef.current) {
        const msg = parseErrorMessage(err, 'Lỗi khi lưu thông tin căn hộ.');
        setRoomFormError(msg);
      }
    } finally {
      if (isMountedRef.current) {
        setRoomFormSubmitting(false);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Trang & Bộ Chuyển Tab */}
      <FeatureHeader
        accent="blue"
        eyebrow="Vận hành tòa nhà"
        icon=""
        title="Quản Lý Căn Hộ & Cư Dân"
        description="Theo dõi danh mục căn hộ, tình trạng sử dụng và danh sách cư dân tòa nhà."
        actions={
          <>
            {activeTab === 'ROOMS' && (
              <Button
                variant="primary"
                size="md"
                onClick={handleOpenCreateRoomModal}
                icon={
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                }
              >
                Thêm căn hộ mới
              </Button>
            )}
            {activeTab === 'RESIDENTS' && (
              <Button
                variant="primary"
                size="md"
                onClick={() => void handleOpenCreateResidentModal()}
                icon={
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                }
              >
                Thêm cư dân mới
              </Button>
            )}
          </>
        }
      />

      {actionNotice && (
        <AlertBanner
          type={actionNotice.type}
          message={actionNotice.text}
          onClose={() => setActionNotice(null)}
        />
      )}

      {/* 2. Thẻ KPI Thống Kê Tổng Quan */}
      <ResidentsOverviewStats
        stats={stats}
        onSelectResidentsTab={() => setActiveTab('RESIDENTS')}
      />

      {statsError && <AlertBanner type="warning" message={statsError} />}

      {/* 3. Thanh Tab Điều Hướng */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('ROOMS')}
          className={`flex items-center gap-2 py-2.5 px-5 text-sm font-bold rounded-t-xl border-b-2 transition-all min-h-[44px] ${
            activeTab === 'ROOMS'
              ? 'border-blue-600 text-blue-700 bg-blue-50/80'
              : 'border-transparent text-slate-600 hover:text-blue-700 hover:bg-blue-50/40'
          }`}
        >
          <span>Danh mục Căn hộ ({roomsPagination.total})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('RESIDENTS')}
          className={`flex items-center gap-2 py-2.5 px-5 text-sm font-bold rounded-t-xl border-b-2 transition-all min-h-[44px] ${
            activeTab === 'RESIDENTS'
              ? 'border-cyan-600 text-cyan-800 bg-cyan-50/80'
              : 'border-transparent text-slate-600 hover:text-cyan-800 hover:bg-cyan-50/40'
          }`}
        >
          <span>Cư dân Tòa nhà ({residentsPagination.total})</span>
        </button>
      </div>

      {/* 4. Nội Dung Tab 1: CĂN HỘ (ROOMS) */}
      {activeTab === 'ROOMS' && (
        <RoomsTabSection
          rooms={rooms}
          roomsLoading={roomsLoading}
          roomsError={roomsError}
          roomsPagination={roomsPagination}
          roomSearchInput={roomSearchInput}
          setRoomSearchInput={setRoomSearchInput}
          roomFloorFilter={roomFloorFilter}
          setRoomFloorFilter={setRoomFloorFilter}
          roomStatusFilter={roomStatusFilter}
          setRoomStatusFilter={setRoomStatusFilter}
          onResetFilters={() => {
            setRoomSearchInput('');
            setRoomFloorFilter('');
            setRoomStatusFilter('');
          }}
          onOpenCreateRoom={handleOpenCreateRoomModal}
          onOpenEditRoom={handleOpenEditRoomModal}
          onPageChange={(page) => fetchRooms(page)}
        />
      )}

      {/* 5. Nội Dung Tab 2: CƯ DÂN (RESIDENTS) */}
      {activeTab === 'RESIDENTS' && (
        <ResidentsTabSection
          residents={residents}
          residentsLoading={residentsLoading}
          residentsError={residentsError}
          residentsPagination={residentsPagination}
          residentSearchInput={residentSearchInput}
          setResidentSearchInput={setResidentSearchInput}
          residentRoomFilter={residentRoomFilter}
          onResetFilters={() => {
            setResidentSearchInput('');
            setResidentRoomFilter('');
          }}
          onOpenAssignModal={handleOpenAssignModal}
          onRequestMoveOut={(resident) => setResidentMoveOutTarget(resident)}
          onPageChange={(page) => fetchResidents(page)}
        />
      )}

      <RoomFormModal
        isOpen={isRoomModalOpen}
        editingRoom={editingRoom}
        formData={roomFormData}
        setFormData={setRoomFormData}
        submitting={roomFormSubmitting}
        error={roomFormError}
        success={roomFormSuccess}
        onClose={() => {
          clearTimerRef(roomCloseTimerRef);
          setIsRoomModalOpen(false);
        }}
        onSubmit={handleSubmitRoomForm}
      />

      <AssignRoomModal
        isOpen={isAssignModalOpen}
        resident={assigningResident}
        roomsList={assignRoomsList}
        loadingRooms={assignLoadingRooms}
        selectedRoomId={selectedAssignRoomId}
        onChangeRoomId={setSelectedAssignRoomId}
        submitting={assignSubmitting}
        error={assignError}
        roomsWarning={assignRoomsWarning}
        success={assignSuccess}
        onClose={() => {
          clearTimerRef(assignCloseTimerRef);
          setIsAssignModalOpen(false);
        }}
        onSubmit={handleSubmitAssignRoom}
      />

      <CreateResidentModal
        isOpen={isCreateResidentModalOpen}
        formData={createResidentData}
        setFormData={setCreateResidentData}
        roomsList={assignRoomsList}
        loadingRooms={assignLoadingRooms}
        submitting={createResidentSubmitting}
        error={createResidentError}
        success={createResidentSuccess}
        onClose={() => {
          if (!createResidentSubmitting) {
            clearTimerRef(createResCloseTimerRef);
            setIsCreateResidentModalOpen(false);
          }
        }}
        onSubmit={handleSubmitCreateResident}
      />

      {residentMoveOutTarget && (
        <ConfirmDialog
          isOpen={true}
          onClose={() => !residentMoveOutLoading && setResidentMoveOutTarget(null)}
          onConfirm={handleExecuteMoveOut}
          title="Xác Nhận Gỡ Cư Dân Khỏi Căn Hộ"
          message={`Cư dân [${residentMoveOutTarget.fullName}] sẽ được gỡ khỏi căn hộ hiện tại. Nếu căn hộ không còn cư dân nào khác, trạng thái phòng sẽ chuyển về Phòng trống.`}
          confirmLabel="Xác nhận gỡ phòng"
          confirmVariant="danger"
          isLoading={residentMoveOutLoading}
        />
      )}
    </div>
  );
};
