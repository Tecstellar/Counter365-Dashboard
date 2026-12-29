import React from 'react';
import { Download } from 'lucide-react';
import { exportToCSV } from '../../utils/formatters';
import { useAuth } from '../../context/AuthContext';

interface ExportButtonProps<T extends Record<string, any>> {
  data: T[];
  filename: string;
  columns?: { key: keyof T; label: string }[];
  label?: string;
  disabled?: boolean;
}

export const ExportButton = <T extends Record<string, any>>({
  data,
  filename,
  columns,
  label = 'Export CSV',
  disabled = false,
}: ExportButtonProps<T>) => {
  const { isAdminOrSuperAdmin } = useAuth();

  if (!isAdminOrSuperAdmin) return null;

  const handleExport = () => {
    if (!isAdminOrSuperAdmin) return;
    exportToCSV(data, filename, columns);
  };

  return (
    <button
      onClick={handleExport}
      disabled={disabled || data.length === 0}
      title={data.length === 0 ? 'No records to export' : `Export ${data.length} real record(s) to CSV`}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-neutral-300 bg-white text-neutral-950 shadow-2xs transition-all cursor-pointer ${
        disabled || data.length === 0
          ? 'opacity-40 cursor-not-allowed'
          : 'hover:border-neutral-950 hover:bg-neutral-100 text-neutral-950'
      }`}
    >
      <Download className="w-3.5 h-3.5 text-neutral-950" />
      <span className="font-bold text-neutral-950">{label}</span>
      {data.length > 0 && (
        <span className="ml-1 px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-neutral-950 text-white shadow-2xs">
          {data.length}
        </span>
      )}
    </button>
  );
};
