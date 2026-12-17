//! Lógica de OpenPL independiente de la interfaz.

pub extern crate openpl_oracle as oracle;

pub mod actions;
pub mod catalog;
pub mod error;
pub mod grid;
pub mod profiles;
pub mod program;
pub mod routine;
pub mod secrets;
pub mod session;
pub mod sql;
pub mod table_editor;
mod value_fmt;
pub mod workspace;

pub use error::CoreError;
pub use profiles::{ConnectionProfile, Environment, ProfileStore};
pub use secrets::{KeyringStore, MemoryStore, SecretStore};
