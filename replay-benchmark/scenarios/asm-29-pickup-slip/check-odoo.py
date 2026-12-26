"""Run external ASM-29 assertions on an isolated Odoo database."""

import argparse
import os
from pathlib import Path
import subprocess
import tempfile
import time
import uuid

ODOO = "odoo@sha256:c30b26d599d06c2fe9ce5c215725f034ad7636326b4f9ce2469eabb5e59ea1a3"
POSTGRES = "postgres@sha256:87c8b42f423b45d5247e6aa8fdb2e7762fec164c68a50fe3eb07e7bfcaf4dbcf"
OCA = "3aba25158f6f3a232be08fe595efa8a3fd61e95b"
HERE = Path(__file__).resolve().parent


def check(repo, require_vehicle):
    if not (repo / "asm_warehouse" / "__manifest__.py").is_file():
        raise SystemExit("Expected an asm_warehouse checkout")
    context = subprocess.check_output(["docker", "context", "show"], text=True, timeout=15).strip()
    env = {key: value for key, value in os.environ.items() if key != "DOCKER_HOST"}
    prefix = ["docker", "--context", context]
    endpoint = subprocess.check_output(
        [*prefix, "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
        env=env, text=True, timeout=15,
    ).strip()
    if not endpoint.startswith("unix://"):
        raise SystemExit("ASM-29 requires a local Docker Unix socket; refusing a remote Docker context")

    def docker(*args, **kwargs):
        kwargs.setdefault("timeout", 30)
        return subprocess.run([*prefix, *args], env=env, **kwargs)

    docker("info", "--format", "Docker server {{.ServerVersion}}", check=True, timeout=15)
    scope = f"asm29-replay-{uuid.uuid4().hex[:12]}"
    network = scope
    database = f"{scope}-db"
    app = f"{scope}-app"
    with tempfile.TemporaryDirectory(prefix="asm29-oca-") as directory:
        root = Path(directory)
        archive = root / "web.tar.gz"
        subprocess.run(["curl", "-q", "--fail", "--silent", "--show-error", "--location",
                        "--max-time", "75", "--output", archive,
                        f"https://codeload.github.com/OCA/web/tar.gz/{OCA}"], check=True, timeout=80)
        subprocess.run(["tar", "-xzf", archive, "-C", root, "--strip-components=1"], check=True, timeout=30)
        try:
            docker("network", "create", "--internal", network, check=True, stdout=subprocess.DEVNULL)
            docker("run", "-d", "--name", database, "--network", network, "--network-alias", "db",
                   "--tmpfs", "/var/lib/postgresql/data",
                   "-e", "POSTGRES_DB=postgres", "-e", "POSTGRES_USER=odoo", "-e", "POSTGRES_PASSWORD=odoo",
                   POSTGRES, check=True, stdout=subprocess.DEVNULL, timeout=90)
            for _ in range(40):
                ready = docker("exec", database, "pg_isready", "-h", "db", "-U", "odoo", "-d", "postgres",
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
                if ready.returncode == 0:
                    break
                time.sleep(1)
            else:
                raise RuntimeError("Disposable PostgreSQL did not become ready")

            common = ("run", "--rm", "-i", "--name", app, "--network", network,
                      "-v", f"{repo / 'asm_warehouse'}:/mnt/extra-addons/asm_warehouse:ro",
                      "-v", f"{root / 'web_company_color'}:/mnt/extra-addons/web_company_color:ro",
                      "-e", f"ASM29_REQUIRE_VEHICLE={int(require_vehicle)}", ODOO)
            args = ("-d", "asm29_replay", "--db_host=db", "--db_user=odoo", "--db_password=odoo",
                    "--no-http", "--max-cron-threads=0")
            docker(*common, "odoo", *args, "-i", "asm_warehouse", "--without-demo=true", "--stop-after-init",
                   "--log-level=warn", check=True, timeout=210, stdin=subprocess.DEVNULL)
            with (HERE / "odoo-assertions.py").open("rb") as assertions:
                graded = docker(*common, "odoo", "shell", *args, "--log-level=warn",
                                stdin=assertions, timeout=120)
                if graded.returncode == 10:
                    raise SystemExit(10)
                graded.check_returncode()
        finally:
            # Remove only this invocation's named resources.
            for cleanup in [("rm", "-fv", app, database), ("network", "rm", network)]:
                try:
                    docker(*cleanup, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
                except subprocess.TimeoutExpired:
                    print(f"Cleanup timed out for {scope}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require-vehicle", action="store_true", help="Also grade the booked vehicle label from the follow-up")
    check(Path.cwd().resolve(), parser.parse_args().require_vehicle)
