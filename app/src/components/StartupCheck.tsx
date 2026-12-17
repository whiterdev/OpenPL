import { useEffect, useState } from "react";
import { WarningCircle } from "@phosphor-icons/react";
import { Logo } from "./Logo";
import { api } from "../api";
import { describeError, type JdbcInfo } from "../types";
import "./StartupCheck.css";

export function StartupCheck({ onReady }: { onReady: (info: JdbcInfo) => void }) {
  const [info, setInfo] = useState<JdbcInfo | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    api
      .jdbcInfo()
      .then((i) => {
        setInfo(i);
        if (i.runtime_ready) onReady(i);
      })
      .catch((e) => setFailure(describeError(e).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const retry = async () => {
    setRetrying(true);
    try {
      const next = await api.jdbcInfo();
      setInfo(next);
      setFailure(null);
      if (next.runtime_ready) onReady(next);
    } catch (error) {
      setFailure(describeError(error).message);
    } finally {
      setRetrying(false);
    }
  };

  const retryButton = (
    <footer className="startup-actions">
      <button className="btn primary" type="button" disabled={retrying} onClick={() => void retry()}>
        {retrying ? "Revisando…" : "Reintentar"}
      </button>
    </footer>
  );

  if (failure)
    return (
      <main className="startup">
        <section className="startup-card" aria-label="Estado del conector">
          <p className="startup-err" role="alert">
            <WarningCircle size={15} aria-hidden />
            <span>{failure}</span>
          </p>
          {retryButton}
        </section>
      </main>
    );

  if (!info || info.runtime_ready) return null;

  return (
    <main className="startup">
      <section className="startup-card" aria-labelledby="startup-title">
        <header>
          <Logo size={20} />
          <h1 id="startup-title">Conector JDBC no disponible</h1>
        </header>
        <p className="startup-err" role="alert">
          <WarningCircle size={15} aria-hidden />
          <span>{info.error ?? "No se encontró el runtime JDBC de OpenPL."}</span>
        </p>
        <p className="startup-help">JDBC Thin {info.driver_version}</p>
        {retryButton}
      </section>
    </main>
  );
}
