"""Measure nine real-estate queries in a fresh MySQL 8.0 database."""
import argparse
import hashlib
import json
import re
import statistics
import subprocess
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
MARKER = '===LAB01_SAMPLE==='
TIMING = """
SELECT '===LAB01_SAMPLE===', TIMER_WAIT / 1000000000, ROWS_EXAMINED, ROWS_SENT
FROM performance_schema.events_statements_history
WHERE THREAD_ID = PS_CURRENT_THREAD_ID() AND SQL_TEXT LIKE '/*lab01*/%'
ORDER BY EVENT_ID DESC LIMIT 1;
"""


def load_queries(name):
    for query in re.split(r"(?=^-- [A-I]\.)", (HERE / name).read_text(), flags=re.M):
        if query.strip():
            key, body = query.strip().split("\n", 1)
            yield key[3], body.strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("container", help="local MySQL container with root socket access")
    parser.add_argument("output", type=Path)
    parser.add_argument("--database", default="Lab01RealEstate")
    parser.add_argument("--repeats", type=int, default=5)
    args = parser.parse_args()
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,62}", args.database) or args.repeats < 1:
        parser.error("Use a simple database name and at least one repetition.")

    def sql(text, use_db=True):
        cli = ["docker", "exec", "-i", args.container, "mysql", "--user=root", "--batch",
               "--raw", "--skip-column-names", "--comments", "--default-character-set=utf8mb4"]
        if use_db:
            cli.append(args.database)
        process = subprocess.run(cli, input=text, capture_output=True, encoding="utf-8")
        if process.returncode:
            raise RuntimeError(process.stderr)
        return process.stdout.strip("\n")

    sql("""UPDATE performance_schema.setup_consumers SET ENABLED='YES'
           WHERE NAME='events_statements_history';""", use_db=False)
    sql(f"CREATE DATABASE `{args.database}` CHARACTER SET utf8mb4;", use_db=False)
    sql((HERE / "setup.sql").read_text())

    entities = ("City", "District", "Street", "BuildingSeries", "Agent", "Apartment", "Room", "Sale")
    population = " UNION ALL ".join(f"SELECT '{name}', COUNT(*) FROM {name}" for name in entities)
    counts = dict((k, int(v)) for k, v in
                  (line.split("\t") for line in sql(population + """
                      UNION ALL SELECT 'Active', COUNT(*) FROM Sale WHERE sold_on IS NULL;""").splitlines()))
    if counts["Apartment"] != 240_000:
        raise RuntimeError(f"Unexpected data counts: {counts}")
    integrity = sql("""
SELECT COUNT(*) FROM Apartment a
JOIN District d ON d.district_id = a.district_id
JOIN Street st ON st.street_id = a.street_id
LEFT JOIN (SELECT apartment_id, COUNT(*) AS n, SUM(area) AS area
           FROM Room GROUP BY apartment_id) r ON r.apartment_id = a.apartment_id
WHERE d.city_id <> st.city_id OR COALESCE(r.n, 0) <> a.rooms OR r.area > a.area;
""")
    if integrity != "0":
        raise RuntimeError(f"Found {integrity} apartments with inconsistent room or city data.")

    result = {"server": sql("SELECT VERSION();"), "counts": counts, "repeats": args.repeats, "modes": {}}
    expected = {}
    args.output.mkdir(parents=True, exist_ok=True)

    def profile(query):
        warm = sql(query).splitlines()
        digest = hashlib.sha256("\n".join(sorted(warm)).encode()).hexdigest()
        samples = []
        statement = "/*lab01*/ " + query
        measured = sql(query + "\n" + (statement + TIMING) * args.repeats)
        for line in measured.splitlines():
            if line.startswith(MARKER + "\t"):
                _, ms, examined, sent = line.split("\t")
                if int(sent) != len(warm):
                    raise RuntimeError("Measured query returned a different number of rows.")
                samples.append({"elapsed_ms": float(ms), "rows_examined": int(examined)})
        if len(samples) != args.repeats:
            raise RuntimeError(f"Expected {args.repeats} samples, got {len(samples)}: {measured[-1000:]}")
        actual = sql("EXPLAIN ANALYZE " + query)
        warnings = sql("EXPLAIN " + query + "\nSHOW WARNINGS;")
        if any(line.startswith("Warning\t") for line in warnings.splitlines()):
            raise RuntimeError(f"Optimizer warning for {query}: {warnings}")
        if "actual time=" not in actual:
            raise RuntimeError(f"Missing measurements in EXPLAIN ANALYZE: {actual}")
        data = {"rows": len(warm), "result_sha256": digest, "sample_rows": warm[:12],
                "samples": samples,
                "median_elapsed_ms": round(statistics.median(s["elapsed_ms"] for s in samples), 3),
                "median_examined": statistics.median(s["rows_examined"] for s in samples),
                "plan": actual.splitlines()}
        return data, actual

    with zipfile.ZipFile(args.output / "plans.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        for mode, source in [("before", "queries.sql"), ("after", "queries.sql"), ("hints", "hints.sql")]:
            if mode == "after":
                sql((HERE / "indexes.sql").read_text())
                sql("ANALYZE TABLE Apartment, Sale;")
            result["modes"][mode] = {}
            for key, query in load_queries(source):
                data, plan = profile(query)
                signature = (data["rows"], data["result_sha256"])
                if signature != expected.setdefault(key, signature):
                    raise RuntimeError(f"Query {key} changed its result in mode {mode}.")
                archive.writestr(f"{mode}/{key}.txt", plan + "\n")
                result["modes"][mode][key] = data
                print(mode, key, data["rows"], data["median_elapsed_ms"],
                      data["median_examined"], flush=True)
    (args.output / "results.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
