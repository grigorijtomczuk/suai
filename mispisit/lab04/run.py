"""Initialize, synchronize, and verify three MySQL nodes for Lab 04."""
import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
from queue import Empty, Queue
import re
import secrets
import subprocess
from threading import Thread

HERE = Path(__file__).resolve().parent
SUBSCRIBERS = {"north": "N", "south": "S"}
NODES = ("office", *SUBSCRIBERS)
PASSWORD_KEYS = ("LAB04_ROOT_PASSWORD", "LAB04_VIEWER_PASSWORD")
MARKER = "__lab04_statement_finished__"
MYSQL = 'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql "$@"'
OFFER_COLUMNS = "offer_id, district_code, address, rent_rub, status, revision"
OFFERS = f"SELECT {OFFER_COLUMNS} FROM offer ORDER BY offer_id;"
OUTBOX = """SELECT o.offer_id, o.district_code, o.address, o.rent_rub,
       o.status, q.change_id, q.base_revision
FROM pending_change q JOIN offer o USING (offer_id)
ORDER BY o.offer_id;"""
RECEIPTS = """SELECT subscriber_name, offer_id, base_revision, office_revision,
       result_revision, proposed_rent, accepted_rent, proposed_status,
       accepted_status, decision
FROM merge_receipt ORDER BY subscriber_name, offer_id, resolved_at;"""


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def passwords():
    path = HERE / ".env"
    if not path.exists():
        with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as out:
            for name in PASSWORD_KEYS:
                out.write(f"{name}={secrets.token_hex(18)}\n")
    items = dict(line.split("=", 1) for line in path.read_text().splitlines() if "=" in line)
    for name in PASSWORD_KEYS:
        require(re.fullmatch(r"[a-f0-9]{36}", items.get(name, "")), f"Invalid {name} in .env")
    return items


def literal(value):
    if isinstance(value, int):
        return str(value)
    return f"CONVERT(X'{value.encode('utf-8').hex()}' USING utf8mb4)"


class Lab:
    def __init__(self):
        self.passwords = passwords()
        self.compose = ["docker", "compose", "--env-file", str(HERE / ".env"), "-f", str(HERE / "compose.yaml")]

    def command(self, node):
        return self.compose + [
            "exec", "-T", node, "sh", "-c", MYSQL, "mysql", "-uroot",
            "--default-character-set=utf8mb4", "--batch", "--raw",
            "--skip-column-names", "--unbuffered", "--skip-reconnect",
        ]

    def sql(self, node, text, *, database=True, table=False):
        command = self.command(node)
        if table:
            command += ["--table", "--column-names"]
        if database:
            command.append("rental_merge")
        result = subprocess.run(command, input=text + "\n", encoding="utf-8",
                                capture_output=True, timeout=40)
        if result.returncode:
            error = result.stderr
            for key in PASSWORD_KEYS:
                error = error.replace(self.passwords[key], "<hidden>")
            raise RuntimeError(f"{node}: {error.strip()}")
        return result.stdout.strip()

    @contextmanager
    def branch_transaction(self, node):
        """Keep row and range locks on this branch until its pull is committed."""
        process = subprocess.Popen(
            self.command(node) + ["rental_merge"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, encoding="utf-8", bufsize=1,
        )
        lines = Queue()

        def read_output():
            for line in process.stdout:
                lines.put(line.rstrip("\n"))
            lines.put(None)

        reader = Thread(target=read_output, daemon=True)
        reader.start()

        def execute(text):
            process.stdin.write(f"{text}\nSELECT '{MARKER}';\n")
            process.stdin.flush()
            result = []
            while True:
                try:
                    line = lines.get(timeout=30)
                except Empty as exc:
                    raise RuntimeError(f"{node}: timed out waiting for MySQL") from exc
                if line == MARKER:
                    return result
                require(line is not None, f"{node}: MySQL disconnected: {result}")
                result.append(line)

        try:
            execute("""SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;
SELECT offer_id FROM offer FORCE INDEX (PRIMARY) ORDER BY offer_id FOR UPDATE;""")
            yield execute
            execute("COMMIT;")
        finally:
            # Disconnecting with an open transaction rolls back its partial imports.
            process.stdin.close()
            try:
                process.wait(timeout=4)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            reader.join(timeout=1)
            process.stdout.close()

    def initialize(self):
        subprocess.run(self.compose + ["up", "-d", "--wait", "--wait-timeout", "90"],
                       check=True, timeout=130)
        states = [self.sql(node, "SELECT COUNT(*) FROM information_schema.schemata "
                           "WHERE schema_name = 'rental_merge';", database=False) for node in NODES]
        require(states == ["0", "0", "0"],
                "The lab database already exists. Use sync/status, or select a fresh Compose project.")
        schema = (HERE / "schema.sql").read_text(encoding="utf-8")
        for node in NODES:
            revision = "1" if node == "office" else "0"
            self.sql(node, schema.replace("__REVISION_DEFAULT__", revision), database=False)
            secret = self.passwords["LAB04_VIEWER_PASSWORD"]
            self.sql(node, f"""CREATE USER IF NOT EXISTS 'lab04'@'%' IDENTIFIED BY '{secret}';
GRANT SELECT ON rental_merge.* TO 'lab04'@'%';""")
        self.sql("office", (HERE / "office.sql").read_text(encoding="utf-8"))
        self.sql("office", (HERE / "seed.sql").read_text(encoding="utf-8"))
        branch_schema = (HERE / "branch.sql").read_text(encoding="utf-8")
        for node, district in SUBSCRIBERS.items():
            name = {"N": "Северный", "S": "Южный"}[district]
            self.sql(node, f"INSERT INTO district VALUES ({literal(district)}, {literal(name)});")
            self.sql(node, branch_schema.replace("__DISTRICT__", district))

    def fragment(self, subscriber):
        return self.sql("office", f"""SELECT JSON_ARRAY({OFFER_COLUMNS})
FROM offer
WHERE district_code = (SELECT district_code FROM subscriber
                       WHERE subscriber_name = {literal(subscriber)})
ORDER BY offer_id;""")

    def sync(self, subscriber, *, exercise_retry=False):
        pushed = 0
        with self.branch_transaction(subscriber) as branch:
            pending = branch("""SELECT JSON_ARRAY(q.change_id, o.offer_id, o.district_code,
    q.base_revision, o.address, o.rent_rub, o.status)
FROM pending_change q JOIN offer o USING (offer_id)
ORDER BY o.offer_id;""")
            for row in pending:
                change_id, *offer = json.loads(row)
                arguments = ", ".join(map(literal, (change_id, subscriber, *offer)))
                call = f"CALL apply_offer_change({arguments});"
                self.sql("office", call)
                if exercise_retry:
                    self.sql("office", call)
                pushed += 1

            authoritative = self.fragment(subscriber).splitlines()
            load = []
            for row in authoritative:
                values = ", ".join(map(literal, json.loads(row)))
                load.append(f"""INSERT INTO offer ({OFFER_COLUMNS})
VALUES ({values}) AS incoming
ON DUPLICATE KEY UPDATE address = incoming.address, rent_rub = incoming.rent_rub,
  status = incoming.status, revision = incoming.revision;""")
            branch("SET @merge_import = 1;\n" + "\n".join(load) + "\nDELETE FROM pending_change;")
        return pushed, len(authoritative)

    def verify_fragments(self):
        for node in SUBSCRIBERS:
            actual = self.sql(node, f"SELECT JSON_ARRAY({OFFER_COLUMNS}) FROM offer ORDER BY offer_id;")
            require(actual == self.fragment(node), f"{node}: branch and office fragment differ")
            require(self.sql(node, "SELECT COUNT(*) FROM pending_change;") == "0",
                    f"{node}: pending changes remain")

    def snapshots(self):
        return "\n\n".join(node + "\n" + self.sql(node, OFFERS, table=True) for node in NODES)

    def demonstrate(self):
        self.initialize()
        log = ["MySQL " + self.sql("office", "SELECT VERSION();"), "\n1. Исходная синхронизация"]
        for node in SUBSCRIBERS:
            require(self.sync(node) == (0, 2), f"{node}: wrong initial fragment")
        self.verify_fragments()
        log.append(self.snapshots())

        try:
            self.sql("north", """INSERT INTO offer (offer_id, district_code, address, rent_rub, status)
VALUES ('S-299', 'S', 'ул. Пробная, 1', 35000, 'available');""")
        except RuntimeError as error:
            require("ERROR 3819" in str(error) and "ck_subscriber_district" in str(error), str(error))
            log.append("\nПопытка вставить объект Южного района в северном филиале"
                       "\n" + str(error))
        else:
            raise RuntimeError("The branch accepted an offer outside its district.")

        demo = re.split(r"^-- (north|south|office)[ \t]*$",
                        (HERE / "demo.sql").read_text(encoding="utf-8"), flags=re.M)
        for node, statements in zip(demo[1::2], demo[2::2]):
            self.sql(node, statements)
        require(self.sql("office", """SELECT rent_rub, revision FROM offer WHERE offer_id = 'N-101';""")
                == "46000\t2", "Office price before merge is incorrect.")
        require(self.sql("north", """SELECT rent_rub, revision FROM offer WHERE offer_id = 'N-101';""")
                == "43500\t1", "Branch conflict was not reproduced.")
        require(self.sql("office", "SELECT COUNT(*) FROM offer WHERE offer_id = 'S-203';") == "0",
                "The offline insert unexpectedly reached the office.")
        log.extend(["\n2. После автономных изменений, до слияния", self.snapshots()])
        for node in SUBSCRIBERS:
            log.append(node + ", очередь изменений\n" + self.sql(node, OUTBOX, table=True))

        for node, expected in (("north", (2, 2)), ("south", (2, 3))):
            require(self.sync(node, exercise_retry=True) == expected, f"{node}: unexpected merge counts")
        self.verify_fragments()

        count = self.sql("office", "SELECT COUNT(*) FROM merge_receipt;")
        require(count == "4", f"Duplicate or missing receipts after retries: {count}")
        history = self.sql("office", RECEIPTS).splitlines()
        expected = [
            "north\tN-101\t1\t2\t2\t43500\t46000\tavailable\tavailable\toffice_wins",
            "north\tN-102\t1\t1\t2\t38000\t38000\trented\trented\tapplied",
            "south\tS-201\t1\t1\t2\t45000\t45000\twithdrawn\twithdrawn\tapplied",
            "south\tS-203\t0\t0\t1\t41000\t41000\tavailable\tavailable\tinserted",
        ]
        require(history == expected, f"Unexpected merge decisions: {history}")
        final = self.sql("office", """SELECT offer_id, rent_rub, status, revision
FROM offer ORDER BY offer_id;""").splitlines()
        require(final == ["N-101\t46000\tavailable\t2", "N-102\t38000\trented\t2",
                          "S-201\t45000\twithdrawn\t2", "S-202\t39500\tavailable\t2",
                          "S-203\t41000\tavailable\t1"], f"Wrong final dataset: {final}")
        log.extend(["\n3. После слияния", self.snapshots(),
                    "\nЖурнал принятых решений", self.sql("office", RECEIPTS, table=True)])
        for node, expected in (("north", (0, 2)), ("south", (0, 3))):
            require(self.sync(node) == expected, f"{node}: repeated synchronization failed")
        self.verify_fragments()
        require(self.sql("office", "SELECT COUNT(*) FROM merge_receipt;") == count,
                "Empty synchronization created extra receipts.")
        log.append("\nПовторная отправка тех же четырех UUID и повторная синхронизация "
                   "не создали новых записей журнала и версий.")
        return "\n".join(log) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", nargs="?", choices=("demo", "sync", "status"), default="demo")
    parser.add_argument("--branch", choices=tuple(SUBSCRIBERS))
    parser.add_argument("--output", type=Path, default=HERE / "experiment.txt")
    args = parser.parse_args()
    lab = Lab()
    if args.command == "demo":
        evidence = lab.demonstrate()
        args.output.write_text(evidence, encoding="utf-8")
        print(evidence, end="")
    elif args.command == "sync":
        nodes = (args.branch,) if args.branch else tuple(SUBSCRIBERS)
        for node in nodes:
            pushed, rows = lab.sync(node)
            print(f"{node}: заявок на слияние {pushed}, строк в полученном фрагменте {rows}")
    else:
        print(lab.snapshots())
        print("\n" + lab.sql("office", RECEIPTS, table=True))


if __name__ == "__main__":
    main()
