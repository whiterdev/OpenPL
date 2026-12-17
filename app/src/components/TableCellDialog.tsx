import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function TableDialog({ label, onClose, children, active = true }: {
  label: string; onClose: () => void; children: ReactNode; active?: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!active) return;
    const element = dialog.current;
    const origin = document.activeElement;
    if (element) {
      if (typeof element.showModal === "function") element.showModal();
      else element.open = true;
    }
    return () => {
      if (element?.open) {
        if (typeof element.close === "function") element.close();
        else element.open = false;
      }
      if (origin instanceof HTMLElement) origin.focus();
    };
  }, [active]);
  return <dialog ref={dialog} className="object-inspector table-cell-dialog" aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header><h3 id={id}>{label}</h3></header>
    {children}
  </dialog>;
}

export function TableCellDialog({ label, summary, disabled, children, preserve = false }: {
  label: string; summary?: string; disabled?: boolean; preserve?: boolean; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <button type="button" className="btn table-cell-button" aria-label={label} aria-haspopup="dialog"
      disabled={disabled} onClick={() => setOpen(true)}>{summary || "Elegir"} <span aria-hidden>…</span></button>
    {(open || preserve) && <TableDialog label={label} onClose={close} active={open}>{children(close)}</TableDialog>}
  </>;
}

export function DefinitionCell({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void;
  children: (control: { value: string; onChange: (value: string) => void }) => ReactNode;
}) {
  const [buffer, setBuffer] = useState(value);
  return <TableCellDialog label={label} summary={value} preserve>{(close) => <>
    <div className="table-cell-fields">{children({ value: buffer, onChange: setBuffer })}</div>
    <footer><button type="button" className="btn" onClick={close}>Cancelar</button>
      <button type="button" className="btn primary" onClick={() => { onChange(buffer); close(); }}>Aceptar</button></footer>
  </>}</TableCellDialog>;
}
