import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { Lead } from "@shared/types";
import type { LeadInput } from "@shared/validation/leads";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api";
import { refreshAfterChange } from "@/lib/resource";
import { LEADS } from "./lead-dialogs";

/** Toàn bộ trường của một lead, để PUT lại khi sửa nhanh một ô (server yêu cầu đủ trường). */
type LeadPatch = Partial<Pick<LeadInput, "name" | "phone" | "address" | "note" | "picEmployeeId" | "potential" | "startDate" | "tier" | "source">>;
const leadBody = (lead: Lead) => ({
  name: lead.name,
  phone: lead.phone,
  address: lead.address,
  note: lead.note,
  picEmployeeId: lead.picEmployeeId,
  potential: lead.potential,
  startDate: lead.startDate ?? "",
  tier: lead.tier,
  source: lead.source,
});

/** Lưu một ô sửa nhanh: ghép trường vừa đổi vào toàn bộ dữ liệu lead rồi PUT. */
export function useLeadInlineSave() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ id, body }: { id: number; body: unknown }) => apiRequest<Lead>(`${LEADS.path}/${id}`, { method: "PUT", body }),
    onSuccess: () => refreshAfterChange(client, LEADS.key, "customers"),
  });
  return async (lead: Lead, patch: LeadPatch) => {
    try {
      await mutation.mutateAsync({ id: lead.id, body: { ...leadBody(lead), ...patch } });
      toast.success("Đã lưu");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không lưu được");
      throw error;
    }
  };
}

/** Khung chung: chặn mở chi tiết khi bấm vào ô sửa nhanh, và nút bút chì mờ hiện khi rê chuột. */
function Cell({ children }: { children: ReactNode }) {
  return (
    <div className="group/inline" onClick={(event) => event.stopPropagation()}>
      {children}
    </div>
  );
}

const EditHint = () => <Pencil className="ml-1 inline size-3 opacity-0 transition-opacity group-hover/inline:opacity-50" aria-hidden />;

/** Sửa nhanh một ô chọn (hạng, tiềm năng, PIC, nguồn): bấm để mở, đổi là lưu luôn. */
export function InlineSelect({
  value,
  options,
  placeholder,
  disabled,
  onSave,
  children,
}: {
  value: string;
  options: { value: string; label: string }[];
  placeholder?: string;
  disabled?: boolean;
  onSave: (value: string) => Promise<void>;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  if (disabled) return <>{children}</>;
  if (!editing) {
    return (
      <Cell>
        <button type="button" className="rounded px-1 py-0.5 text-left hover:bg-muted" onClick={() => setEditing(true)} aria-label="Sửa nhanh">
          {children}
          <EditHint />
        </button>
      </Cell>
    );
  }
  return (
    <Cell>
      <select
        ref={ref}
        disabled={saving}
        className="h-8 w-full rounded-md border bg-background px-1 text-sm"
        value={value}
        onChange={async (event) => {
          const next = event.target.value;
          if (next === value) return setEditing(false);
          setSaving(true);
          try {
            await onSave(next);
            setEditing(false);
          } finally {
            setSaving(false);
          }
        }}
        onBlur={() => !saving && setEditing(false)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Cell>
  );
}

/** Sửa nhanh một ô chữ (ghi chú): bấm để mở ô nhập; Enter / rời ô để lưu, Esc để hủy. */
export function InlineText({
  value,
  placeholder,
  onSave,
  children,
}: {
  value: string;
  placeholder?: string;
  onSave: (value: string) => Promise<void>;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  const start = () => {
    setDraft(value);
    setEditing(true);
  };
  const commit = async () => {
    const next = draft.trim();
    if (next === (value ?? "")) return setEditing(false);
    setSaving(true);
    try {
      await onSave(next);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <Cell>
        <button type="button" className="w-full rounded px-1 py-0.5 text-left hover:bg-muted" onClick={start} aria-label="Sửa nhanh">
          {children}
          <EditHint />
        </button>
      </Cell>
    );
  }
  return (
    <Cell>
      <Input
        autoFocus
        disabled={saving}
        className="h-8 text-sm"
        placeholder={placeholder}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void commit();
          } else if (event.key === "Escape") {
            setEditing(false);
          }
        }}
      />
    </Cell>
  );
}

/** Sửa nhanh ngày bắt đầu chăm sóc (ô ngày của trình duyệt); xoá trống = chưa liên hệ. */
export function InlineDate({ value, onSave, children }: { value: string | null; onSave: (value: string) => Promise<void>; children: ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  if (!editing) {
    return (
      <Cell>
        <button type="button" className="rounded px-1 py-0.5 text-left hover:bg-muted" onClick={() => setEditing(true)} aria-label="Sửa nhanh ngày">
          {children}
          <EditHint />
        </button>
      </Cell>
    );
  }
  return (
    <Cell>
      <div className="flex items-center gap-1">
        <input
          ref={ref}
          type="date"
          disabled={saving}
          className="h-8 rounded-md border bg-background px-1 text-sm"
          value={value ?? ""}
          onChange={async (event) => {
            const next = event.target.value;
            if (next === (value ?? "")) return setEditing(false);
            setSaving(true);
            try {
              await onSave(next);
              setEditing(false);
            } finally {
              setSaving(false);
            }
          }}
        />
        <button type="button" className="rounded p-1 hover:bg-muted" aria-label="Đóng" onClick={() => setEditing(false)}>
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
    </Cell>
  );

}
