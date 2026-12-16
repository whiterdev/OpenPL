import { useEffect, useState } from "react";
import { api } from "../api";
import { describeError, type ObjectInfo, type ObjectType } from "../types";

export function useTableCatalog(sessionId: string, type: ObjectType, enabled: boolean) {
  const [result, setResult] = useState<{ sessionId: string; objects: ObjectInfo[]; error?: string }>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    api.listObjects(sessionId, "All", type, null).then(
      (objects) => { if (current) setResult({ sessionId, objects }); },
      (error: unknown) => { if (current) setResult({ sessionId, objects: [], error: describeError(error).message }); },
    );
    return () => { current = false; };
  }, [sessionId, type, enabled, retry]);

  const saved = result?.sessionId === sessionId ? result : undefined;
  return {
    objects: saved?.objects ?? [],
    loading: enabled && !saved,
    error: saved?.error,
    reload: () => { setResult(undefined); setRetry((value) => value + 1); },
  };
}

export function CatalogSelect({ label, options, value, onChange, disabled, loading, placeholder = "Seleccionar" }: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  loading?: boolean;
  placeholder?: string;
}) {
  const names = [...new Set(options)].sort((left, right) => left.localeCompare(right));
  return <label>{label}<select value={value} disabled={disabled || loading} onChange={(event) => onChange(event.target.value)}>
    <option value="">{loading ? "Cargando…" : placeholder}</option>
    {value && !names.includes(value) && <option value={value}>{value}</option>}
    {names.map((name) => <option key={name} value={name}>{name}</option>)}
  </select></label>;
}
