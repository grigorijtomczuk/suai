SET SESSION sql_log_bin=0;
CREATE DATABASE kvartal;
CREATE USER 'catalog_reader'@'%' IDENTIFIED BY 'kvartal-demo-reader';
GRANT SELECT ON kvartal.* TO 'catalog_reader'@'%';
SET SESSION sql_log_bin=1;
CHANGE REPLICATION SOURCE TO SOURCE_HOST='office', SOURCE_USER='kvartal_repl',
  SOURCE_PASSWORD='kvartal-demo-repl', SOURCE_SSL=1, SOURCE_AUTO_POSITION=1, SOURCE_CONNECT_RETRY=2;
SET PERSIST super_read_only=ON;
START REPLICA;
