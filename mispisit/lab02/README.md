# ЛР № 2. Транзакции и блокировки

Пункт 10.5, вариант 16. Опыты проведены в MySQL 8.0.46 (InnoDB) в базе `Lab02Transactions`.

## Автоматический запуск

Из каталога этой лабораторной работы выполните

```bash
python3 run.py
```

Сценарий использует контейнер `mispisit-lab02-db`. Если нужен новый контейнер MySQL, задайте другой идентификатор через `--container`. Для уже существующего остановленного контейнера достаточно `docker start mispisit-lab02-db`. Если контейнера еще нет, создайте его следующей командой.

```bash
docker run -d --name mispisit-lab02-db -p 127.0.0.1:3308:3306 \
  -e MYSQL_ROOT_PASSWORD="$(openssl rand -hex 24)" \
  -e MYSQL_DATABASE=Lab02Transactions -e MYSQL_USER=lab02 \
  -e MYSQL_PASSWORD="$(openssl rand -hex 12)" mysql:8.0
```

После инициализации MySQL запустите `run.py`. Для нового отчета без перезаписи исходных протоколов укажите `--output ./replay`. Вывод эксперимента находится в `experiment.txt`, оригинальный отчет InnoDB о последнем тупике — в `deadlock.txt`. Сценарий каждый раз восстанавливает тестовые строки.

## Ручная демонстрация

Откройте два терминала для сеансов A и B. В каждом выполните

```bash
docker exec -it mispisit-lab02-db sh -c \
  'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql -ulab02 Lab02Transactions'
```

Из графического клиента подключайтесь к `127.0.0.1:3308`, база `Lab02Transactions`, пользователь `lab02`. Пароль доступен локально командой `docker exec mispisit-lab02-db printenv MYSQL_PASSWORD`.

В третьем терминале откройте сеанс наблюдателя и используйте запросы из [locks.sql](locks.sql).

```bash
docker exec -it mispisit-lab02-db sh -c \
  'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql -uroot Lab02Transactions'
```

Команды для A и B приведены именованными блоками в [transactions.sql](transactions.sql). Выполняйте их слева направо. Перед каждой строкой таблицы восстановите данные командой ниже.

```bash
docker exec -i mispisit-lab02-db sh -c \
  'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql -uroot' < setup.sql
```

| Опыт | Порядок блоков |
| --- | --- |
| Грязное чтение | A `reader_dirty` → B `write_price` → A `read_price` → B `rollback` → A `read_price`, `commit`. Повторите с A `reader_committed`. |
| Неповторяемое чтение | A `reader_committed`, `read_price` → B `write_price`, `commit` → A `read_price`, `commit`. Повторите с A `reader_repeatable`. |
| Фантом | A `reader_committed`, `read_range` → B `insert_sale`, `commit` → A `read_range`, `commit`. Повторите с A `reader_repeatable`. |
| Блокировка записи | A `reader_committed` → B `write_price` → A `lock_price` (ожидает). Наблюдатель выполняет `locks` и `waits`, B делает `rollback`. A получает цену и делает `commit`. |
| Блокировка диапазона | A `reader_serial`, `read_range` → B `insert_sale_serial` (ожидает). Наблюдатель выполняет `locks` и `waits`, A повторяет `read_range` и делает `commit`. Вставка B завершается, B делает `commit`. A запускает `read_range` еще раз и видит 105. |
| Тупик | A `take_101` → B `take_102` → A `request_102` (ожидает). Наблюдатель выполняет `waits`, B отправляет `request_101`. Один из сеансов получит ошибку 1213. В другом выполните `commit` и покажите раздел `LATEST DETECTED DEADLOCK` из блока `deadlock`. |

Для короткой защиты покажите фантом на `READ COMMITTED`, повторите опыт на `REPEATABLE READ` и завершите демонстрацию тупиком. В отчете InnoDB найдите, какие строки удерживает и запрашивает каждая транзакция, и покажите строку отката.
