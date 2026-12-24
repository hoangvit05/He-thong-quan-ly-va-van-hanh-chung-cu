import React from 'react';

interface CreateStaffFormCardProps {
  username: string;
  setUsername: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  fullName: string;
  setFullName: (v: string) => void;
  role: 'BQL' | 'TECHNICIAN';
  setRole: (v: 'BQL' | 'TECHNICIAN') => void;
  loading: boolean;
  createMsg: { type: 'success' | 'error'; text: string } | null;
  onSubmit: (e: React.FormEvent) => void;
}

export const CreateStaffFormCard: React.FC<CreateStaffFormCardProps> = ({
  username,
  setUsername,
  password,
  setPassword,
  fullName,
  setFullName,
  role,
  setRole,
  loading,
  createMsg,
  onSubmit,
}) => {
  return (
    <form
      onSubmit={onSubmit}
      className="bg-white p-6 rounded-xl border border-slate-200 border-t-4 border-t-indigo-600 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-4"
    >
      <div className="md:col-span-2 pb-2 border-b border-slate-100">
        <h2 className="text-sm font-bold text-indigo-900 uppercase tracking-wide flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" aria-hidden="true" />
          Tạo tài khoản nhân viên mới (BQL / Kỹ thuật)
        </h2>
        {createMsg && (
          <div
            role={createMsg.type === 'error' ? 'alert' : 'status'}
            className={`mt-2 text-sm p-3 rounded border ${
              createMsg.type === 'success'
                ? 'text-green-700 bg-green-50 border-green-200'
                : 'text-red-700 bg-red-50 border-red-200'
            }`}
          >
            {createMsg.text}
          </div>
        )}
      </div>

      <div>
        <label htmlFor="staff-fullname" className="block text-xs font-semibold uppercase text-gray-500 mb-1">
          Họ và tên
        </label>
        <input
          id="staff-fullname"
          type="text"
          required
          maxLength={100}
          className="w-full min-h-[44px] border rounded px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-indigo-500"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="VD: Nguyễn Văn A"
        />
      </div>

      <div>
        <label htmlFor="staff-username" className="block text-xs font-semibold uppercase text-gray-500 mb-1">
          Tên đăng nhập
        </label>
        <input
          id="staff-username"
          type="text"
          required
          autoComplete="off"
          maxLength={50}
          className="w-full min-h-[44px] border rounded px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-indigo-500"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Chữ cái, số và dấu gạch dưới"
        />
      </div>

      <div>
        <label htmlFor="staff-password" className="block text-xs font-semibold uppercase text-gray-500 mb-1">
          Mật khẩu (6-100 ký tự)
        </label>
        <input
          id="staff-password"
          type="password"
          required
          autoComplete="new-password"
          maxLength={100}
          className="w-full min-h-[44px] border rounded px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-indigo-500"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Nhập mật khẩu"
        />
      </div>

      <div>
        <label htmlFor="staff-role" className="block text-xs font-semibold uppercase text-gray-500 mb-1">
          Vai trò
        </label>
        <select
          id="staff-role"
          className="w-full min-h-[44px] border rounded px-3 py-2 text-sm bg-white outline-none focus:ring-1 focus:ring-indigo-500"
          value={role}
          onChange={(e) => setRole(e.target.value as 'BQL' | 'TECHNICIAN')}
        >
          <option value="BQL">Ban Quản Lý (BQL)</option>
          <option value="TECHNICIAN">Kỹ thuật viên</option>
        </select>
      </div>

      <div className="md:col-span-2">
        <button
          type="submit"
          disabled={loading}
          className="min-h-[44px] bg-indigo-600 text-white px-5 py-2 rounded text-sm font-semibold hover:bg-indigo-700 transition disabled:bg-indigo-400"
        >
          {loading ? 'Đang tạo...' : '+ Tạo tài khoản nhân viên'}
        </button>
      </div>
    </form>
  );
};
