# ЛР № 3. Репликация транзакций

Пункт 1.6 новой методички, вариант 55. База агентства по аренде жилья `rental_agency` работает на двух узлах MySQL 8.0.46 в Docker. Источник передает события журнала по каналу `rental`, реплика принимает их и применяет.

## Запуск

Выполните из каталога лабораторной работы с запущенным Docker Desktop.

```bash
python3 run.py
```

Первый запуск создает локальный файл `.env` с паролями, запускает контейнеры, настраивает канал и выполняет проверку. Полные снимки данных и состояние канала сохраняются в [experiment.txt](experiment.txt).

Для уже развернутого стенда выполните

```bash
docker compose up -d --wait
python3 run.py --verify
```

Источник доступен на `127.0.0.1:3309`, реплика — на `127.0.0.1:3310`. Для просмотра обоих узлов используйте базу `rental_agency` и пользователя `lab03`. Пароль можно посмотреть локально.

```bash
docker compose exec -T source printenv LAB03_VIEWER_PASSWORD
```

Повторить полный эксперимент в новом проекте можно на свободных локальных портах.

```bash
COMPOSE_PROJECT_NAME=mispisit-lab03-replay LAB03_SOURCE_PORT=3311 \
  LAB03_REPLICA_PORT=3312 python3 run.py --output /tmp/lab03-replay.txt
```

## Демонстрация

Откройте [experiment.txt](experiment.txt) и начните с шагов 2 и 3. Объект 103 и договор 502 записаны одной транзакцией. Сначала реплика уже получила их GTID, но поток применения на паузе и строк еще нет. После возобновления обе строки появились. Затем покажите изменение платы и статуса, удаление связанной пары, добавление столбца залога и откат вставки объекта 104.

Для просмотра канала и данных в реальном времени выполните `python3 run.py --verify`. Для повторения команд вручную откройте по одному терминалу источника и реплики, заменив имя сервиса в команде.

```bash
docker compose exec source sh -c 'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql --default-character-set=utf8mb4 -uroot rental_agency'
```

На реплике покажите состояние канала командой `SHOW REPLICA STATUS FOR CHANNEL 'rental'\G`. Поля `Replica_IO_Running` и `Replica_SQL_Running` должны быть равны `Yes`, а `Last_IO_Errno` и `Last_SQL_Errno` — `0`. На свежем стенде порядок операций задан в [demo.sql](demo.sql), схема и начальные строки — в [schema.sql](schema.sql), настройки канала — в [source.sql](source.sql) и [replica.sql](replica.sql).
