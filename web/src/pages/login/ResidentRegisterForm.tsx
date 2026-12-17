import React from 'react';

interface ResidentRegisterFormProps {
  regUsername: string;
  setRegUsername: (v: string) => void;
  regFullName: string;
  setRegFullName: (v: string) => void;
  regPhone: string;
  setRegPhone: (v: string) => void;
  regRoomNumber: string;
  setRegRoomNumber: (v: string) => void;
  regEmail: string;
  setRegEmail: (v: string) => void;
  regPassword: string;
  setRegPassword: (v: string) => void;
  regConfirmPassword: string;
  setRegConfirmPassword: (v: string) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onBackToLogin: () => void;
}

export const ResidentRegisterForm: React.FC<ResidentRegisterFormProps> = ({
  regUsername,
  setRegUsername,
  regFullName,
  setRegFullName,
  regPhone,
  setRegPhone,
  regRoomNumber,
  setRegRoomNumber,
  regEmail,
  setRegEmail,
  regPassword,
  setRegPassword,
  regConfirmPassword,
  setRegConfirmPassword,
  loading,
  onSubmit,
  onBackToLogin,
}) => {
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div>
        <label htmlFor="reg-username" className="block text-sm font-medium text-slate-700 mb-1">
          Tên đăng nhập <span className="text-rose-500">*</span>
        </label>
        <input
          id="reg-username"
          type="text"
          required
          className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
          value={regUsername}
          onChange={(e) => setRegUsername(e.target.value)}
          placeholder="vd: cudan_205"
        />
      </div>
      <div>
        <label htmlFor="reg-fullname" className="block text-sm font-medium text-slate-700 mb-1">
          Họ và tên <span className="text-rose-500">*</span>
        </label>
        <input
          id="reg-fullname"
          type="text"
          required
          className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
          value={regFullName}
          onChange={(e) => setRegFullName(e.target.value)}
          placeholder="Nguyễn Văn An"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="reg-phone" className="block text-sm font-medium text-slate-700 mb-1">
            Số điện thoại
          </label>
          <input
            id="reg-phone"
            type="text"
            className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
            value={regPhone}
            onChange={(e) => setRegPhone(e.target.value)}
            placeholder="0901234567"
          />
        </div>
        <div>
          <label htmlFor="reg-room" className="block text-sm font-medium text-slate-700 mb-1">
            Số căn hộ (nếu có)
          </label>
          <input
            id="reg-room"
            type="text"
            className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
            value={regRoomNumber}
            onChange={(e) => setRegRoomNumber(e.target.value)}
            placeholder="vd: 101"
          />
        </div>
      </div>
      <div>
        <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700 mb-1">
          Email
        </label>
        <input
          id="reg-email"
          type="email"
          className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
          value={regEmail}
          onChange={(e) => setRegEmail(e.target.value)}
          placeholder="cudan@example.com"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700 mb-1">
            Mật khẩu <span className="text-rose-500">*</span>
          </label>
          <input
            id="reg-password"
            type="password"
            required
            className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
            value={regPassword}
            onChange={(e) => setRegPassword(e.target.value)}
            placeholder="Tối thiểu 6 ký tự"
          />
        </div>
        <div>
          <label htmlFor="reg-confirm" className="block text-sm font-medium text-slate-700 mb-1">
            Nhập lại MK <span className="text-rose-500">*</span>
          </label>
          <input
            id="reg-confirm"
            type="password"
            required
            className="w-full min-h-[44px] border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
            value={regConfirmPassword}
            onChange={(e) => setRegConfirmPassword(e.target.value)}
            placeholder="Khớp mật khẩu"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={loading}
        className="w-full min-h-[44px] bg-sky-600 hover:bg-sky-700 text-white font-medium py-2 rounded-lg transition disabled:bg-sky-400"
      >
        {loading ? 'Đang gửi đăng ký...' : 'Gửi Đăng Ký Cư Dân'}
      </button>
      <button
        type="button"
        onClick={onBackToLogin}
        className="w-full text-center text-xs font-semibold text-indigo-600 hover:text-indigo-800 py-1.5"
      >
        Quay lại đăng nhập
      </button>
    </form>
  );
};
