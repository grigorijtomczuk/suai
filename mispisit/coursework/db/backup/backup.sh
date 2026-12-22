#!/bin/sh
set -eu
umask 077
export MYSQL_PWD="$BACKUP_PASSWORD"
mysql_office() { mysql --ssl-mode=REQUIRED -h office -u kvartal_backup kvartal "$@"; }
backup() {
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  file="/backups/kvartal-$stamp.sql"
  result=failed
  if mysqldump --ssl-mode=REQUIRED -h office -u kvartal_backup \
      --single-transaction --no-tablespaces --set-gtid-purged=OFF \
      --routines --triggers kvartal > "$file.partial" && mv "$file.partial" "$file"; then
    result=ok
  else
    rm -f "$file.partial"
  fi
  mysql_office -e "INSERT INTO audit_event (time,actor,action,target,result)
    VALUES (DATE_FORMAT(UTC_TIMESTAMP()+INTERVAL 3 HOUR,'%Y-%m-%dT%H:%i'),'Система','Резервное копирование','$stamp','$result')"
  printf '%s %s\n' "$stamp" "$result"
  [ "$result" = ok ]
}
until mysql_office -Nse "SELECT value FROM metadata WHERE \`key\`='seed'" 2>/dev/null | grep -qx 1; do sleep 2; done
if [ "${1:-}" = once ]; then backup; exit; fi
last_success=0
while :; do
  now=$(date +%s)
  if [ $((now-last_success)) -ge 86400 ]; then
    if backup; then last_success=$now; fi
  fi
  sleep 60
done
