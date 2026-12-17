"""Reproduce the Lab 02 isolation, lock wait and deadlock experiments."""
import argparse
from contextlib import ExitStack
from pathlib import Path
from queue import Empty, Queue
import re
import subprocess
from threading import Thread
from time import monotonic, sleep

HERE = Path(__file__).resolve().parent
DATABASE = "Lab02Transactions"
END = "__lab02_command_complete__"
CLIENT = 'export MYSQL_PWD="${MYSQL_ROOT_PASSWORD-}"; exec mysql "$@"'


def read_blocks(filename):
    raw = (HERE / filename).read_text(encoding="utf-8")
    fields = re.split(r"^-- ([a-z_0-9]+)\s*$", raw, flags=re.MULTILINE)
    return {name: sql.strip() for name, sql in zip(fields[1::2], fields[2::2])}


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


class Session:
    def __init__(self, client):
        self.client = client
        self.lines = Queue()

    def __enter__(self):
        self.process = subprocess.Popen(
            self.client + ["--force", DATABASE],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            encoding="utf-8", bufsize=1,
        )
        self.reader = Thread(target=self.read_output, daemon=True)
        self.reader.start()
        self.id = int(self.execute("SET SESSION innodb_lock_wait_timeout = 15; SELECT CONNECTION_ID();")[0])
        return self

    def read_output(self):
        for line in self.process.stdout:
            self.lines.put(line.rstrip("\n"))
        self.lines.put(None)

    def send(self, sql):
        self.process.stdin.write(f"{sql}\nSELECT '{END}';\n")
        self.process.stdin.flush()

    def result(self, allow_deadlock=False):
        result = []
        deadline = monotonic() + 20
        while True:
            try:
                line = self.lines.get(timeout=max(0, deadline - monotonic()))
            except Empty as exc:
                raise RuntimeError(f"MySQL command timed out: {result}") from exc
            check(line is not None, f"MySQL disconnected: {result}")
            if line == END:
                break
            result.append(line)
        for line in result:
            if line.startswith("ERROR ") and not (allow_deadlock and line.startswith("ERROR 1213 ")):
                raise RuntimeError(line)
        return result

    def execute(self, sql, allow_deadlock=False):
        self.send(sql)
        return self.result(allow_deadlock)

    def __exit__(self, *exc):
        self.process.stdin.close()
        try:
            self.process.wait(timeout=4)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        self.reader.join(timeout=1)
        self.process.stdout.close()


def experiment(client):
    tx = read_blocks("transactions.sql")
    diagnostics = read_blocks("locks.sql")
    setup = (HERE / "setup.sql").read_text(encoding="utf-8")
    subprocess.run(client, input=setup, encoding="utf-8", check=True, timeout=30)
    log = []

    with ExitStack() as stack:
        a, b, observer = [stack.enter_context(Session(client)) for _ in range(3)]
        log += [
            f"Сервер {observer.execute('SELECT VERSION();')[0]}",
            f"Соединения A={a.id}, B={b.id}, наблюдатель={observer.id}",
        ]

        def lock_report(title, waiter, blocker):
            deadline = monotonic() + 8
            while monotonic() < deadline:
                waits = observer.execute(diagnostics["waits"])
                if any(row.startswith(f"{waiter.id}\t{blocker.id}\t") for row in waits):
                    log.extend([f"\n{title}", "WAIT\twaiting_id\tblocking_id\tindex\trequested_mode\trequested_key\theld_mode\theld_key"])
                    log.extend("WAIT\t" + line for line in waits)
                    log.append("LOCK\tconnection_id\ttable\tindex\ttype\tmode\tstatus\tkey")
                    log.extend("LOCK\t" + line for line in observer.execute(diagnostics["locks"]))
                    return waits
                sleep(0.06)
            raise RuntimeError(f"Expected wait {waiter.id} -> {blocker.id} was not observed.")

        def price_case(label, level, before_write, finish, expected):
            a.execute(tx[level])
            values = a.execute(tx["read_price"]) if before_write else []
            b.execute(tx["write_price"])
            if before_write:
                b.execute(tx[finish])
                values += a.execute(tx["read_price"])
            else:
                values += a.execute(tx["read_price"])
                b.execute(tx[finish])
                values += a.execute(tx["read_price"])
            a.execute(tx["commit"])
            check(values == expected, f"{label}: {values}")
            observer.execute("UPDATE Sale SET price = 6000000.00 WHERE apartment_id = 101;")
            log.extend(["", f"{label}\t" + " → ".join(values)])

        price_case("Грязное чтение, READ UNCOMMITTED", "reader_dirty", False,
                   "rollback", ["6200000.00", "6000000.00"])
        price_case("Грязное чтение, READ COMMITTED", "reader_committed", False,
                   "rollback", ["6000000.00", "6000000.00"])
        price_case("Неповторяемое чтение, READ COMMITTED", "reader_committed", True,
                   "commit", ["6000000.00", "6200000.00"])
        price_case("Неповторяемое чтение, REPEATABLE READ", "reader_repeatable", True,
                   "commit", ["6000000.00", "6000000.00"])

        for level, expected in [("reader_committed", ["101", "102", "104"]),
                                ("reader_repeatable", ["101", "102"])]:
            a.execute(tx[level])
            first = a.execute(tx["read_range"])
            b.execute(tx["insert_sale"] + "\n" + tx["commit"])
            second = a.execute(tx["read_range"])
            a.execute(tx["commit"])
            check(first == ["101", "102"] and second == expected, f"{level}: {first}, {second}")
            check(a.execute(tx["read_range"]) == ["101", "102", "104"], "Committed insert missing.")
            observer.execute("DELETE FROM Sale WHERE apartment_id = 104;")
            label = "READ COMMITTED" if level == "reader_committed" else "REPEATABLE READ"
            log.extend(["", f"Фантом, {label}\t" + ", ".join(first) + " → " + ", ".join(second)])

        a.execute(tx["reader_committed"])
        b.execute(tx["write_price"])
        a.send(tx["lock_price"])
        lock_report("Ожидание блокировки записи", a, b)
        b.execute(tx["rollback"])
        point = a.result()
        check(point == ["6000000.00"], f"Unexpected price after release: {point}")
        a.execute(tx["commit"])
        log.append("После ROLLBACK B цена для A\t" + point[0])

        a.execute(tx["reader_serial"])
        first = a.execute(tx["read_range"])
        b.send(tx["insert_sale_serial"])
        waits = lock_report("Ожидание блокировки диапазона, SERIALIZABLE", b, a)
        check(any("ix_sale_price" in row and "INSERT_INTENTION" in row for row in waits),
              f"Missing insert intention wait: {waits}")
        second = a.execute(tx["read_range"])
        a.execute(tx["commit"])
        b.result()
        b.execute(tx["commit"])
        new_view = a.execute(tx["read_range"])
        check(first == second == ["101", "102"] and new_view == ["101", "102", "105"],
              f"Unexpected serializable reads: {first}, {second}, {new_view}")
        log.append("Фантом, SERIALIZABLE\t" + ", ".join(second) + " → " + ", ".join(new_view))
        observer.execute("DELETE FROM Sale WHERE apartment_id = 105;")

        a.execute(tx["take_101"])
        b.execute(tx["take_102"])
        a.send(tx["request_102"])
        lock_report("Тупик перед замыканием цикла", a, b)
        b.send(tx["request_101"])
        result_a, result_b = a.result(True), b.result(True)
        victims = [name for name, result in [("A", result_a), ("B", result_b)]
                   if any(line.startswith("ERROR 1213 ") for line in result)]
        check(len(victims) == 1, f"Unexpected deadlock result: {result_a}, {result_b}")
        victim = victims[0]
        log += [f"Жертва\t{victim}", *result_a, *result_b]
        status = "\n".join(observer.execute(diagnostics["deadlock"]))
        match = re.search(r"LATEST DETECTED DEADLOCK\n-+\n([\s\S]*?)(?=\n-+\nTRANSACTIONS\n)", status)
        check(match is not None and status.count("Lab02Transactions") >= 2,
              "InnoDB monitor has no matching deadlock.")
        deadlock = "LATEST DETECTED DEADLOCK\n" + match[1].strip() + "\n"
        check(all(f"MySQL thread id {s.id}," in deadlock for s in (a, b)),
              "Deadlock report belongs to other connections.")
        (b if victim == "A" else a).execute(tx["commit"])
        prices = observer.execute("SELECT apartment_id, price FROM Sale ORDER BY apartment_id;")
        expected = ["101\t6000020.00", "102\t6500020.00"] if victim == "A" else [
            "101\t6000010.00", "102\t6500010.00"]
        check(prices == expected + ["103\t8000000.00"], f"Unexpected prices after deadlock: {prices}")
        log += ["Цены после COMMIT выжившей транзакции", *prices]

    subprocess.run(client, input=setup, encoding="utf-8", check=True, timeout=30)
    return "\n".join(log) + "\n", deadlock


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--container", default="mispisit-lab02-db")
    parser.add_argument("--output", type=Path, default=HERE / "run")
    args = parser.parse_args()
    client = [
        "docker", "exec", "-i", args.container, "sh", "-c", CLIENT, "mysql",
        "-uroot", "--default-character-set=utf8mb4", "--batch", "--raw",
        "--skip-column-names", "--unbuffered", "--skip-reconnect",
    ]
    log, deadlock = experiment(client)
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "experiment.txt").write_text(log, encoding="utf-8")
    (args.output / "deadlock.txt").write_text(deadlock, encoding="utf-8")
    print(log, end="")


if __name__ == "__main__":
    main()
