import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { DAY_STATUS_INFO, vnTime } from "@shared/attendance";
import { formatDate } from "@shared/format";
import {
  attendanceRecordSchema,
  type AttendanceRecordFormValues,
  type AttendanceRecordInput,
} from "@shared/validation/attendance";
import { AppDialog, ConfirmDialog, DetailGrid, FormDialog } from "@/components/common/dialogs";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { applyServerErrors } from "@/lib/form-errors";
import type { CellTarget } from "./timesheet-table";
import { useDeleteAttendance, useSaveAttendance } from "./use-attendance";

const SOURCE_LABEL = { self: "Nhân viên tự chấm", admin: "Admin nhập tay / đã sửa" } as const;

/** Xem một ngày chấm công (mọi vai trò). */
export function RecordDetailDialog({ target, onClose }: { target: CellTarget; onClose: () => void }) {
  const { row, day, record } = target;
  return (
    <AppDialog open onClose={onClose} size="md" title={`${row.fullName} · ${formatDate(day)}`}>
      {record && (
        <DetailGrid
          items={[
            ["Giờ vào", vnTime(record.checkInAt)],
            ["Giờ ra", record.checkOutAt ? vnTime(record.checkOutAt) : "Chưa chấm ra"],
            ["Công", DAY_STATUS_INFO[record.status].label],
            ["Nguồn", SOURCE_LABEL[record.source]],
            ["Ghi chú", record.note],
          ]}
        />
      )}
    </AppDialog>
  );
}

/** Admin nhập tay / sửa giờ Vào, Ra (giờ Việt Nam) kèm lý do; xoá cả ngày nếu nhập nhầm. */
export function RecordEditDialog({ target, onClose }: { target: CellTarget; onClose: () => void }) {
  const { row, day, record } = target;
  const save = useSaveAttendance();
  const remove = useDeleteAttendance();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const form = useForm<AttendanceRecordFormValues, unknown, AttendanceRecordInput>({
    resolver: zodResolver(attendanceRecordSchema),
    defaultValues: {
      employeeId: row.employeeId,
      workDate: day,
      checkIn: record ? vnTime(record.checkInAt) : "08:00",
      checkOut: record?.checkOutAt ? vnTime(record.checkOutAt) : record ? "" : "17:00",
      note: "",
    },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    save.mutate(values, {
      onSuccess: () => {
        toast.success("Đã lưu chấm công");
        onClose();
      },
      onError: (error) => setFormError(applyServerErrors(error, form.setError)),
    });
  });

  return (
    <>
      <FormDialog
        open
        onClose={onClose}
        size="md"
        title={`${record ? "Sửa" : "Nhập tay"} chấm công · ${formatDate(day)}`}
        description={`${row.fullName} (${row.code})${record?.note ? ` · Ghi chú cũ: ${record.note}` : ""}`}
        error={formError}
        pending={save.isPending}
        onSubmit={onSubmit}
        actions={
          <>
            {record && (
              <Button type="button" variant="destructive" onClick={() => setConfirmDelete(true)}>
                Xoá ngày này
              </Button>
            )}
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Đang lưu…" : "Lưu"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          <FormField label="Giờ vào" type="time" error={errors.checkIn} {...form.register("checkIn")} />
          <FormField label="Giờ ra" type="time" hint="Để trống nếu chưa ra" error={errors.checkOut} {...form.register("checkOut")} />
        </div>
        <FormField label="Lý do" placeholder="Vd: quên bấm ra, đi công tác" error={errors.note} {...form.register("note")} />
      </FormDialog>
      {record && (
        <ConfirmDialog
          open={confirmDelete}
          title="Xoá ngày chấm công?"
          description={`Xoá chấm công ngày ${formatDate(day)} của ${row.fullName}. Ngày này sẽ thành không có công.`}
          successMessage="Đã xoá ngày chấm công"
          onConfirm={() => remove.mutateAsync(record.id).then(onClose)}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
