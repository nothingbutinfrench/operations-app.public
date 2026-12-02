import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";

// Facility time zone setting; change this IANA name if the rink is in another zone.
// America/Chicago matches this workspace's configured local timezone.
export const COMPRESSOR_FACILITY_TIME_ZONE = "America/Chicago";
export const COMPRESSOR_SHIFTS = ["6 AM", "2 PM", "10 PM"] as const;
export type CompressorShift = typeof COMPRESSOR_SHIFTS[number];
export type CompressorShiftState = "checking" | "complete" | "overdue" | "not-due" | "unavailable";
export type CompressorShiftStatuses = Record<CompressorShift, CompressorShiftState>;

const initialStatuses: CompressorShiftStatuses = {
  "6 AM": "checking",
  "2 PM": "checking",
  "10 PM": "checking",
};

function getFacilityDateTime(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: COMPRESSOR_FACILITY_TIME_ZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "00";
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    minutes: Number(value("hour")) * 60 + Number(value("minute")),
  };
}

const shiftDeadline: Record<CompressorShift, number> = {
  "6 AM": 6 * 60,
  "2 PM": 14 * 60,
  "10 PM": 22 * 60,
};

export function useCompressorShiftStatus() {
  const [statuses, setStatuses] = useState<CompressorShiftStatuses>(initialStatuses);
  const [error, setError] = useState("");
  const requestNumber = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestNumber.current;
    const { date, minutes } = getFacilityDateTime();
    const { data, error: queryError } = await supabase
      .from("compressor_room_log_entries")
      .select("shift")
      .eq("log_date", date)
      .in("shift", [...COMPRESSOR_SHIFTS]);

    if (request !== requestNumber.current) return;
    if (queryError) {
      setStatuses({ "6 AM": "unavailable", "2 PM": "unavailable", "10 PM": "unavailable" });
      setError("Compressor shift status is unavailable. Check the database connection and access policies.");
      return;
    }

    const completed = new Set((data ?? []).map((entry) => entry.shift));
    const next = {} as CompressorShiftStatuses;
    for (const shift of COMPRESSOR_SHIFTS) {
      next[shift] = completed.has(shift)
        ? "complete"
        : minutes >= shiftDeadline[shift] ? "overdue" : "not-due";
    }
    setStatuses(next);
    setError("");
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const channel = supabase
      .channel("compressor-room-shift-status")
      .on("postgres_changes", { event: "*", schema: "public", table: "compressor_room_log_entries" }, () => {
        if (document.visibilityState === "visible") void refresh();
      })
      .subscribe();

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void supabase.removeChannel(channel);
    };
  }, [refresh]);

  const onLogSaved = useCallback(() => refresh(), [refresh]);
  return { statuses, error, refresh, onLogSaved };
}
