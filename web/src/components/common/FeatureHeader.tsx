import React from 'react';
import { FEATURE_ACCENT_STYLES, type FeatureAccent } from '../../constants/theme';

export interface FeatureHeaderProps {
  accent: FeatureAccent;
  eyebrow?: string;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const FeatureHeader: React.FC<FeatureHeaderProps> = ({
  accent,
  eyebrow,
  title,
  description,
  icon,
  actions,
  className = '',
}) => {
  const style = FEATURE_ACCENT_STYLES[accent];

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 md:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${style.headerSurface} ${className}`}
    >
      <div className="flex items-start gap-3.5 min-w-0">
        {icon && (
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-lg ${style.iconBox}`}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border mb-1.5 ${style.eyebrowPill}`}
            >
              {eyebrow}
            </span>
          )}
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-snug">
            {title}
          </h1>
          {description && (
            <p className="text-xs sm:text-sm text-slate-600 font-medium mt-1 leading-relaxed">
              {description}
            </p>
          )}
        </div>
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
};
