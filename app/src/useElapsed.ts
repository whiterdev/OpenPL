import { useEffect, useState } from "react";

const pad = (value: number) => String(value).padStart(2, "0");

/** Tiempo transcurrido como lo lee una persona: `12 s`, `1:05`, `1:02:05`. */
export function elapsedLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = pad(seconds % 60);
  return hours ? `${hours}:${pad(minutes)}:${rest}` : `${minutes}:${rest}`;
}

/** Segundos desde que `active` pasó a true; 0 mientras está inactivo. */
export function useElapsed(active: boolean): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const tick = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => {
      window.clearInterval(tick);
      setSeconds(0);
    };
  }, [active]);
  return seconds;
}
