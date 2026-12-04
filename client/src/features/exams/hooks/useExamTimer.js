import { useEffect, useRef, useState } from "react";
import { tabletSheetsApi } from "../../../api/tabletSheets.api";

/**
 * Manages the server-authoritative countdown timer, periodic clock resync,
 * milestone deadline alerts (30m/15m/5m/1m), and automatic deadline submission.
 */
export function useExamTimer({ attempt, serverOffsetMs, setServerOffsetMs, onDeadlineReached }) {
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  const [timeWarning, setTimeWarning] = useState("");
  const warningsShownRef = useRef({ 30: false, 15: false, 5: false, 1: false });
  const autoSubmittedTriggeredRef = useRef(false);

  const resetTimerFlags = () => {
    warningsShownRef.current = { 30: false, 15: false, 5: false, 1: false };
    autoSubmittedTriggeredRef.current = false;
  };

  // Periodic server clock resynchronization (every 60s) to prevent sleep/clock drift
  useEffect(() => {
    if (!attempt?._id || attempt.status !== "In Progress") return;
    const interval = setInterval(async () => {
      if (!navigator.onLine) return;
      try {
        const res = await tabletSheetsApi.getStatus(attempt._id);
        if (res?.serverTime) {
          const serverNow = Date.parse(res.serverTime);
          if (Number.isFinite(serverNow)) {
            setServerOffsetMs(serverNow - Date.now());
          }
        }
      } catch {}
    }, 60000);
    return () => clearInterval(interval);
  }, [attempt?._id, attempt?.status, setServerOffsetMs]);

  // Countdown tick with progressive warnings and deadline enforcement
  useEffect(() => {
    if (!attempt?.deadlineAt || attempt.status !== "In Progress") return;

    const tick = () => {
      const serverNow = Date.now() + serverOffsetMs;
      const secs = Math.max(0, Math.floor((new Date(attempt.deadlineAt).getTime() - serverNow) / 1000));
      setRemainingSeconds(secs);

      if (secs <= 1800 && secs > 900 && !warningsShownRef.current[30]) {
        warningsShownRef.current[30] = true;
        setTimeWarning("30 minutes remaining in this examination.");
      } else if (secs <= 900 && secs > 300 && !warningsShownRef.current[15]) {
        warningsShownRef.current[15] = true;
        setTimeWarning("Important reminder: 15 minutes remaining. Review your question tags and pages.");
      } else if (secs <= 300 && secs > 60 && !warningsShownRef.current[5]) {
        warningsShownRef.current[5] = true;
        setTimeWarning("Critical warning: 5 minutes remaining! Ensure all pages are synchronized.");
      } else if (secs <= 60 && secs > 0 && !warningsShownRef.current[1]) {
        warningsShownRef.current[1] = true;
        setTimeWarning("Final warning: Less than 1 minute remaining before automatic submission!");
      }

      if (secs === 0 && !autoSubmittedTriggeredRef.current) {
        autoSubmittedTriggeredRef.current = true;
        setTimeWarning("Examination deadline reached — finalizing and submitting your booklet…");
        onDeadlineReached();
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [attempt?.deadlineAt, attempt?.status, serverOffsetMs, onDeadlineReached]);

  return { remainingSeconds, timeWarning, setTimeWarning, resetTimerFlags };
}
