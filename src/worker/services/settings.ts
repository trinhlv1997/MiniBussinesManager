import { eq } from "drizzle-orm";
import { DEFAULT_SCHEDULE, type Holiday } from "@shared/attendance";
import { DEFAULT_LEAD_FOLLOW_UP_DAYS } from "@shared/leads";
import type { CompanySettings } from "@shared/types";
import type { SettingsInput } from "@shared/validation/reports";
import type { Db } from "../../db/client";
import type { Actor } from "../env";
import { companySettings } from "../../db/schema";
import { auditQuery, runBatch } from "../lib/db";

const SETTINGS_ID = 1;

const columns = {
  companyName: companySettings.companyName,
  logo: companySettings.logo,
  address: companySettings.address,
  phone: companySettings.phone,
  email: companySettings.email,
  taxCode: companySettings.taxCode,
  appName: companySettings.appName,
  dateFormat: companySettings.dateFormat,
  currency: companySettings.currency,
  timezone: companySettings.timezone,
  vatRate: companySettings.vatRate,
  vatDefault: companySettings.vatDefault,
  leadFollowUpDays: companySettings.leadFollowUpDays,
  attendanceEnabled: companySettings.attendanceEnabled,
  officeIps: companySettings.officeIps,
  workMorningStart: companySettings.workMorningStart,
  workMorningEnd: companySettings.workMorningEnd,
  workAfternoonStart: companySettings.workAfternoonStart,
  workAfternoonEnd: companySettings.workAfternoonEnd,
  attendanceWindowMinutes: companySettings.attendanceWindowMinutes,
  holidays: companySettings.holidays,
  workMonthStartDay: companySettings.workMonthStartDay,
};

const DEFAULTS: CompanySettings = {
  companyName: "Công ty của tôi",
  logo: null,
  address: null,
  phone: null,
  email: null,
  taxCode: null,
  appName: "Mini Business Manager",
  dateFormat: "DD/MM/YYYY",
  currency: "VND",
  timezone: "Asia/Ho_Chi_Minh",
  vatRate: 8,
  vatDefault: false,
  leadFollowUpDays: DEFAULT_LEAD_FOLLOW_UP_DAYS,
  attendanceEnabled: false,
  officeIps: [],
  workMorningStart: DEFAULT_SCHEDULE.morningStart,
  workMorningEnd: DEFAULT_SCHEDULE.morningEnd,
  workAfternoonStart: DEFAULT_SCHEDULE.afternoonStart,
  workAfternoonEnd: DEFAULT_SCHEDULE.afternoonEnd,
  attendanceWindowMinutes: DEFAULT_SCHEDULE.windowMinutes,
  holidays: [],
  workMonthStartDay: DEFAULT_SCHEDULE.monthStartDay,
};

/** IP lưu mỗi dòng một cái trong một cột text. */
const splitIps = (text: string) => text.split("\n").filter(Boolean);

/** Ngày nghỉ lưu dạng JSON; dữ liệu hỏng thì coi như chưa có ngày nghỉ. */
export function parseHolidays(text: string): Holiday[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? (value as Holiday[]) : [];
  } catch {
    return [];
  }
}

export async function getSettings(db: Db): Promise<CompanySettings> {
  const [row] = await db
    .select(columns)
    .from(companySettings)
    .where(eq(companySettings.id, SETTINGS_ID))
    .limit(1);
  return row ? { ...row, officeIps: splitIps(row.officeIps), holidays: parseHolidays(row.holidays) } : DEFAULTS;
}

export async function saveSettings(db: Db, actor: Actor, { officeIps, holidays, ...rest }: SettingsInput) {
  const values = { ...rest, officeIps: [...new Set(officeIps)].join("\n"), holidays: JSON.stringify(holidays) };
  await runBatch(db, [
    db
      .insert(companySettings)
      .values({ id: SETTINGS_ID, ...values })
      .onConflictDoUpdate({
        target: companySettings.id,
        set: { ...values, updatedAt: new Date().toISOString() },
      }),
    auditQuery(db, actor.id, "settings.update", "company_settings", String(SETTINGS_ID)),
  ]);
  return getSettings(db);
}
