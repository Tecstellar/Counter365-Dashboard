'use client';

import React from 'react';

interface StatusBadgeProps {
  status: string | null | undefined;
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'sm' }) => {
  if (!status) {
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border border-neutral-200 bg-neutral-50 text-neutral-500 font-semibold ${
          size === 'sm' ? 'text-[11px]' : 'text-xs'
        }`}
      >
        Unknown
      </span>
    );
  }

  const normalized = status.toLowerCase().trim();

  let pillClass = 'border-neutral-200 bg-neutral-50 text-neutral-700';
  if (
    ['active', 'completed', 'paid', 'resolved', 'processed', 'done', 'confirmed', 'live', 'successful', 'pro', 'premium', 'subscriber', 'vip'].includes(
      normalized
    )
  ) {
    pillClass = 'border-neutral-950 bg-neutral-950 text-white';
  } else if (['pending', 'in_progress', 'open', 'not confirmed', 'trial', 'trialing', 'warning', 'broadcast', 'featured'].includes(normalized)) {
    pillClass = 'border-neutral-300 bg-neutral-100 text-neutral-800';
  } else if (['cancelled', 'closed', 'expired', 'failed', 'deleted', 'suspended', 'churned', 'refunded'].includes(normalized)) {
    pillClass = 'border-neutral-400 bg-white text-neutral-700 border-dashed';
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border capitalize font-semibold ${pillClass} ${
        size === 'sm' ? 'text-[11px]' : 'text-xs'
      }`}
    >
      {status}
    </span>
  );
};
