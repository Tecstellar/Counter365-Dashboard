'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Pencil, Plus, X } from 'lucide-react';

interface InlineAdSpendCellProps {
  dateKey: string;
  amount: number;
  isSaving?: boolean;
  onSave: (dateKey: string, nextAmount: number) => Promise<void> | void;
}

export function InlineAdSpendCell({
  dateKey,
  amount,
  isSaving = false,
  onSave,
}: InlineAdSpendCellProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<string>('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const startEditing = () => {
    if (isSaving) return;
    setDraft(amount > 0 ? String(amount) : '');
    setIsEditing(true);
  };

  const cancelEditing = () => {
    if (isSaving) return;
    setIsEditing(false);
    setDraft('');
  };

  const handleConfirmSave = async () => {
    if (isSaving) return;
    const trimmed = draft.trim();
    const parsed = trimmed === '' ? 0 : Math.max(0, Number(trimmed));
    const safeAmount = Number.isFinite(parsed) ? parsed : 0;
    await onSave(dateKey, safeAmount);
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <div className="relative flex items-center">
          <span className="absolute left-2.5 text-[11px] font-semibold text-neutral-500 pointer-events-none">
            ₹
          </span>
          <input
            ref={inputRef}
            type="number"
            min="0"
            step="any"
            disabled={isSaving}
            placeholder="0"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleConfirmSave();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelEditing();
              }
            }}
            aria-label={`Spend amount for ${dateKey}`}
            className="w-28 pl-6 pr-2 py-1 text-xs rounded-lg border border-[#0A0A0A] bg-white text-[#0A0A0A] tabular-nums focus:outline-none"
          />
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={() => void handleConfirmSave()}
          title="Save amount"
          aria-label="Save spend amount"
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] text-white transition-colors cursor-pointer disabled:opacity-60"
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          disabled={isSaving}
          onClick={cancelEditing}
          title="Cancel"
          aria-label="Cancel editing spend amount"
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:text-[#0A0A0A] hover:border-neutral-400 transition-colors cursor-pointer disabled:opacity-60"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (amount > 0) {
    return (
      <div className="inline-flex items-center gap-2">
        <span className="text-xs font-bold text-[#0A0A0A] tabular-nums">
          ₹{amount.toLocaleString('en-IN')}
        </span>

        <button
          type="button"
          disabled={isSaving}
          onClick={startEditing}
          title="Edit amount"
          aria-label={`Edit spend amount for ${dateKey}`}
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:text-[#0A0A0A] hover:border-[#0A0A0A] hover:bg-neutral-50 transition-colors cursor-pointer disabled:opacity-60"
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Pencil className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={isSaving}
      onClick={startEditing}
      title="Click to enter spend amount"
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-300 bg-white text-[#0A0A0A] text-xs font-semibold hover:border-[#0A0A0A] hover:bg-neutral-50 transition-colors cursor-pointer tabular-nums disabled:opacity-60"
    >
      {isSaving ? (
        <Loader2 className="w-3 h-3 animate-spin" />
      ) : (
        <Plus className="w-3 h-3 text-neutral-600" />
      )}
      <span>Enter amount</span>
    </button>
  );
}
