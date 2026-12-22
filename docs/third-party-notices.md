# Avisos de terceros

> Aviso histórico de las betas que distribuían el puente Java. La versión con OCI no incluye estos componentes.

OpenPL incluye estos componentes al construir los instaladores:

- **Oracle Database JDBC Thin Driver 19.25.0.0** (`ojdbc10`), Copyright © Oracle y/o sus
  afiliadas. Se distribuye sujeto a Oracle Free Use Terms and Conditions (FUTC):
  <https://www.oracle.com/downloads/licenses/oracle-free-license.html>. El artefacto original
  está publicado en Maven Central como `com.oracle.database.jdbc:ojdbc10:19.25.0.0`.
- **Eclipse Temurin JRE 21**, reducido con `jlink` desde un JDK Temurin 21. OpenJDK se distribuye
  bajo GPLv2 con Classpath Exception; las licencias y avisos de los componentes incluidos se
  conservan en `jdbc/jre/legal/` dentro del instalador. Más información:
  <https://openjdk.org/legal/gplv2+ce.html> y <https://adoptium.net/temurin/>

OpenPL usa JDBC Thin sobre TCP/IP. El instalador no incluye ni necesita Oracle Instant Client,
ODPI-C ni una instalación de Java en el equipo.
