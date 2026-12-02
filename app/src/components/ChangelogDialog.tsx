import { changelog } from "../changelog";
import { ToolsDialog } from "./ToolsDialog";

const versionLabel = (version: string) => {
  const beta = /^(\d+\.\d+\.\d+)-beta\.(\d+)$/.exec(version);
  return beta ? `Beta ${beta[2]}` : version;
};

/** Ayuda › Novedades: qué cambió en cada versión y cómo probarlo, la más nueva primero. */
export function ChangelogDialog({ current, close }: { current: string; close: () => void }) {
  return (
    <ToolsDialog title="Novedades" close={close}>
      <div className="changelog">
        {changelog.map((release) => (
          <section key={release.version} aria-label={versionLabel(release.version)}>
            <h3>
              {versionLabel(release.version)}
              <span>{release.date}{release.version === current ? " · instalada" : ""}</span>
            </h3>
            <h4>Qué cambió</h4>
            <ul>{release.changes.map((change) => <li key={change}>{change}</li>)}</ul>
            <h4>Cómo probarlo</h4>
            <ol>{release.tests.map((test) => <li key={test}>{test}</li>)}</ol>
          </section>
        ))}
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={close}>Cerrar</button>
      </div>
    </ToolsDialog>
  );
}
