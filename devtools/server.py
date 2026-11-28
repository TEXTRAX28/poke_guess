"""Source checkout development routes. The public game archive excludes this directory."""

from datetime import datetime, timezone
from fastapi import APIRouter, Request
from pydantic import Field

from battle.account_http import Input
from .progress import set_xp

router = APIRouter(prefix="/api/v1/dev", include_in_schema=False)


class Seed(Input):
    rootSpeciesId: int = Field(ge=1, le=649)
    xpTotal: int = Field(ge=0)


@router.post("/seed-xp")
def seed(req: Request, body: Seed):
    return set_xp(req.app.state.accounts, req.state.guest, body.rootSpeciesId, body.xpTotal)


@router.post("/reset-today")
def reset_today(req: Request, body: Input):
    accounts, player = req.app.state.accounts, req.state.guest
    day = datetime.fromtimestamp(accounts.clock(), timezone.utc).date().isoformat()
    with accounts.engine.database.transaction() as db:
        accounts.lock_player(db, player)
        for table in ("battle_forms", "battle_move_choices", "battle_abandoned", "battle_turns"):
            db.execute(f"DELETE FROM {table} WHERE battle IN (SELECT id FROM battles WHERE guest=? AND mode='daily' AND day=?)",
                       (player, day))
        db.execute("DELETE FROM battles WHERE guest=? AND mode='daily' AND day=?", (player, day))
        db.execute("DELETE FROM daily_completions WHERE player_id=? AND day=?", (player, day))
        db.execute("DELETE FROM daily_answer_credits WHERE player_id=? AND day=?", (player, day))
    return {"cleared": True}
