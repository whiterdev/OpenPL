//! Aplicación Tauri de OpenPL.

pub mod commands;
pub mod state;

use openpl_core::session::{OracleConnector, SessionManager};
use openpl_core::workspace::WorkspaceStore;
use openpl_core::{KeyringStore, ProfileStore};
use state::AppState;
use std::sync::Arc;
use tauri::Manager;

fn jdbc_resources_dir(
    resource_dir: &std::path::Path,
    manifest_dir: &std::path::Path,
    use_project_resources: bool,
) -> std::path::PathBuf {
    if use_project_resources {
        manifest_dir.join("resources").join("jdbc")
    } else {
        resource_dir.join("jdbc")
    }
}

pub fn run() {
    let state = AppState {
        profiles: ProfileStore::new(ProfileStore::default_path()),
        workspaces: WorkspaceStore::new(WorkspaceStore::default_dir()),
        secrets: Arc::new(KeyringStore),
        sessions: SessionManager::new(Arc::new(OracleConnector)),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(state)
        .setup(|app| {
            let resources = jdbc_resources_dir(
                &app.path().resource_dir()?,
                std::path::Path::new(env!("CARGO_MANIFEST_DIR")),
                cfg!(debug_assertions),
            );
            let executable = if cfg!(windows) { "java.exe" } else { "java" };
            let java = resources.join("jre").join("bin").join(executable);
            let bridge = resources.join("openpl-jdbc-bridge.jar");
            let runtime_ready = java.is_file() && bridge.is_file();
            if java.is_file() {
                std::env::set_var("OPENPL_JAVA_EXECUTABLE", java);
            }
            if bridge.is_file() {
                std::env::set_var("OPENPL_JDBC_BRIDGE_JAR", bridge);
            }
            if runtime_ready {
                let _ = std::thread::Builder::new()
                    .name("openpl-jdbc-prewarm".into())
                    .spawn(|| {
                        let _ = openpl_oracle::prewarm_jdbc_bridge();
                    });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::jdbc_info,
            commands::list_profiles,
            commands::save_profile,
            commands::delete_profile,
            commands::stored_password,
            commands::load_workspace,
            commands::save_workspace,
            commands::clear_workspace,
            commands::connect,
            commands::disconnect,
            commands::reconnect,
            commands::session_state,
            commands::session_siblings,
            commands::session_ping,
            commands::list_objects,
            commands::routine_overloads,
            commands::object_ddl,
            commands::open_repository,
            commands::editor_object,
            commands::describe_columns,
            commands::complete_objects,
            commands::object_columns,
            commands::sql_open,
            commands::table_metadata,
            commands::sql_close,
            commands::sql_execute,
            commands::sql_explain,
            commands::sql_fetch,
            commands::sql_cancel,
            commands::sql_commit,
            commands::sql_rollback,
            commands::sql_edit_target,
            commands::sql_apply,
            commands::program_source,
            commands::open_program_file,
            commands::save_program_file,
            commands::read_script_file,
            commands::write_spool_file,
            commands::recompile,
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar OpenPL");
}

#[cfg(test)]
mod tests {
    use super::jdbc_resources_dir;
    use std::path::{Path, PathBuf};

    #[test]
    fn desarrollo_usa_los_recursos_jdbc_del_proyecto() {
        let resource_dir = Path::new("target/debug/resources");
        let manifest_dir = Path::new("repo/app/src-tauri");

        assert_eq!(
            jdbc_resources_dir(resource_dir, manifest_dir, true),
            PathBuf::from("repo/app/src-tauri/resources/jdbc")
        );
    }

    #[test]
    fn release_usa_los_recursos_jdbc_empaquetados() {
        let resource_dir = Path::new("install/resources");
        let manifest_dir = Path::new("repo/app/src-tauri");

        assert_eq!(
            jdbc_resources_dir(resource_dir, manifest_dir, false),
            PathBuf::from("install/resources/jdbc")
        );
    }

    #[test]
    fn la_ventana_principal_abre_maximizada() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let window = &conf["app"]["windows"][0];
        assert_eq!(window["maximized"], true);
        assert_eq!(window["center"], true);
    }

    #[test]
    fn el_updater_apunta_al_release_fijo() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["bundle"]["createUpdaterArtifacts"], true);
        let updater = &conf["plugins"]["updater"];
        assert_eq!(
            updater["endpoints"],
            serde_json::json!([
                "https://github.com/whiterdev/OpenPL/releases/download/updater/latest.json"
            ])
        );
        let pubkey = updater["pubkey"].as_str().unwrap_or_default();
        assert!(!pubkey.trim().is_empty(), "falta la pubkey del updater");
    }

    #[test]
    fn el_bundle_incluye_el_runtime_jdbc_en_ruta_estable() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["bundle"]["resources"]["resources/jdbc/"], "jdbc/");
    }

    fn es_semver(version: &str) -> bool {
        let (nucleo, pre) = match version.split_once('-') {
            Some((nucleo, pre)) => (nucleo, Some(pre)),
            None => (version, None),
        };
        let partes: Vec<&str> = nucleo.split('.').collect();
        let nucleo_ok = partes.len() == 3
            && partes.iter().all(|p| {
                !p.is_empty()
                    && p.chars().all(|c| c.is_ascii_digit())
                    && (*p == "0" || !p.starts_with('0'))
            });
        let pre_ok = pre.is_none_or(|pre| {
            pre.split('.').all(|id| {
                !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
            })
        });
        nucleo_ok && pre_ok
    }

    #[test]
    fn la_version_es_la_misma_en_todos_lados() {
        let cargo = env!("CARGO_PKG_VERSION");
        let tauri: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let npm: serde_json::Value =
            serde_json::from_str(include_str!("../../package.json")).unwrap();
        assert!(es_semver(cargo), "la versión {cargo} no es semver");
        assert_eq!(tauri["version"], cargo, "tauri.conf.json");
        assert_eq!(npm["version"], cargo, "package.json");
    }

    #[test]
    fn es_semver_acepta_pre_release_y_rechaza_formas_rotas() {
        assert!(es_semver("1.0.0"));
        assert!(es_semver("1.0.0-beta.5"));
        assert!(!es_semver("1.0"));
        assert!(!es_semver("1.0.0-"));
        assert!(!es_semver("01.0.0"));
        assert!(!es_semver("1.0.0-beta..5"));
    }
}
