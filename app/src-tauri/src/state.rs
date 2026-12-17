//! Estado compartido de la app.

use openpl_core::session::{Connector, OracleConnector, SessionManager};
use openpl_core::workspace::WorkspaceStore;
use openpl_core::{ProfileStore, SecretStore};
use std::sync::Arc;

pub struct AppState<C: Connector = OracleConnector> {
    pub profiles: ProfileStore,
    pub workspaces: WorkspaceStore,
    pub secrets: Arc<dyn SecretStore>,
    pub sessions: SessionManager<C>,
}
