from typing import Literal

from fastapi import APIRouter, Request
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel, ConfigDict, Field


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Setup(Input):
    mode: Literal["daily", "unlimited"]
    difficulty: Literal["easy", "medium", "hard"]
    partner: int | None = Field(default=None, ge=1, le=649)


class Start(Input):
    index: int = Field(ge=1)


class RoundToken(Start):
    token: str = Field(min_length=16, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")


class Answer(RoundToken):
    text: str = Field(max_length=120)
    move: str | None = Field(default=None, max_length=30)


class Move(RoundToken):
    move: str = Field(min_length=1, max_length=30)


router = APIRouter(prefix="/api/battle")


@router.get("/home")
def battle_home(request: Request):
    return request.app.state.battles.home(request.state.guest)


@router.get("/partners")
def partner_roster(request: Request):
    return request.app.state.battles.partners(request.state.guest)


@router.get("/pokedex")
def pokedex_species(request: Request):
    battles = request.app.state.battles
    return {"species": battles.dex, "animated": sorted(battles.animated)}


@router.get("/journal", include_in_schema=False)
def previous_collection():
    return RedirectResponse("/api/battle/pokedex", status_code=308)


@router.post("/runs")
def new_battle(request: Request, body: Setup):
    return request.app.state.battles.create(request.state.guest, body.mode, body.difficulty, body.partner)


@router.get("/runs/{sid}")
def battle_state(request: Request, sid: str):
    return request.app.state.battles.get(request.state.guest, sid)


@router.get("/runs/{sid}/rounds/{position}/{kind}.png")
def clue(request: Request, sid: str, position: int, kind: Literal["silhouette", "picture"]):
    image = request.app.state.battles.clue_image(request.state.guest, sid, position, kind)
    return Response(image, media_type="image/png")


@router.post("/runs/{sid}/start")
def start_round(request: Request, sid: str, body: Start):
    return request.app.state.battles.start(request.state.guest, sid, body.index)


@router.post("/runs/{sid}/answer")
def answer_round(request: Request, sid: str, body: Answer):
    return request.app.state.battles.answer(
        request.state.guest, sid, body.index, body.token, body.text, body.move
    )


@router.post("/runs/{sid}/move")
def set_move(request: Request, sid: str, body: Move):
    return request.app.state.battles.choose_move(request.state.guest, sid, body.index, body.token, body.move)


@router.post("/runs/{sid}/abandon")
def abandon_run(request: Request, sid: str):
    return request.app.state.battles.abandon(request.state.guest, sid)
