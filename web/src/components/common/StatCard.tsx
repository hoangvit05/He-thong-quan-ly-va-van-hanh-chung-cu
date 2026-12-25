import React from 'react';

export type StatCardColorScheme =
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'slate'
  | 'blue'
  | 'sky'
  | 'cyan'
  | 'violet'
  | 'orange';

export interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  colorScheme?: StatCardColorScheme;
  selected?: boolean;
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  badge,
  icon,
  colorScheme = 'indigo',
  selected = false,
  onClick,
}) => {
  const schemeStyles: Record<
    StatCardColorScheme,
    { border: string; activeRing: string; iconBg: string; valueColor: string; surface: string }
  > = {
    indigo: {
      border: 'border-indigo-200 border-t-4 border-t-indigo-600 hover:border-x-indigo-300 hover:border-b-indigo-300',
      activeRing: 'ring-2 ring-offset-2 ring-indigo-500 shadow-md',
      iconBg: 'bg-indigo-100 text-indigo-700',
      valueColor: 'text-indigo-950',
      surface: 'bg-gradient-to-br from-white to-indigo-50/35',
    },
    emerald: {
      border: 'border-emerald-200 border-t-4 border-t-emerald-600 hover:border-x-emerald-300 hover:border-b-emerald-300',
      activeRing: 'ring-2 ring-offset-2 ring-emerald-500 shadow-md',
      iconBg: 'bg-emerald-100 text-emerald-700',
      valueColor: 'text-emerald-950',
      surface: 'bg-gradient-to-br from-white to-emerald-50/35',
    },
    amber: {
      border: 'border-amber-200 border-t-4 border-t-amber-500 hover:border-x-amber-300 hover:border-b-amber-300',
      activeRing: 'ring-2 ring-offset-2 ring-amber-500 shadow-md',
      iconBg: 'bg-amber-100 text-amber-700',
      valueColor: 'text-amber-950',
      surface: 'bg-gradient-to-br from-white to-amber-50/35',
    },
    rose: {
      border: 'border-rose-200 border-t-4 border-t-rose-600 hover:border-x-rose-300 hover:border-b-rose-300',
      activeRing: 'ring-2 ring-offset-2 ring-rose-500 shadow-md',
      iconBg: 'bg-rose-100 text-rose-700',
      valueColor: 'text-rose-950',
      surface: 'bg-gradient-to-br from-white to-rose-50/35',
    },
    blue: {
      border: 'border-blue-200 border-t-4 border-t-blue-600 hover:border-x-blue-300 hover:border-b-blue-300',
      activeRing: 'ring-2 ring-offset-2 ring-blue-500 shadow-md',
      iconBg: 'bg-blue-100 text-blue-700',
      valueColor: 'text-blue-950',
      surface: 'bg-gradient-to-br from-white to-blue-50/35',
    },
    sky: {
      border: 'border-sky-200 border-t-4 border-t-sky-500 hover:border-x-sky-300 hover:border-b-sky-300',
      activeRing: 'ring-2 ring-offset-2 ring-sky-500 shadow-md',
      iconBg: 'bg-sky-100 text-sky-700',
      valueColor: 'text-sky-950',
      surface: 'bg-gradient-to-br from-white to-sky-50/40',
    },
    cyan: {
      border: 'border-cyan-200 border-t-4 border-t-cyan-600 hover:border-x-cyan-300 hover:border-b-cyan-300',
      activeRing: 'ring-2 ring-offset-2 ring-cyan-500 shadow-md',
      iconBg: 'bg-cyan-100 text-cyan-700',
      valueColor: 'text-cyan-950',
      surface: 'bg-gradient-to-br from-white to-cyan-50/40',
    },
    violet: {
      border: 'border-violet-200 border-t-4 border-t-violet-600 hover:border-x-violet-300 hover:border-b-violet-300',
      activeRing: 'ring-2 ring-offset-2 ring-violet-500 shadow-md',
      iconBg: 'bg-violet-100 text-violet-700',
      valueColor: 'text-violet-950',
      surface: 'bg-gradient-to-br from-white to-violet-50/35',
    },
    orange: {
      border: 'border-orange-200 border-t-4 border-t-orange-600 hover:border-x-orange-300 hover:border-b-orange-300',
      activeRing: 'ring-2 ring-offset-2 ring-orange-500 shadow-md',
      iconBg: 'bg-orange-100 text-orange-700',
      valueColor: 'text-orange-950',
      surface: 'bg-gradient-to-br from-white to-orange-50/35',
    },
    slate: {
      border: 'border-slate-200 border-t-4 border-t-slate-500 hover:border-x-slate-300 hover:border-b-slate-300',
      activeRing: 'ring-2 ring-offset-2 ring-slate-500 shadow-md',
      iconBg: 'bg-slate-100 text-slate-700',
      valueColor: 'text-slate-900',
      surface: 'bg-white',
    },
  };

  const style = schemeStyles[colorScheme];

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-pressed={onClick ? selected : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`${style.surface} rounded-xl border p-5 shadow-sm transition-all ${style.border} ${
        selected ? style.activeRing : ''
      } ${
        onClick ? 'cursor-pointer hover:shadow-md active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500' : ''
      }`}
    >
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</p>
          <div className="flex items-baseline gap-2 min-w-0">
            <span className={`text-xl md:text-2xl xl:text-[26px] font-black whitespace-nowrap tabular-nums ${style.valueColor}`}>{value}</span>
            {badge && <div>{badge}</div>}
          </div>
          {subtitle && <p className="text-xs text-slate-500 font-medium">{subtitle}</p>}
        </div>
        {icon && (
          <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${style.iconBg}`}>
            {icon}
          </div>
        )}
      </div>
    </div>
  );
};
