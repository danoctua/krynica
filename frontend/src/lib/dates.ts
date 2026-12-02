import { format, isThisYear, isToday, isYesterday } from "date-fns";
import { be } from "date-fns/locale/be";

/** Full Belarusian reset date and local 24h time, e.g. "панядзелак, 7 снежня, 01:00". */
export function formatResetDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return format(date, "eeee, d MMMM, HH:mm", { locale: be });
}

/** Consistent Belarusian timestamp for credit activity logs. */
export function formatEventDate(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const time = format(date, "HH:mm", { locale: be });
  if (isToday(date) && date.toDateString() === now.toDateString()) {
    return `Сёння, ${time}`;
  }
  if (isYesterday(date) && now.getTime() - date.getTime() < 2 * 86_400_000) {
    return `Учора, ${time}`;
  }
  if (isThisYear(date) && date.getFullYear() === now.getFullYear()) {
    return format(date, "d MMMM, HH:mm", { locale: be });
  }
  return format(date, "d MMMM yyyy, HH:mm", { locale: be });
}
