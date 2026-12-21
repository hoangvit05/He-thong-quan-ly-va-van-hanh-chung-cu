import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({ children, className = '', ...props }) => {
  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden transition-all ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export const CardHeader: React.FC<CardProps> = ({ children, className = '', ...props }) => {
  const hasFlexRow = /\bflex-row\b/.test(className);
  const baseLayout = hasFlexRow ? 'flex' : 'flex flex-col space-y-1.5';
  const hasPadding = /(?:^|\s)p-\S/.test(className);
  const basePadding = hasPadding ? '' : 'p-5 md:p-6';
  return (
    <div className={`${basePadding} border-b border-slate-100 ${baseLayout} ${className}`} {...props}>
      {children}
    </div>
  );
};

export const CardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({
  children,
  className = '',
  ...props
}) => {
  const hasTextSize = /\b(?:sm:|md:|lg:|xl:)?text-(?:xs|sm|base|lg|xl|[2-9]xl)\b/.test(className);
  const hasTextColor = /\btext-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/.test(className);
  const baseSize = hasTextSize ? '' : 'text-base md:text-lg';
  const baseColor = hasTextColor ? '' : 'text-slate-900';
  return (
    <h3 className={`${baseSize} font-bold ${baseColor} tracking-tight ${className}`} {...props}>
      {children}
    </h3>
  );
};

export const CardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({
  children,
  className = '',
  ...props
}) => {
  return (
    <p className={`text-xs md:text-sm text-slate-500 font-normal leading-relaxed ${className}`} {...props}>
      {children}
    </p>
  );
};

export const CardContent: React.FC<CardProps> = ({ children, className = '', ...props }) => {
  const hasPadding = /(?:^|\s)p-\S/.test(className);
  const basePadding = hasPadding ? '' : 'p-5 md:p-6';
  return (
    <div className={`${basePadding} ${className}`} {...props}>
      {children}
    </div>
  );
};

export const CardFooter: React.FC<CardProps> = ({ children, className = '', ...props }) => {
  return (
    <div className={`p-4 md:p-5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3 ${className}`} {...props}>
      {children}
    </div>
  );
};
