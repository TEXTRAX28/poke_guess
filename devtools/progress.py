"""Local-only developer seed for a chosen family's XP."""

import argparse
import os

from battle.accounts import Accounts
from battle.config import RULES
from battle.database import location
from engine import Engine, GameError


def set_xp(accounts, player, root, xp):
    if not 0 <= xp <= (RULES["MAX_LEVEL"] - 1) * RULES["XP_PER_LEVEL"]:
        raise GameError(422, "Choose XP in the configured level range.")
    with accounts.engine.database.transaction() as db:
        accounts.lock_player(db, player)
        accounts.choose_partner(db, player, root)
        db.execute("""UPDATE partners SET xp_total=?,updated_at=?,version=version+1
                      WHERE player_id=? AND root_species_id=?""", (xp, accounts.clock(), player, root))
        return accounts.profile(db, player)


def main():
    if os.getenv("POKEGUESS_ENV") != "development":
        raise SystemExit("Use a local development database.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["set-xp", "seed"])
    parser.add_argument("--player")
    parser.add_argument("--root", type=int, default=RULES["DEFAULT_PARTNER_ROOT"])
    parser.add_argument("--xp", type=int, default=0)
    args = parser.parse_args()
    accounts = Accounts(Engine(location()))
    if args.command == "set-xp" and not args.player:
        parser.error("set-xp needs the player ID from /api/v1/me")
    with accounts.engine.database.transaction() as db:
        player = args.player or accounts.new_player(db)
    profile = set_xp(accounts, player, args.root, args.xp)
    print("Player", player, "level", profile["activePartner"]["level"], "XP", profile["activePartner"]["xpTotal"])


if __name__ == "__main__":
    main()
