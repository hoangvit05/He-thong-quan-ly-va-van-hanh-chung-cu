export type FeatureAccent =
  | 'rose'
  | 'indigo'
  | 'blue'
  | 'sky'
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'orange'
  | 'violet'
  | 'slate';

export type ThemeActorRole = 'ADMIN' | 'BQL' | 'TECHNICIAN' | 'RESIDENT';

export interface ActorThemeConfig {
  role: ThemeActorRole;
  accent: FeatureAccent;
  portalTitle: string;
  portalSubtitle: string;
  shortCode: string;
  topBarClass: string;
  layoutBgClass: string;
  headerSurfaceTint: string;
  sidebarTopAccent: string;
  sidebarHeaderBg: string;
  sidebarBadgeBg: string;
  sidebarSubtitleColor: string;
  rolePillClass: string;
  loginCardTopBorder: string;
  loginSoftBannerClass: string;
  loginButtonClass: string;
  loginInputFocusClass: string;
}

export const ACTOR_THEMES: Record<ThemeActorRole, ActorThemeConfig> = {
  ADMIN: {
    role: 'ADMIN',
    accent: 'rose',
    portalTitle: 'QUẢN TRỊ HỆ THỐNG',
    portalSubtitle: 'Cổng quản trị',
    shortCode: 'QT',
    topBarClass: 'bg-rose-600',
    layoutBgClass: 'bg-rose-50/35',
    headerSurfaceTint: 'bg-gradient-to-r from-rose-50/70 via-white to-white',
    sidebarTopAccent: 'bg-gradient-to-r from-rose-500 via-pink-500 to-rose-400',
    sidebarHeaderBg: 'bg-rose-950/40 border-rose-500/30',
    sidebarBadgeBg: 'bg-rose-600 shadow-rose-950/50',
    sidebarSubtitleColor: 'text-rose-300',
    rolePillClass: 'bg-rose-100 text-rose-800 border-rose-200',
    loginCardTopBorder: 'border-t-4 border-t-rose-600',
    loginSoftBannerClass: 'bg-rose-50/70 border-rose-200 text-rose-900',
    loginButtonClass: 'bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400',
    loginInputFocusClass: 'focus:ring-rose-500',
  },
  BQL: {
    role: 'BQL',
    accent: 'indigo',
    portalTitle: 'BAN QUẢN LÝ',
    portalSubtitle: 'Cổng vận hành',
    shortCode: 'QL',
    topBarClass: 'bg-indigo-600',
    layoutBgClass: 'bg-indigo-50/35',
    headerSurfaceTint: 'bg-gradient-to-r from-indigo-50/70 via-white to-white',
    sidebarTopAccent: 'bg-gradient-to-r from-indigo-500 via-blue-500 to-indigo-400',
    sidebarHeaderBg: 'bg-indigo-950/45 border-indigo-500/30',
    sidebarBadgeBg: 'bg-indigo-600 shadow-indigo-950/50',
    sidebarSubtitleColor: 'text-indigo-300',
    rolePillClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    loginCardTopBorder: 'border-t-4 border-t-indigo-600',
    loginSoftBannerClass: 'bg-indigo-50/70 border-indigo-200 text-indigo-900',
    loginButtonClass: 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400',
    loginInputFocusClass: 'focus:ring-indigo-500',
  },
  TECHNICIAN: {
    role: 'TECHNICIAN',
    accent: 'emerald',
    portalTitle: 'ĐỘI KỸ THUẬT',
    portalSubtitle: 'Cổng bảo trì',
    shortCode: 'KT',
    topBarClass: 'bg-emerald-600',
    layoutBgClass: 'bg-emerald-50/35',
    headerSurfaceTint: 'bg-gradient-to-r from-emerald-50/70 via-white to-white',
    sidebarTopAccent: 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-400',
    sidebarHeaderBg: 'bg-emerald-950/40 border-emerald-500/30',
    sidebarBadgeBg: 'bg-emerald-600 shadow-emerald-950/50',
    sidebarSubtitleColor: 'text-emerald-300',
    rolePillClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    loginCardTopBorder: 'border-t-4 border-t-emerald-600',
    loginSoftBannerClass: 'bg-emerald-50/70 border-emerald-200 text-emerald-900',
    loginButtonClass: 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400',
    loginInputFocusClass: 'focus:ring-emerald-500',
  },
  RESIDENT: {
    role: 'RESIDENT',
    accent: 'sky',
    portalTitle: 'CỔNG CƯ DÂN',
    portalSubtitle: 'Tiện ích căn hộ',
    shortCode: 'CD',
    topBarClass: 'bg-sky-600',
    layoutBgClass: 'bg-sky-50/40',
    headerSurfaceTint: 'bg-gradient-to-r from-sky-50/75 via-white to-white',
    sidebarTopAccent: 'bg-gradient-to-r from-sky-500 via-cyan-500 to-sky-400',
    sidebarHeaderBg: 'bg-sky-950/40 border-sky-500/30',
    sidebarBadgeBg: 'bg-sky-600 shadow-sky-950/50',
    sidebarSubtitleColor: 'text-sky-300',
    rolePillClass: 'bg-sky-100 text-sky-800 border-sky-200',
    loginCardTopBorder: 'border-t-4 border-t-sky-600',
    loginSoftBannerClass: 'bg-sky-50/75 border-sky-200 text-sky-900',
    loginButtonClass: 'bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400',
    loginInputFocusClass: 'focus:ring-sky-500',
  },
};

export const DEFAULT_ACTOR_THEME: ActorThemeConfig = {
  role: 'BQL',
  accent: 'indigo',
  portalTitle: 'CỔNG CHUNG CƯ',
  portalSubtitle: 'Cổng thông tin',
  shortCode: 'CC',
  topBarClass: 'bg-indigo-600',
  layoutBgClass: 'bg-slate-50',
  headerSurfaceTint: 'bg-white',
  sidebarTopAccent: 'bg-gradient-to-r from-indigo-500 to-blue-500',
  sidebarHeaderBg: 'bg-slate-800/70 border-slate-700',
  sidebarBadgeBg: 'bg-indigo-600',
  sidebarSubtitleColor: 'text-indigo-300',
  rolePillClass: 'bg-slate-100 text-slate-800 border-slate-200',
  loginCardTopBorder: 'border-t-4 border-t-indigo-600',
  loginSoftBannerClass: 'bg-slate-50 border-slate-200 text-slate-800',
  loginButtonClass: 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400',
  loginInputFocusClass: 'focus:ring-indigo-500',
};

export function getActorTheme(role?: string | null): ActorThemeConfig {
  if (role === 'ADMIN' || role === 'BQL' || role === 'TECHNICIAN' || role === 'RESIDENT') {
    return ACTOR_THEMES[role];
  }
  return DEFAULT_ACTOR_THEME;
}

export interface FeatureAccentStyle {
  headerSurface: string;
  iconBox: string;
  eyebrowPill: string;
  navActive: string;
  navDot: string;
  navBadgeBg: string;
  cardTopBorder: string;
  cardLeftBorder: string;
  tabActive: string;
  tabUnderlineActive: string;
  softPanel: string;
}

export const FEATURE_ACCENT_STYLES: Record<FeatureAccent, FeatureAccentStyle> = {
  rose: {
    headerSurface: 'bg-gradient-to-r from-rose-50 via-white to-white border-rose-200 border-l-4 border-l-rose-600',
    iconBox: 'bg-rose-600 text-white shadow-sm shadow-rose-600/25',
    eyebrowPill: 'bg-rose-100 text-rose-800 border-rose-200',
    navActive: 'bg-rose-600 text-white shadow-md shadow-rose-950/30',
    navDot: 'bg-rose-400',
    navBadgeBg: 'bg-rose-500/20 text-rose-200',
    cardTopBorder: 'border-t-4 border-t-rose-500',
    cardLeftBorder: 'border-l-4 border-l-rose-500',
    tabActive: 'bg-rose-600 text-white shadow-sm',
    tabUnderlineActive: 'border-rose-600 text-rose-700 bg-rose-50/70',
    softPanel: 'bg-rose-50/70 border-rose-200 text-rose-900',
  },
  indigo: {
    headerSurface: 'bg-gradient-to-r from-indigo-50 via-white to-white border-indigo-200 border-l-4 border-l-indigo-600',
    iconBox: 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25',
    eyebrowPill: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    navActive: 'bg-indigo-600 text-white shadow-md shadow-indigo-950/30',
    navDot: 'bg-indigo-400',
    navBadgeBg: 'bg-indigo-500/20 text-indigo-200',
    cardTopBorder: 'border-t-4 border-t-indigo-500',
    cardLeftBorder: 'border-l-4 border-l-indigo-500',
    tabActive: 'bg-indigo-600 text-white shadow-sm',
    tabUnderlineActive: 'border-indigo-600 text-indigo-700 bg-indigo-50/70',
    softPanel: 'bg-indigo-50/70 border-indigo-200 text-indigo-900',
  },
  blue: {
    headerSurface: 'bg-gradient-to-r from-blue-50 via-white to-white border-blue-200 border-l-4 border-l-blue-600',
    iconBox: 'bg-blue-600 text-white shadow-sm shadow-blue-600/25',
    eyebrowPill: 'bg-blue-100 text-blue-800 border-blue-200',
    navActive: 'bg-blue-600 text-white shadow-md shadow-blue-950/30',
    navDot: 'bg-blue-400',
    navBadgeBg: 'bg-blue-500/20 text-blue-200',
    cardTopBorder: 'border-t-4 border-t-blue-500',
    cardLeftBorder: 'border-l-4 border-l-blue-500',
    tabActive: 'bg-blue-600 text-white shadow-sm',
    tabUnderlineActive: 'border-blue-600 text-blue-700 bg-blue-50/70',
    softPanel: 'bg-blue-50/70 border-blue-200 text-blue-900',
  },
  sky: {
    headerSurface: 'bg-gradient-to-r from-sky-50 via-white to-white border-sky-200 border-l-4 border-l-sky-600',
    iconBox: 'bg-sky-600 text-white shadow-sm shadow-sky-600/25',
    eyebrowPill: 'bg-sky-100 text-sky-800 border-sky-200',
    navActive: 'bg-sky-600 text-white shadow-md shadow-sky-950/30',
    navDot: 'bg-sky-400',
    navBadgeBg: 'bg-sky-500/20 text-sky-200',
    cardTopBorder: 'border-t-4 border-t-sky-500',
    cardLeftBorder: 'border-l-4 border-l-sky-500',
    tabActive: 'bg-sky-600 text-white shadow-sm',
    tabUnderlineActive: 'border-sky-600 text-sky-700 bg-sky-50/70',
    softPanel: 'bg-sky-50/70 border-sky-200 text-sky-900',
  },
  cyan: {
    headerSurface: 'bg-gradient-to-r from-cyan-50 via-white to-white border-cyan-200 border-l-4 border-l-cyan-600',
    iconBox: 'bg-cyan-600 text-white shadow-sm shadow-cyan-600/25',
    eyebrowPill: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    navActive: 'bg-cyan-600 text-white shadow-md shadow-cyan-950/30',
    navDot: 'bg-cyan-400',
    navBadgeBg: 'bg-cyan-500/20 text-cyan-200',
    cardTopBorder: 'border-t-4 border-t-cyan-500',
    cardLeftBorder: 'border-l-4 border-l-cyan-500',
    tabActive: 'bg-cyan-600 text-white shadow-sm',
    tabUnderlineActive: 'border-cyan-600 text-cyan-700 bg-cyan-50/70',
    softPanel: 'bg-cyan-50/70 border-cyan-200 text-cyan-900',
  },
  emerald: {
    headerSurface: 'bg-gradient-to-r from-emerald-50 via-white to-white border-emerald-200 border-l-4 border-l-emerald-600',
    iconBox: 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/25',
    eyebrowPill: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    navActive: 'bg-emerald-600 text-white shadow-md shadow-emerald-950/30',
    navDot: 'bg-emerald-400',
    navBadgeBg: 'bg-emerald-500/20 text-emerald-200',
    cardTopBorder: 'border-t-4 border-t-emerald-500',
    cardLeftBorder: 'border-l-4 border-l-emerald-500',
    tabActive: 'bg-emerald-600 text-white shadow-sm',
    tabUnderlineActive: 'border-emerald-600 text-emerald-700 bg-emerald-50/70',
    softPanel: 'bg-emerald-50/70 border-emerald-200 text-emerald-900',
  },
  amber: {
    headerSurface: 'bg-gradient-to-r from-amber-50 via-white to-white border-amber-200 border-l-4 border-l-amber-600',
    iconBox: 'bg-amber-600 text-white shadow-sm shadow-amber-600/25',
    eyebrowPill: 'bg-amber-100 text-amber-800 border-amber-200',
    navActive: 'bg-amber-600 text-white shadow-md shadow-amber-950/30',
    navDot: 'bg-amber-400',
    navBadgeBg: 'bg-amber-500/20 text-amber-200',
    cardTopBorder: 'border-t-4 border-t-amber-500',
    cardLeftBorder: 'border-l-4 border-l-amber-500',
    tabActive: 'bg-amber-600 text-white shadow-sm',
    tabUnderlineActive: 'border-amber-600 text-amber-700 bg-amber-50/70',
    softPanel: 'bg-amber-50/70 border-amber-200 text-amber-900',
  },
  orange: {
    headerSurface: 'bg-gradient-to-r from-orange-50 via-white to-white border-orange-200 border-l-4 border-l-orange-600',
    iconBox: 'bg-orange-600 text-white shadow-sm shadow-orange-600/25',
    eyebrowPill: 'bg-orange-100 text-orange-800 border-orange-200',
    navActive: 'bg-orange-600 text-white shadow-md shadow-orange-950/30',
    navDot: 'bg-orange-400',
    navBadgeBg: 'bg-orange-500/20 text-orange-200',
    cardTopBorder: 'border-t-4 border-t-orange-500',
    cardLeftBorder: 'border-l-4 border-l-orange-500',
    tabActive: 'bg-orange-600 text-white shadow-sm',
    tabUnderlineActive: 'border-orange-600 text-orange-700 bg-orange-50/70',
    softPanel: 'bg-orange-50/70 border-orange-200 text-orange-900',
  },
  violet: {
    headerSurface: 'bg-gradient-to-r from-violet-50 via-white to-white border-violet-200 border-l-4 border-l-violet-600',
    iconBox: 'bg-violet-600 text-white shadow-sm shadow-violet-600/25',
    eyebrowPill: 'bg-violet-100 text-violet-800 border-violet-200',
    navActive: 'bg-violet-600 text-white shadow-md shadow-violet-950/30',
    navDot: 'bg-violet-400',
    navBadgeBg: 'bg-violet-500/20 text-violet-200',
    cardTopBorder: 'border-t-4 border-t-violet-500',
    cardLeftBorder: 'border-l-4 border-l-violet-500',
    tabActive: 'bg-violet-600 text-white shadow-sm',
    tabUnderlineActive: 'border-violet-600 text-violet-700 bg-violet-50/70',
    softPanel: 'bg-violet-50/70 border-violet-200 text-violet-900',
  },
  slate: {
    headerSurface: 'bg-gradient-to-r from-slate-100 via-white to-white border-slate-200 border-l-4 border-l-slate-700',
    iconBox: 'bg-slate-700 text-white shadow-sm',
    eyebrowPill: 'bg-slate-200 text-slate-800 border-slate-300',
    navActive: 'bg-slate-700 text-white shadow-md',
    navDot: 'bg-slate-400',
    navBadgeBg: 'bg-slate-500/20 text-slate-200',
    cardTopBorder: 'border-t-4 border-t-slate-500',
    cardLeftBorder: 'border-l-4 border-l-slate-500',
    tabActive: 'bg-slate-700 text-white shadow-sm',
    tabUnderlineActive: 'border-slate-700 text-slate-800 bg-slate-100',
    softPanel: 'bg-slate-50 border-slate-200 text-slate-800',
  },
};
