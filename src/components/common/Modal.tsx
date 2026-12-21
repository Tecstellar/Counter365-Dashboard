'use client';

import React from 'react';
import { Modal as AntModal } from 'antd';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = '2xl',
}) => {
  const widthPx = {
    sm: 400,
    md: 480,
    lg: 580,
    xl: 680,
    '2xl': 760,
    '4xl': 960,
  }[maxWidth];

  return (
    <AntModal
      open={isOpen}
      onCancel={onClose}
      footer={null}
      centered
      width={widthPx}
      destroyOnHidden
      title={
        <div>
          <div className="text-base font-bold text-neutral-900 leading-snug">{title}</div>
          {subtitle ? <div className="text-xs font-normal text-neutral-500 mt-0.5">{subtitle}</div> : null}
        </div>
      }
      styles={{
        body: { maxHeight: '75vh', overflowY: 'auto', paddingTop: 12 },
      }}
    >
      {children}
    </AntModal>
  );
};
