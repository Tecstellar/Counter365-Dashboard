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
            colorPrimary: '#0A0A0A',
            colorLink: '#0A0A0A',
            colorLinkHover: '#404040',
            colorSuccess: '#0A0A0A',
            colorWarning: '#525252',
            colorError: '#262626',
            colorInfo: '#404040',
            colorTextBase: '#0A0A0A',
            colorTextSecondary: '#525252',
            colorBgContainer: '#FFFFFF',
            colorBgLayout: '#FAFAFA',
            colorBorder: '#E5E5E5',
            colorBorderSecondary: '#F5F5F5',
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
              headerBg: '#FAFAFA',
              headerColor: '#525252',
              headerSortActiveBg: '#F5F5F5',
              headerSortHoverBg: '#F5F5F5',
              rowHoverBg: '#F5F5F5',
              borderColor: '#E5E5E5',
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
              itemSelectedColor: '#0A0A0A',
              inkBarColor: '#0A0A0A',
              itemHoverColor: '#404040',
              cardBg: '#FAFAFA',
            },
            Tag: {
              borderRadiusSM: 999,
              defaultBg: '#F5F5F5',
              defaultColor: '#0A0A0A',
            },
            Button: {
              borderRadius: 8,
              fontWeight: 600,
              primaryShadow: 'none',
            },
            Select: {
              borderRadius: 8,
              optionSelectedBg: '#F5F5F5',
            },
            Input: {
              borderRadius: 8,
              activeBorderColor: '#0A0A0A',
              hoverBorderColor: '#525252',
            },
            Checkbox: {
              colorPrimary: '#0A0A0A',
            },
          },
        }}
      >
        <AntdApp>{children}</AntdApp>
      </ConfigProvider>
    </AntdRegistry>
  );
}
