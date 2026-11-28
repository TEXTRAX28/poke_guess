"""Run schema migrations and retention on the configured game database."""

import argparse

from .database import Database, LATEST, location


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    migration = actions.add_parser("migrate")
    migration.add_argument("--target", type=int, default=LATEST, choices=range(LATEST + 1))
    actions.add_parser("expire")
    args = parser.parse_args()
    if args.action == "migrate":
        print("Database schema version", Database(location()).migrate(args.target))
    else:
        from engine import Engine
        from .accounts import Accounts
        from .identity import Identity
        print("Expired anonymous profiles:", Identity(Accounts(Engine(location()))).expire())


if __name__ == "__main__":
    main()
