import React from 'react';
import { SubscriptionBadgeState } from '../../utils/subscriptionStatus';

interface SubscriptionStatusIconProps {
  state: SubscriptionBadgeState;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-[18px] h-[18px]',
  lg: 'w-5 h-5',
};

/**
 * Renders the canonical Counter365 monochrome subscription status badge:
 * - 'active': Solid black scalloped verification seal with crisp white checkmark
 * - 'inactive': White circle with dark border and black cross
 * - 'never': Returns null (no icon required)
 */
export const SubscriptionStatusIcon: React.FC<SubscriptionStatusIconProps> = ({
  state,
  size = 'sm',
  className = '',
}) => {
  if (state === 'never') return null;

  const sizeClass = SIZE_MAP[size] || SIZE_MAP.sm;

  if (state === 'active') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 align-middle ${className}`}
        title="Active Subscription"
        aria-label="Active Subscription"
      >
        <svg
          viewBox="0 0 24 24"
          className={sizeClass}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12 1.75L14.47 3.45L17.46 3.16L18.67 5.91L21.37 7.21L20.99 10.18L22.5 12.78L20.73 15.19L20.89 18.18L18.08 19.27L16.67 21.92L13.71 21.41L11.04 22.8L8.71 20.93L5.72 20.96L4.75 18.12L2.17 16.59L2.81 13.66L1.54 10.94L3.51 8.7L3.61 5.7L6.5 4.86L8.14 2.34L11.04 3.12L12 1.75Z"
            fill="#0A0A0A"
          />
          <path
            d="M8.5 12.4L10.8 14.7L15.7 9.6"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 align-middle ${className}`}
      title="Inactive / Expired Subscription"
      aria-label="Inactive Subscription"
    >
      <svg
        viewBox="0 0 24 24"
        className={sizeClass}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="12" cy="12" r="9.75" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="1.75" />
        <path
          d="M8.75 8.75L15.25 15.25M15.25 8.75L8.75 15.25"
          stroke="#0A0A0A"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
};

/**
 * Compact inline legend explaining Active Sub, Inactive Sub, and Non-Sub icons.
 */
export const SubscriptionBadgeLegend: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`inline-flex items-center gap-3 text-[11px] text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1 flex-wrap ${className}`}
  >
    <span className="inline-flex items-center gap-1 font-medium">
      <SubscriptionStatusIcon state="active" size="xs" />
      <span>Active Sub</span>
    </span>
    <span className="inline-flex items-center gap-1 font-medium">
      <SubscriptionStatusIcon state="inactive" size="xs" />
      <span>Inactive Sub</span>
    </span>
    <span className="inline-flex items-center gap-1 text-neutral-500">
      <span className="w-1.5 h-1.5 rounded-full bg-neutral-400" />
      <span>Never Subscribed (No icon)</span>
    </span>
  </div>
);
