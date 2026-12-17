"""Start the two MySQL nodes, run the replication demonstration, or verify its final state."""
import argparse
import os
from pathlib import Path
import re
import secrets
import subprocess
from time import monotonic, sleep

HERE = Path(__file__).resolve().parent
PASSWORDS = ("LAB03_ROOT_PASSWORD", "LAB03_VIEWER_PASSWORD", "LAB03_REPLICATION_PASSWORD")
CHANNEL = "FOR CHANNEL 'rental'"
MYSQL = 'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql --default-character-set=utf8mb4 -uroot "$@"'
GTID_FORMAT = re.compile(r"[0-9a-f:,\s-]*")


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def initialize_passwords():
    path = HERE / ".env"
    if not path.exists():
        with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as out:
            for name in PASSWORDS:
                out.write(f"{name}={secrets.token_hex(16)}\n")
    passwords = {}
    for line in path.read_text().splitlines():
        name, _, value = line.partition("=")
        if name in PASSWORDS:
            pattern = r"[a-f0-9]{32}" if name == "LAB03_REPLICATION_PASSWORD" else r"[a-f0-9]{32,36}"
            require(re.fullmatch(pattern, value), f"Invalid value in .env for {name}.")
            passwords[name] = value
    require(passwords.keys() == set(PASSWORDS), "The .env file is missing required passwords.")
    return passwords


class Lab:
    def __init__(self):
        self.passwords = initialize_passwords()
        self.compose = ["docker", "compose", "--env-file", str(HERE / ".env"), "-f", str(HERE / "compose.yaml")]
        self.log = []

    def sql(self, node, statement, *options):
        command = self.compose + [
            "exec", "-T", node, "sh", "-c", MYSQL, "mysql",
            "--batch", "--raw", "--skip-column-names", *options,
        ]
        result = subprocess.run(command, input=statement + "\n", encoding="utf-8",
                                capture_output=True, timeout=40)
        if result.returncode:
            error = result.stderr
            for secret in self.passwords.values():
                error = error.replace(secret, "<hidden>")
            raise RuntimeError(f"{node}: {error.strip()}")
        return result.stdout.strip()

    def file(self, node, name):
        statement = (HERE / name).read_text(encoding="utf-8")
        return self.sql(node, statement.replace("__REPLICATION_PASSWORD__",
                                                self.passwords["LAB03_REPLICATION_PASSWORD"]))

    def status(self):
        raw = self.sql("replica", "SHOW REPLICA STATUS\\G", "--column-names")
        fields = {}
        for line in raw.splitlines():
            key, separator, value = line.strip().partition(":")
            if separator and re.fullmatch(r"[A-Za-z_]+", key):
                fields[key] = value.strip()
        return fields

    def gtid(self):
        value = self.sql("source", "SELECT @@GLOBAL.gtid_executed;")
        require(GTID_FORMAT.fullmatch(value), "Unexpected GTID format.")
        return value

    def wait_applied(self, target):
        result = self.sql("replica", f"SELECT WAIT_FOR_EXECUTED_GTID_SET('{target}', 20);")
        if result != "0":
            raise RuntimeError(f"GTID {target} not applied: {self.status()}")

    def snapshot(self, node):
        return self.sql(node, (HERE / "snapshot.sql").read_text(encoding="utf-8"),
                        "--table", "--column-names")

    def checkpoint(self, title, presence, *, compare=True):
        target = self.gtid()
        if compare:
            self.wait_applied(target)
        source, replica = (self.snapshot(node) for node in ("source", "replica"))
        if compare:
            require(source == replica, f"Source and replica differ at {title}.")
        for node, ids in zip(("source", "replica"), presence):
            result = self.sql(node, """USE rental_agency;
SELECT EXISTS(SELECT 1 FROM property WHERE property_id = 103),
       EXISTS(SELECT 1 FROM lease WHERE lease_id = 502),
       EXISTS(SELECT 1 FROM property WHERE property_id = 104);""")
            require(result == ids, f"{title}: unexpected identifiers on {node}: {result}")
        self.log.extend([f"\n{title}", f"GTID источника: {target}", "Источник", source])
        self.log.append("Реплика: наборы данных совпадают" if compare else "Реплика\n" + replica)
        return target

    def configure(self):
        subprocess.run(self.compose + ["up", "-d", "--wait", "--wait-timeout", "90"], check=True, timeout=130)
        exists = self.sql("source", """SELECT COUNT(*) FROM information_schema.schemata
WHERE schema_name = 'rental_agency';""") == "1"
        if exists:
            self.verify()
            initial_properties = self.sql("source", "SELECT * FROM rental_agency.property ORDER BY property_id;")
            initial_leases = self.sql("source", "SELECT lease_id FROM rental_agency.lease ORDER BY lease_id;")
            require(initial_properties == "101\t1\tул. Садовая, 12\t45000\n102\t2\tул. Лесная, 8\t41000"
                    and initial_leases == "501", "The lab has already changed. Use --verify or start a fresh Compose project.")
            return
        if not self.status():
            self.file("source", "source.sql")
            secret = self.passwords["LAB03_VIEWER_PASSWORD"]
            for node in ("source", "replica"):
                self.sql(node, f"""SET SESSION sql_log_bin = 0;
CREATE USER IF NOT EXISTS 'lab03'@'%' IDENTIFIED BY '{secret}';
GRANT SELECT ON rental_agency.* TO 'lab03'@'%';""")
            self.file("replica", "replica.sql")
        else:
            self.sql("replica", f"START REPLICA {CHANNEL};")
        self.file("source", "schema.sql")

    def verify(self):
        self.wait_applied(self.gtid())
        replica = self.status()
        expected = {"Source_Host": "source", "Source_SSL_Allowed": "Yes", "Channel_Name": "rental",
                    "Auto_Position": "1", "Replica_IO_Running": "Yes", "Replica_SQL_Running": "Yes",
                    "Last_IO_Errno": "0", "Last_SQL_Errno": "0"}
        for name, value in expected.items():
            require(replica.get(name) == value, f"{name}: expected {value}, got {replica.get(name)}")
        require(self.sql("replica", "SELECT @@GLOBAL.super_read_only;") == "1", "Replica is writable.")
        require(self.snapshot("source") == self.snapshot("replica"), "Final snapshots differ.")
        return "\n".join(f"{key}: {replica[key]}" for key in expected)

    def demonstrate(self):
        self.configure()
        for node in ("source", "replica"):
            self.log.append(node + "\t" + self.sql(node, """SELECT VERSION(), @@server_id,
@@gtid_mode, @@binlog_format, @@super_read_only;"""))
        empty = "0\t0\t0"
        present = "1\t1\t0"
        self.checkpoint("1. Исходные данные после синхронизации", (empty, empty))

        demo = re.split(r"^-- (insert|update|delete|ddl|rollback)[ \t]*$",
                        (HERE / "demo.sql").read_text(encoding="utf-8"), flags=re.M)
        blocks = dict(zip(demo[1::2], demo[2::2]))

        def modify(name):
            self.sql("source", "USE rental_agency;\n" + blocks[name])

        self.sql("replica", f"STOP REPLICA SQL_THREAD {CHANNEL};")
        try:
            modify("insert")
            target = self.gtid()
            deadline = monotonic() + 15
            while monotonic() < deadline:
                status = self.status()
                got = status.get("Retrieved_Gtid_Set", "")
                if got and self.sql("replica", f"SELECT GTID_SUBSET('{target}', '{got}');") == "1":
                    break
                sleep(0.15)
            else:
                raise RuntimeError("The receiver did not retrieve the insert transaction.")
            require(status["Replica_IO_Running"] == "Yes" and status["Replica_SQL_Running"] == "No",
                    f"Unexpected paused channel state: {status}")
            self.log.append("\nПолучение событий: Yes, применение: No. GTID вставки получен.")
            self.checkpoint("2. INSERT, применение приостановлено", (present, empty), compare=False)
        finally:
            self.sql("replica", f"START REPLICA SQL_THREAD {CHANNEL};")
        self.checkpoint("3. INSERT после возобновления применения", (present, present))

        modify("update")
        self.checkpoint("4. UPDATE платы и статуса", (present, present))
        result = self.sql("replica", """USE rental_agency;
SELECT p.monthly_rent_rub, l.status FROM property p JOIN lease l USING(property_id)
WHERE p.property_id = 103 AND l.lease_id = 502;""")
        require(result == "40000\tsigned", "Unexpected rental terms after UPDATE.")

        modify("delete")
        self.checkpoint("5. DELETE договора и объекта", (empty, empty))
        modify("ddl")
        before_rollback = self.checkpoint("6. ALTER TABLE и заполнение залога", (empty, empty))
        for node in ("source", "replica"):
            column = self.sql(node, """SELECT DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT
FROM information_schema.columns WHERE TABLE_SCHEMA = 'rental_agency'
  AND TABLE_NAME = 'property' AND COLUMN_NAME = 'deposit_rub';""")
            require(column == "int\tNO\t0", f"Wrong column definition on {node}.")
            values = self.sql(node, "SELECT deposit_rub FROM rental_agency.property ORDER BY property_id;")
            require(values == "20000\n0", f"Wrong deposits on {node}.")
        self.log.append("deposit_rub: int, NOT NULL, DEFAULT 0 на обоих узлах.")

        modify("rollback")
        after_rollback = self.checkpoint("7. ROLLBACK вставки объявления 104", (empty, empty))
        require(before_rollback == after_rollback, "An unexpected GTID was assigned after ROLLBACK.")
        self.log.extend(["\nИтоговое состояние репликации", self.verify()])
        return "\n".join(self.log) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", action="store_true", help="inspect the running lab without writes")
    parser.add_argument("--output", type=Path, default=HERE / "experiment.txt")
    args = parser.parse_args()
    lab = Lab()
    if args.verify:
        print(lab.verify())
        print(lab.snapshot("replica"))
    else:
        evidence = lab.demonstrate()
        args.output.write_text(evidence, encoding="utf-8")
        print(evidence, end="")


if __name__ == "__main__":
    main()
