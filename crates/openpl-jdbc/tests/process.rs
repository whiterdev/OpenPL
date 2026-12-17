use openpl_jdbc::JdbcProcess;
use serde_json::Value;
use std::path::{Path, PathBuf};

#[test]
fn rust_y_java_intercambian_json_sin_conectarse_a_oracle() {
    let bridge = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../jdbc-bridge/target/openpl-jdbc-bridge.jar");
    if !bridge.is_file() {
        eprintln!("SKIP: generar jdbc-bridge/target/openpl-jdbc-bridge.jar con Maven Wrapper");
        return;
    }

    // Tauri can return Windows verbatim paths for installed resources.
    let bridge = bridge.canonicalize().expect("ruta absoluta del puente");
    let java = java_executable();
    let process = JdbcProcess::spawn(&java, &bridge).expect("el runtime Java inicia el puente");
    let error = process
        .request("ping", Value::Null)
        .expect_err("ping sin una sesión abierta debe devolver un error JDBC");

    assert!(
        error.message.contains("No hay una conexión JDBC abierta."),
        "respuesta inesperada del puente: {error:?}"
    );
}

fn java_executable() -> PathBuf {
    if let Some(path) = std::env::var_os("OPENPL_JAVA_EXECUTABLE") {
        return path.into();
    }
    if let Some(home) = std::env::var_os("JAVA_HOME") {
        return PathBuf::from(home).join("bin").join(if cfg!(windows) {
            "java.exe"
        } else {
            "java"
        });
    }
    PathBuf::from(if cfg!(windows) { "java.exe" } else { "java" })
}
