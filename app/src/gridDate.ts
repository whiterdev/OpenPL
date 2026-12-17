import type { Cell } from "./gridEdits";

export function isTemporalColumn(type: string): boolean {
  return /^(DATE$|TIMESTAMP\b)/i.test(type);
}

export function displayGridDate(value: Cell, type: string): Cell {
  if (value === null || !isTemporalColumn(type)) return value;
  const date = /^(-?\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?: [+-]\d{2}:\d{2})?))?$/.exec(value);
  if (!date) return value;
  const [, year, month, day, time] = date;
  const showTime = time && !(type.toUpperCase() === "DATE" && time === "00:00:00");
  return `${day}/${month}/${year}${showTime ? ` ${time}` : ""}`;
}

export function parseGridDate(value: Cell, type: string): Cell {
  if (value === null || !isTemporalColumn(type)) return value;
  const date = /^(\d{2})\/(\d{2})\/(-?\d{4})(?:[ T](\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?: [+-]\d{2}:\d{2})?))?$/.exec(value.trim());
  if (!date) return value;
  const [, day, month, year, time = "00:00:00"] = date;
  return `${year}-${month}-${day} ${time}`;
}
