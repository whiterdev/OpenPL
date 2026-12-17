use crate::{parse_response, BridgeError};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::Path;
use std::process::{Child, ChildStderr, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

type Reply = Result<Value, BridgeError>;

/// Create a Java command without opening a console on Windows.
pub fn java_command(java: &Path) -> Command {
    let command = Command::new(java);
    #[cfg(windows)]
    let command = {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let mut command = command;
        command.creation_flags(CREATE_NO_WINDOW);
        command
    };
    command
}
#[derive(Default)]
struct Requests {
    waiters: HashMap<u64, mpsc::Sender<Reply>>,
    terminal: Option<BridgeError>,
}
type Pending = Arc<Mutex<Requests>>;

/// Owns a Java bridge process and correlates its JSON-lines replies by request id.
pub struct JdbcProcess {
    child: Arc<Mutex<Child>>,
    input: Mutex<BufWriter<ChildStdin>>,
    pending: Pending,
    next_id: AtomicU64,
}

impl JdbcProcess {
    pub fn spawn(java: &Path, bridge_jar: &Path) -> Result<Self, BridgeError> {
        let mut child = java_command(java)
            .arg("-jar")
            // The Java launcher cannot load JAR classes through a Windows verbatim path.
            .arg(dunce::simplified(bridge_jar))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(io_error)?;
        let input = child
            .stdin
            .take()
            .ok_or_else(|| transport_error("No se abrió stdin del puente JDBC."))?;
        let output = child
            .stdout
            .take()
            .ok_or_else(|| transport_error("No se abrió stdout del puente JDBC."))?;
        let stderr = child
            .stderr
            .take()
            .ok_or_else(|| transport_error("No se abrió stderr del puente JDBC."))?;
        let pending: Pending = Arc::default();
        let child = Arc::new(Mutex::new(child));
        let diagnostics = spawn_stderr_reader(stderr);
        spawn_reader(output, pending.clone(), diagnostics, child.clone());
        Ok(Self {
            child,
            input: Mutex::new(BufWriter::new(input)),
            pending,
            next_id: AtomicU64::new(1),
        })
    }

    pub fn request(&self, operation: &str, args: Value) -> Result<Value, BridgeError> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (sender, receiver) = mpsc::channel();
        {
            let mut pending = self.pending.lock().unwrap();
            if let Some(error) = &pending.terminal {
                return Err(error.clone());
            }
            pending.waiters.insert(id, sender);
        }
        let request = json!({"id": id, "op": operation, "args": args});
        let write_result = (|| {
            let mut input = self.input.lock().unwrap();
            serde_json::to_writer(&mut *input, &request).map_err(|error| {
                transport_error(&format!("No se pudo codificar la solicitud JDBC: {error}"))
            })?;
            input.write_all(b"\n").map_err(io_error)?;
            input.flush().map_err(io_error)
        })();
        if let Err(error) = write_result {
            self.pending.lock().unwrap().waiters.remove(&id);
            return Err(error);
        }
        if operation == "ready" {
            return receiver
                .recv_timeout(Duration::from_secs(5))
                .unwrap_or_else(|_| {
                    self.pending.lock().unwrap().waiters.remove(&id);
                    Err(transport_error("El puente JDBC no respondió al iniciar."))
                });
        }
        receiver
            .recv()
            .map_err(|_| transport_error("El puente JDBC cerró la conexión."))?
    }

    pub fn is_running(&self) -> bool {
        let pending = self.pending.lock().unwrap();
        pending.terminal.is_none() && matches!(self.child.lock().unwrap().try_wait(), Ok(None))
    }

    pub fn close(&self) {
        let _ = self.request("close", Value::Null);
        let mut child = self.child.lock().unwrap();
        if child.try_wait().ok().flatten().is_none() && child.wait().is_err() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

impl Drop for JdbcProcess {
    fn drop(&mut self) {
        let mut child = self.child.lock().unwrap();
        if child.try_wait().ok().flatten().is_none() {
            let _ = child.kill();
        }
        let _ = child.wait();
    }
}

fn spawn_stderr_reader(stderr: ChildStderr) -> mpsc::Receiver<Option<String>> {
    let (sender, receiver) = mpsc::channel();
    std::thread::Builder::new()
        .name("openpl-jdbc-diagnostics".into())
        .spawn(move || {
            let mut category = None;
            for line in BufReader::new(stderr).lines() {
                let Ok(line) = line else { break };
                if category.is_none() {
                    category = java_failure_detail(&line);
                }
            }
            let _ = sender.send(category);
        })
        .expect("could not create JDBC diagnostic reader");
    receiver
}

fn spawn_reader(
    output: ChildStdout,
    pending: Pending,
    diagnostics: mpsc::Receiver<Option<String>>,
    child: Arc<Mutex<Child>>,
) {
    std::thread::Builder::new()
        .name("openpl-jdbc-reader".into())
        .spawn(move || read_replies(output, pending, diagnostics, child))
        .expect("could not create JDBC response reader");
}

fn read_replies(
    output: ChildStdout,
    pending: Pending,
    diagnostics: mpsc::Receiver<Option<String>>,
    child: Arc<Mutex<Child>>,
) {
    for line in BufReader::new(output).lines() {
        let response = match line {
            Ok(line) => parse_response(&line).map_err(|error| transport_error(&error.to_string())),
            Err(error) => Err(io_error(error)),
        };
        match response {
            Ok(response) => {
                if let Some(sender) = pending.lock().unwrap().waiters.remove(&response.id) {
                    let result = if response.ok {
                        Ok(response.result.unwrap_or(Value::Null))
                    } else {
                        Err(response.error.unwrap_or_else(|| {
                            transport_error("El puente JDBC devolvió un error vacío.")
                        }))
                    };
                    let _ = sender.send(result);
                }
            }
            Err(error) => {
                fail_pending(&pending, error);
                return;
            }
        }
    }
    let category = diagnostics
        .recv_timeout(Duration::from_secs(1))
        .ok()
        .flatten();
    let exit_code = child
        .lock()
        .unwrap()
        .try_wait()
        .ok()
        .flatten()
        .and_then(|status| status.code());
    fail_pending(
        &pending,
        transport_error(&process_exit_message(exit_code, category.as_deref())),
    );
}

fn fail_pending(pending: &Pending, error: BridgeError) {
    let waiters = {
        let mut pending = pending.lock().unwrap();
        pending.terminal = Some(error.clone());
        std::mem::take(&mut pending.waiters)
    };
    for (_, sender) in waiters {
        let _ = sender.send(Err(error.clone()));
    }
}

fn io_error(error: std::io::Error) -> BridgeError {
    transport_error(&format!("Error en el proceso JDBC: {error}"))
}

fn transport_error(message: &str) -> BridgeError {
    BridgeError {
        code: None,
        message: message.to_string(),
        offset: None,
    }
}

fn java_failure_detail(line: &str) -> Option<String> {
    for exception in ["NoClassDefFoundError", "ClassNotFoundException"] {
        if line.contains(exception) {
            return Some(
                missing_class_name(line, exception)
                    .map(|class| format!("falta la clase JDBC {class}"))
                    .unwrap_or_else(|| "falta una clase del runtime JDBC".to_string()),
            );
        }
    }
    [
        (
            "UnsupportedClassVersionError",
            "la versión de Java no es compatible",
        ),
        ("UnsatisfiedLinkError", "falta una biblioteca del runtime"),
        ("OutOfMemoryError", "Java agotó la memoria"),
        (
            "ExceptionInInitializerError",
            "falló la inicialización del puente",
        ),
    ]
    .into_iter()
    .find_map(|(needle, detail)| line.contains(needle).then(|| detail.to_string()))
    .or_else(|| {
        line.contains("Exception in thread")
            .then(|| "ocurrió un error Java no controlado".to_string())
    })
}

fn missing_class_name(line: &str, exception: &str) -> Option<String> {
    let marker = format!("{exception}:");
    let token = line.split_once(&marker)?.1.split_whitespace().next()?;
    let class = token
        .chars()
        .take(160)
        .take_while(|character| character.is_ascii_alphanumeric() || "_.$/[];".contains(*character))
        .collect::<String>();
    let class = class
        .trim_start_matches('L')
        .trim_end_matches(';')
        .replace('/', ".");
    (!class.is_empty()).then_some(class)
}

fn process_exit_message(exit_code: Option<i32>, detail: Option<&str>) -> String {
    let code = exit_code
        .map(|value| format!(" (código {value})"))
        .unwrap_or_default();
    let cause = detail.map(|value| format!(": {value}")).unwrap_or_default();
    format!("El proceso JDBC terminó{code}{cause}.")
}

#[cfg(test)]
mod tests {
    use super::{
        fail_pending, java_failure_detail, process_exit_message, transport_error, Pending,
    };
    use std::sync::mpsc;

    #[test]
    fn terminal_error_is_retained_after_notifying_waiters() {
        let pending = Pending::default();
        let (sender, receiver) = mpsc::channel();
        pending.lock().unwrap().waiters.insert(1, sender);
        fail_pending(&pending, transport_error("closed"));
        assert_eq!(receiver.try_recv().unwrap().unwrap_err().message, "closed");
        let state = pending.lock().unwrap();
        assert!(state.waiters.is_empty());
        assert_eq!(state.terminal.as_ref().unwrap().message, "closed");
    }

    #[test]
    fn reporta_categoria_java_sin_revelar_detalles_de_la_linea() {
        let diagnostic = java_failure_detail(
            "Exception in thread \"main\" java.lang.NoClassDefFoundError: oracle/net/nt/DriverInit password=simulada",
        );

        let message = process_exit_message(Some(1), diagnostic.as_deref());

        assert_eq!(
            message,
            "El proceso JDBC terminó (código 1): falta la clase JDBC oracle.net.nt.DriverInit."
        );
        assert!(!message.contains("simulada"));
    }
}
