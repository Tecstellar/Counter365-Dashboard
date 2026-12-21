'use client';

import React, { useState, useMemo } from 'react';
import { Input, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Search } from 'lucide-react';
import { EmptyState } from './EmptyState';

export interface Column<T> {
  key: string;
  header: string;
  render?: (item: T) => React.ReactNode;
  sortable?: boolean;
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  searchPlaceholder?: string;
  searchFields?: (keyof T)[];
  defaultSortField?: string;
  defaultSortOrder?: 'asc' | 'desc';
  pageSize?: number;
  onRowClick?: (item: T) => void;
  actions?: React.ReactNode;
}

export function DataTable<T extends Record<string, any>>({
  columns,
  data,
  loading = false,
  emptyTitle = 'No records found',
  emptyDescription = 'No data currently exists for this view.',
  searchPlaceholder = 'Search records...',
  searchFields,
  defaultSortField,
  defaultSortOrder = 'desc',
  pageSize = 10,
  onRowClick,
  actions,
}: DataTableProps<T>) {
  const [searchTerm, setSearchTerm] = useState('');

  // Search filtering
  const filteredData = useMemo(() => {
    if (!searchTerm.trim()) return data;
    const term = searchTerm.toLowerCase().trim();

    return data.filter((item) => {
      if (searchFields && searchFields.length > 0) {
        return searchFields.some((field) => {
          const val = item[field];
          if (val === null || val === undefined) return false;
          return String(val).toLowerCase().includes(term);
        });
      }
      return Object.values(item).some((val) => {
        if (val === null || val === undefined) return false;
        if (typeof val === 'object') return false;
        return String(val).toLowerCase().includes(term);
      });
    });
  }, [data, searchTerm, searchFields]);

  const antColumns: ColumnsType<T> = useMemo(
    () =>
      columns.map((col) => {
        const isSortable = col.sortable !== false;
        return {
          title: col.header,
          dataIndex: col.key,
          key: col.key,
          className: col.className,
          defaultSortOrder:
            defaultSortField === col.key
              ? defaultSortOrder === 'asc'
                ? 'ascend'
                : 'descend'
              : undefined,
          sorter: isSortable
            ? (a: T, b: T) => {
                const aVal = a[col.key];
                const bVal = b[col.key];
                if (aVal === null || aVal === undefined) return -1;
                if (bVal === null || bVal === undefined) return 1;
                if (typeof aVal === 'number' && typeof bVal === 'number') return aVal - bVal;
                const aStr = String(aVal);
                const bStr = String(bVal);
                const aDate = Date.parse(aStr);
                const bDate = Date.parse(bStr);
                if (!isNaN(aDate) && !isNaN(bDate)) return aDate - bDate;
                return aStr.localeCompare(bStr);
              }
            : undefined,
          render: (_: any, record: T) =>
            col.render
              ? col.render(record)
              : record[col.key] !== undefined && record[col.key] !== null
              ? String(record[col.key])
              : '—',
        };
      }),
    [columns, defaultSortField, defaultSortOrder]
  );

  return (
    <div className="crm-panel overflow-hidden flex flex-col">
      {/* Top Search & Actions Toolbar */}
      <div className="px-4 py-3 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
        <div className="flex-1 max-w-sm">
          <Input
            size="small"
            allowClear
            prefix={<Search className="w-3.5 h-3.5 text-neutral-400" />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={searchPlaceholder}
          />
        </div>

        {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
      </div>

      {/* Ant Design Table */}
      <div className="crm-ant-table overflow-x-auto flex-1">
        <Table<T>
          size="small"
          columns={antColumns}
          dataSource={filteredData}
          loading={loading}
          rowKey={(record, idx) => String(record.id ?? idx)}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText: <EmptyState title={emptyTitle} description={emptyDescription} />,
          }}
          pagination={{
            defaultPageSize: pageSize,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (total, range) =>
              `Showing ${range[0]}–${range[1]} of ${total} records`,
          }}
          onRow={(record) => ({
            onClick: () => onRowClick?.(record),
            className: onRowClick ? 'cursor-pointer' : undefined,
          })}
        />
      </div>
    </div>
  );
}
