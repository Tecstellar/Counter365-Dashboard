'use client';

import React from 'react';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { App as AntdApp, ConfigProvider } from 'antd';

export function AntdThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <AntdRegistry>
      <ConfigProvider
        theme={{
          token: {
            colorPrimary: '#EA580C',
            colorLink: '#EA580C',
            colorLinkHover: '#C2410C',
            colorSuccess: '#059669',
            colorWarning: '#D97706',
            colorError: '#DC2626',
            colorInfo: '#0284C7',
            colorTextBase: '#0F172A',
            colorTextSecondary: '#475569',
            colorBgContainer: '#FFFFFF',
            colorBgLayout: '#F1F5F9',
            colorBorder: '#E2E8F0',
            colorBorderSecondary: '#F1F5F9',
            borderRadius: 8,
            borderRadiusLG: 12,
            borderRadiusSM: 6,
            fontFamily:
              "'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
            fontSize: 13,
            controlHeight: 34,
          },
          components: {
            Table: {
              headerBg: '#F8FAFC',
              headerColor: '#475569',
              headerSortActiveBg: '#F1F5F9',
              headerSortHoverBg: '#F1F5F9',
              rowHoverBg: '#FFF7ED',
              borderColor: '#E2E8F0',
              cellPaddingBlockSM: 9,
              cellPaddingInlineSM: 12,
              cellFontSizeSM: 12,
            },
            Card: {
              borderRadiusLG: 12,
              paddingLG: 16,
            },
            Modal: {
              borderRadiusLG: 14,
            },
            Tabs: {
              itemSelectedColor: '#EA580C',
              inkBarColor: '#EA580C',
              itemHoverColor: '#C2410C',
              cardBg: '#F8FAFC',
            },
            Tag: {
              borderRadiusSM: 999,
            },
            Button: {
              borderRadius: 8,
              fontWeight: 600,
            },
            Select: {
              borderRadius: 8,
            },
            Input: {
              borderRadius: 8,
            },
          },
        }}
      >
        <AntdApp>{children}</AntdApp>
      </ConfigProvider>
    </AntdRegistry>
  );
}
