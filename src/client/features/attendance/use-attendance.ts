import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AttendanceAction } from "@shared/attendance";
import type { AttendanceRecord, AttendanceToday, Timesheet } from "@shared/types";
import type { AttendanceRecordInput } from "@shared/validation/attendance";
import { apiRequest } from "@/lib/api";

export const ATTENDANCE_KEY = "attendance";

export function useAttendanceToday() {
  return useQuery({
    queryKey: [ATTENDANCE_KEY, "today"],
    queryFn: () => apiRequest<AttendanceToday>("/attendance/today"),
    refetchOnWindowFocus: true,
  });
}

export function useTimesheet(month: string) {
  return useQuery({
    queryKey: [ATTENDANCE_KEY, "timesheet", month],
    queryFn: () => apiRequest<Timesheet>(`/attendance/timesheet?month=${month}`),
  });
}

/** Mọi thay đổi chấm công làm mới cả thẻ Hôm nay và bảng công. */
function useAttendanceMutation<T, R>(mutationFn: (input: T) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => client.invalidateQueries({ queryKey: [ATTENDANCE_KEY] }) });
}

export const usePunch = () =>
  useAttendanceMutation((action: AttendanceAction) =>
    apiRequest<AttendanceToday>(`/attendance/${action === "check_in" ? "check-in" : "check-out"}`, { method: "POST" }),
  );

export const useSaveAttendance = () =>
  useAttendanceMutation((body: AttendanceRecordInput) => apiRequest<AttendanceRecord>("/attendance/records", { method: "PUT", body }));

export const useDeleteAttendance = () =>
  useAttendanceMutation((id: number) => apiRequest<null>(`/attendance/records/${id}`, { method: "DELETE" }));
