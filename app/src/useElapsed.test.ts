import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { elapsedLabel, useElapsed } from "./useElapsed";

describe("elapsedLabel", () => {
  it("muestra segundos, minutos y horas", () => {
    expect(elapsedLabel(0)).toBe("0 s");
    expect(elapsedLabel(59)).toBe("59 s");
    expect(elapsedLabel(65)).toBe("1:05");
    expect(elapsedLabel(3725)).toBe("1:02:05");
  });
});

describe("useElapsed", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("cuenta los segundos mientras está activo y vuelve a 0 al terminar", () => {
    const { result, rerender } = renderHook(({ active }) => useElapsed(active), { initialProps: { active: true } });
    expect(result.current).toBe(0);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(result.current).toBe(3);
    rerender({ active: false });
    expect(result.current).toBe(0);
    rerender({ active: true });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current).toBe(1);
  });
});
