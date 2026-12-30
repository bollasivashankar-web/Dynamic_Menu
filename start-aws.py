"""Launch Docker with a temporary session from the host AWS CLI."""

import argparse
import json
import os
import subprocess
import time
from datetime import datetime
from pathlib import Path
from tempfile import NamedTemporaryFile


def refresh():
    result = subprocess.run(
        [
            "aws",
            "--profile",
            "customer-app",
            "--region",
            "us-east-1",
            "configure",
            "export-credentials",
            "--format",
            "process",
        ],
        check=False,
        stdout=subprocess.PIPE,
    )
    if result.returncode:
        raise SystemExit("Sign in with aws login --profile customer-app and run again.")
    session = json.loads(result.stdout)
    if not session.get("SessionToken") or not session.get("Expiration"):
        raise SystemExit("A temporary AWS session is required.")
    directory = (
        Path(os.environ.get("LOCALAPPDATA", Path.home()))
        / "AI-Knowledge"
        / "docker-session"
    )
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    # Publish the session atomically. The API can only read this dedicated folder.
    with NamedTemporaryFile(dir=directory, delete=False) as f:
        f.write(result.stdout)
    Path(f.name).replace(directory / "session.json")
    print("AWS session expires", session["Expiration"], flush=True)
    return datetime.fromisoformat(session["Expiration"]).timestamp()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--watch",
        action="store_true",
        help="Keep renewing while the AWS CLI login is valid",
    )
    args = parser.parse_args()
    os.chdir(Path(__file__).resolve().parent)
    expires = refresh()
    subprocess.run(["docker", "compose", "up", "-d", "--build", "--wait"], check=True)
    print("Open http://localhost:8080/", flush=True)
    while args.watch:
        time.sleep(max(60, expires - time.time() - 300))
        expires = refresh()


if __name__ == "__main__":
    main()
