'use client';

import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { SortDir, TableSortState } from '../../utils/tableSort';

interface SortableThProps<K extends string = string> {
  label: React.ReactNode;
  sortKey: K;
  sort: TableSortState<K> | null;
  onSort: (key: K, defaultDir?: SortDir) => void;
  defaultDir?: SortDir;
  align?: 'left' | 'center' | 'right';
  className?: string;
  title?: string;
}

export function SortableTh<K extends string = string>({
  label,
  sortKey,
  sort,
  onSort,
  defaultDir = 'desc',
  align = 'left',
  className = '',
  title,
}: SortableThProps<K>) {
  const isActive = sort?.key === sortKey;
  const justifyClass =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
      ? 'justify-center'
      : 'justify-start';
  const textAlignClass =
    align === 'right'
      ? 'text-right'
      : align === 'center'
      ? 'text-center'
      : 'text-left';

  return (
    <th
      onClick={() => onSort(sortKey, defaultDir)}
      title={title || `Sort by ${typeof label === 'string' ? label : sortKey}`}
      className={`cursor-pointer select-none transition-colors hover:text-slate-900 ${textAlignClass} ${
        isActive ? 'text-slate-900' : ''
      } ${className}`}
    >
      <span className={`inline-flex items-center gap-1 ${justifyClass}`}>
        <span>{label}</span>
        {isActive ? (
          sort?.dir === 'asc' ? (
            <ArrowUp className="w-3 h-3 text-[#EA580C] shrink-0" />
          ) : (
            <ArrowDown className="w-3 h-3 text-[#EA580C] shrink-0" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 text-slate-400/80 shrink-0" />
        )}
      </span>
    </th>
  );
}
