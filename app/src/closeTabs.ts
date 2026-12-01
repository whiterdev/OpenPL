interface ClosableTab {
  id: string;
  dirty: boolean;
  sql?: { transaction: boolean };
}

/** Qué se cierra de un grupo de pestañas. Las que tienen una transacción abierta quedan abiertas. */
export function planClose<T extends ClosableTab>(tabs: T[], pending: (tab: T) => number) {
  const close = tabs.filter((tab) => !tab.sql?.transaction);
  return {
    close,
    kept: tabs.length - close.length,
    discard: close.filter((tab) => tab.dirty || pending(tab) > 0).length,
  };
}

/** Grupos del menú de clic derecho de una pestaña. */
export function closeScopes<T extends ClosableTab>(tabs: T[], id: string) {
  return {
    others: tabs.filter((tab) => tab.id !== id),
    sql: tabs.filter((tab) => tab.sql),
    programs: tabs.filter((tab) => !tab.sql),
    all: tabs,
  };
}

export function closeNotice(kept: number): string | null {
  if (!kept) return null;
  return kept === 1
    ? "1 ventana con transacción abierta sigue abierta"
    : `${kept} ventanas con transacción abierta siguen abiertas`;
}

export function discardMessage(count: number): string {
  return count === 1
    ? "Hay 1 ventana con cambios sin guardar. ¿Descartar?"
    : `Hay ${count} ventanas con cambios sin guardar. ¿Descartar?`;
}
