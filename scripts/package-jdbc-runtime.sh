#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
bridge_dir="$repo_root/jdbc-bridge"
resource_root="$repo_root/app/src-tauri/resources/jdbc"
runtime_path="$resource_root/jre"
staging_path="$resource_root/.jre-staging-$$"

if [[ -z "${JAVA_HOME:-}" ]]; then
  if ! command -v javac >/dev/null 2>&1; then
    echo 'Configura JAVA_HOME con un JDK Temurin 21 para generar el runtime incluido.' >&2
    exit 1
  fi
  JAVA_HOME="$(dirname -- "$(dirname -- "$(readlink -f -- "$(command -v javac)")")")"
fi
java="$JAVA_HOME/bin/java"
jlink="$JAVA_HOME/bin/jlink"
if [[ ! -x "$java" || ! -x "$jlink" ]]; then
  echo "JAVA_HOME no apunta a un JDK completo: $JAVA_HOME" >&2
  exit 1
fi
if ! grep -Eq '^JAVA_VERSION="21([.]|")' "$JAVA_HOME/release"; then
  echo "Se requiere JDK 21; se encontró $(grep '^JAVA_VERSION=' "$JAVA_HOME/release" || true)" >&2
  exit 1
fi

(
  cd -- "$bridge_dir"
  bash ./mvnw -q test package
)

mkdir -p -- "$resource_root"
case "$staging_path" in "$resource_root"/*) ;; *) echo 'Ruta temporal inválida.' >&2; exit 1 ;; esac
case "$runtime_path" in "$resource_root"/*) ;; *) echo 'Ruta de runtime inválida.' >&2; exit 1 ;; esac
rm -rf -- "$staging_path"

modules='java.base,java.desktop,java.logging,java.management,java.naming,java.sql,java.sql.rowset,java.xml,jdk.crypto.ec,jdk.localedata,jdk.security.jgss,jdk.unsupported'
"$jlink" --add-modules "$modules" --include-locales=en,es --strip-debug --no-header-files --no-man-pages --compress=zip-6 --output "$staging_path"

rm -rf -- "$runtime_path"
mv -- "$staging_path" "$runtime_path"
cp -- "$bridge_dir/target/openpl-jdbc-bridge.jar" "$resource_root/openpl-jdbc-bridge.jar"
cp -- "$repo_root/docs/third-party-notices.md" "$resource_root/THIRD-PARTY-NOTICES.txt"
"$runtime_path/bin/java" -version >/dev/null 2>&1
echo "Runtime JDBC Thin listo en $resource_root"
