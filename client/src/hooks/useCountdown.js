import { useEffect, useState } from "react";
export function useCountdown(target) {
  const calc = () => Math.max(0, Math.floor((new Date(target).getTime() - Date.now()) / 1000));
  const [seconds, setSeconds] = useState(calc);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(calc()), 1000);
    return () => clearInterval(timer);
  }, [target]);
  return {
    seconds,
    expired: seconds <= 0,
    formatted: [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":"),
  };
}
