#!/bin/sh
# Call from the directory that contains compose.yaml.
set -eu
[ "$#" -eq 1 ] || { echo "Укажите имя согласованной копии" >&2; exit 2; }
case "$1" in
  kvartal-????????T??????Z.sql) ;;
  *) echo "Имя копии должно иметь формат kvartal-YYYYMMDDThhmmssZ.sql" >&2; exit 2;;
esac
case "$1" in *[!A-Za-z0-9.-]*) exit 2;; esac
dump=$(mktemp)
trap 'rm -f "$dump"' EXIT
docker compose exec -T backup cat "/backups/$1" > "$dump"
test -s "$dump"
target=kvrestore_$(date -u +%Y%m%d%H%M%S)
docker compose exec -T office sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --init-command="SET SESSION sql_log_bin=0" -e "CREATE DATABASE $1"' sh "$target"
docker compose exec -T office sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --init-command="SET SESSION sql_log_bin=0" "$1"' sh "$target" < "$dump"
docker compose exec -T office sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --init-command="SET SESSION sql_log_bin=0" "$1" -e "CHECK TABLE property, rental_request, viewing, deal; SELECT COUNT(*) AS accounts FROM account; SELECT COUNT(*) AS office_offers FROM property WHERE node=0x6f6666696365"' sh "$target"
printf 'Копия %s восстановлена в %s\n' "$1" "$target"
