from typing import Annotated, Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from .accounts import LEGACY_PARTNER_MAX


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Name(Input):
    name: str = Field(min_length=1, max_length=60)


class Import(Input):
    trainerName: str | None = Field(default=None, min_length=1, max_length=60)
    partnerSpeciesId: int | None = Field(default=None, ge=1, le=LEGACY_PARTNER_MAX)
    discoveries: list[Annotated[int, Field(ge=1, le=1025)]] = Field(default_factory=list, max_length=1025)


class Partner(Input):
    rootSpeciesId: int = Field(ge=1, le=649)


class Branch(Input):
    toSpeciesId: int = Field(ge=1, le=649)


class Recovery(Input):
    code: str = Field(min_length=1, max_length=64)


class DeleteConfirmation(Input):
    confirmation: Literal["DELETE"]


router = APIRouter(prefix="/api/v1")


def change(req, fn, *args):
    service = req.app.state.accounts
    with service.engine.database.transaction() as db:
        service.lock_player(db, req.state.guest)
        fn(db, req.state.guest, *args)
        return service.profile(db, req.state.guest)


@router.get("/me")
def me(req: Request):
    service = req.app.state.accounts
    with service.engine.database.transaction() as db:
        service.lock_player(db, req.state.guest)
        profile = service.profile(db, req.state.guest)
    if req.app.state.development:
        profile["development"] = True
    return profile


@router.put("/me/name")
def name(req: Request, body: Name):
    return change(req, req.app.state.accounts.set_name, body.name)


@router.post("/me/import")
def import_local(req: Request, body: Import):
    return change(req, req.app.state.accounts.import_local, body.trainerName, body.partnerSpeciesId, body.discoveries)


@router.post("/partners")
def partner(req: Request, body: Partner):
    return change(req, req.app.state.accounts.choose_partner, body.rootSpeciesId)


@router.post("/evolutions/{event}/choice")
def choice(req: Request, event: str, body: Branch):
    return change(req, req.app.state.accounts.choose_evolution, event, body.toSpeciesId)


@router.post("/evolutions/{event}/seen")
def seen(req: Request, event: str, body: Input):
    return change(req, req.app.state.accounts.see_evolution, event)


@router.post("/me/recovery-code")
def recovery(req: Request, body: Input):
    return {"code": req.app.state.identity.recovery_code(req.state.guest)}


@router.post("/session/restore")
def restore(req: Request, body: Recovery):
    profile, raw = req.app.state.identity.restore(body.code, req.state.address, req.state.session_token)
    req.state.session_token = raw
    return profile


@router.get("/me/export")
def export(req: Request):
    identity = req.app.state.identity
    with identity.engine.database.transaction() as db:
        identity.accounts.lock_player(db, req.state.guest)
        data = identity.export(db, req.state.guest)
    return JSONResponse(data, headers={"Content-Disposition": 'attachment; filename="pokeguess-progress.json"'})


@router.post("/me/reset")
def reset(req: Request, body: Input):
    identity = req.app.state.identity
    with identity.engine.database.transaction() as db:
        return identity.reset(db, req.state.guest)


@router.delete("/me")
def delete(req: Request, body: DeleteConfirmation):
    identity = req.app.state.identity
    with identity.engine.database.transaction() as db:
        identity.delete(db, req.state.guest)
    req.state.session_token = None
    return {"deleted": True}
