"""Start PokeGuess locally or prepare a daily definition ahead of the UTC reset."""
import argparse
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    task = parser.add_mutually_exclusive_group()
    task.add_argument("--prepare-day", metavar="YYYY-MM-DD", help="Freeze a daily puzzle and exit")
    task.add_argument("--void-day", metavar="YYYY-MM-DD", help="Withdraw a faulty daily for all players")
    parser.add_argument("--reason", help="Public explanation for withdrawing a daily")
    args = parser.parse_args()
    if bool(args.void_day) != bool(args.reason and args.reason.strip()):
        parser.error("--void-day and a nonempty --reason must be supplied together")
    if args.prepare_day or args.void_day:
        from engine import Engine
        path = Path(os.getenv("POKEGUESS_DB") or os.getenv("RARE_ATLAS_DB") or ROOT / "var/game.sqlite3")
        engine = Engine(path, rounds=int(os.getenv("RARE_ATLAS_ROUNDS", "7")),
                        seconds=int(os.getenv("RARE_ATLAS_SECONDS", "25")))
        if args.prepare_day:
            engine.prepare_day(args.prepare_day)
            print(f"Daily mix prepared for {args.prepare_day} UTC.")
        else:
            engine.void_day(args.void_day, args.reason.strip())
            print(f"Daily mix withdrawn for {args.void_day} UTC.")
    else:
        import uvicorn
        uvicorn.run("server:app", host="127.0.0.1", port=args.port, access_log=False)
