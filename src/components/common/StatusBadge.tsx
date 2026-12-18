'use client';

import React from 'react';
import { Tag } from 'antd';

interface StatusBadgeProps {
  status: string | null | undefined;
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'sm' }) => {
  if (!status) {
    return (
      <Tag style={{ margin: 0, fontSize: size === 'sm' ? 11 : 12, fontWeight: 600 }}>
        Unknown
      </Tag>
    );
  }

  const normalized = status.toLowerCase().trim();

  let color: string = 'default';
  if (['active', 'completed', 'paid', 'resolved', 'processed', 'done', 'confirmed', 'live', 'successful'].includes(normalized)) {
    color = 'green';
  } else if (['pending', 'in_progress', 'open', 'not confirmed', 'trial', 'trialing', 'warning'].includes(normalized)) {
    color = 'gold';
  } else if (['cancelled', 'closed', 'expired', 'failed', 'deleted', 'suspended', 'churned', 'refunded'].includes(normalized)) {
    color = 'red';
  } else if (['pro', 'premium', 'subscriber', 'vip', 'broadcast', 'featured'].includes(normalized)) {
    color = 'orange';
  }

  return (
    <Tag
      color={color}
      className="capitalize"
      style={{
        margin: 0,
        fontSize: size === 'sm' ? 11 : 12,
        fontWeight: 600,
        borderRadius: 999,
      }}
    >
      {status}
    </Tag>
  );
};
