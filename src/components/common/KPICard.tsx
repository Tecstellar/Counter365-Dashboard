import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { KPICardProps } from '../../types/dashboard';

export const KPICard: React.FC<KPICardProps> = ({
  title,
  value,
  subtitle,
  change,
  changeType = 'neutral',
  isDateFilterable = true,
  isUnavailable = false,
  unavailableReason,
  icon: Icon,
  onClick,
  size = 'default',
}) => {
  const isXs = size === 'xs';
  const isSm = size === 'sm' || isXs;

  return (
    <div
      onClick={onClick}
      className={`crm-panel p-4 transition-all ${
        onClick
          ? 'cursor-pointer hover:border-[#EA580C]/50 hover:shadow-sm hover:-translate-y-px'
          : ''
      }`}
    >
      {/* Top row: Label */}
      <div className={`flex items-center justify-between gap-1.5 ${isXs ? 'mb-0.5' : isSm ? 'mb-1' : 'mb-1.5'}`}>
        <span
          className={`${
            isXs ? 'text-[10px]' : isSm ? 'text-[10.5px]' : 'text-[11px]'
          } font-bold uppercase tracking-wider text-slate-500 truncate`}
        >
          {title}
        </span>
        {Icon && <Icon className="w-4 h-4 text-[#EA580C] shrink-0" />}
      </div>

      {/* Main Metric Value */}
      <div className="my-0.5">
        {isUnavailable ? (
          <div className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded inline-block">
            Unavailable
          </div>
        ) : (
          <div
            className={`${
              isXs
                ? 'text-base sm:text-[17px]'
                : isSm
                ? 'text-lg sm:text-xl'
                : 'text-2xl sm:text-[26px]'
            } font-bold tracking-tight text-slate-900 tabular-nums leading-tight`}
          >
            {value}
          </div>
        )}
      </div>

      {/* Footer: Subtitle and Trend */}
      <div className={`${isXs ? 'mt-0.5' : isSm ? 'mt-1' : 'mt-1.5'} flex items-center justify-between gap-1.5 text-xs`}>
        {isUnavailable ? (
          <span className="text-slate-400 text-[10.5px]">
            {unavailableReason || 'Source unavailable'}
          </span>
        ) : (
          <>
            <span className={`text-slate-500 ${isXs ? 'text-[10.5px]' : 'text-[11px]'} truncate font-normal`}>
              {subtitle || (isDateFilterable ? 'Filtered period' : 'All-time')}
            </span>

            {change && (
              <div
                className={`inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums shrink-0 ${
                  changeType === 'positive'
                    ? 'text-emerald-600'
                    : changeType === 'negative'
                    ? 'text-rose-600'
                    : 'text-slate-500'
                }`}
              >
                {changeType === 'positive' && <TrendingUp className="w-3 h-3 stroke-[2]" />}
                {changeType === 'negative' && <TrendingDown className="w-3 h-3 stroke-[2]" />}
                {changeType === 'neutral' && <Minus className="w-3 h-3 stroke-[2]" />}
                <span>{change}</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
