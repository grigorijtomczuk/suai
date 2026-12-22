#!/bin/sh
set -eu
sql() {
  service=$1
  shift
  docker compose exec -T "$service" sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -Nse "$1" kvartal' sh "$1"
}
show() {
  docker compose exec -T replica sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "SHOW REPLICA STATUS\G"' |
    sed -n '/Replica_IO_Running:/p; /Replica_SQL_Running:/p; /Auto_Position:/p; /Last_SQL_Error:/p'
}
wait_gtid() {
  gtid=$(sql office 'SELECT @@GLOBAL.gtid_executed')
  test "$(sql replica "SELECT WAIT_FOR_EXECUTED_GTID_SET('$gtid',20)")" = 0
}
probe="REPLICA-PROBE-$(date -u +%s)"
cleanup() {
  sql replica 'START REPLICA SQL_THREAD' >/dev/null 2>&1 || true
  sql office "DELETE FROM property WHERE node='replica' AND id='$probe'" >/dev/null 2>&1 || true
}
trap cleanup EXIT
wait_gtid
show
sql replica 'STOP REPLICA SQL_THREAD'
sql office "INSERT INTO property(node,id,district,address,rent,status,revision)
  VALUES ('replica','$probe','N','Проверка репликации',45000,'available',1)"
query="SELECT COUNT(*) FROM property WHERE node='replica' AND id='$probe'"
[ "$(sql office "$query")" = 1 ]
[ "$(sql replica "$query")" = 0 ]
echo "SQL-поток остановлен. Строка: офис 1, реплика 0."
sql replica 'START REPLICA SQL_THREAD'
wait_gtid
[ "$(sql replica "$query")" = 1 ]
echo "После возобновления и ожидания GTID: офис 1, реплика 1."
if output=$(sql replica "UPDATE property SET rent=50000 WHERE id='$probe'" 2>&1); then
  echo "Ошибка: реплика разрешила запись" >&2
  exit 1
fi
printf '%s\n' "$output"
sql office "DELETE FROM property WHERE node='replica' AND id='$probe'"
wait_gtid
[ "$(sql replica "$query")" = 0 ]
echo "Удаление пробной строки применено на реплике."
show
