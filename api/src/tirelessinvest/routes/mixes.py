"""The caller's saved mixes. Backtests receive a copy, never a reference."""

from contextlib import contextmanager
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from psycopg.errors import UniqueViolation
from psycopg.types.json import Jsonb

from ..access import mix_restriction, permissions_for
from ..auth import CurrentUser, current_user
from ..db import connection
from ..engine.backtest import Mix

router = APIRouter(prefix="/mixes", tags=["mixes"])


class NamedMix(Mix):
    name: str


@contextmanager
def _saving(body: NamedMix, user: CurrentUser, mix_id: UUID | None = None):
    if reason := mix_restriction(permissions_for(user), [h.symbol for h in body.holdings]):
        # A forbidden edit must still give 404 for a missing or someone else's mix.
        if mix_id is not None:
            get_mix(mix_id, user)
        raise HTTPException(403, reason)
    try:
        with connection() as conn:
            yield conn
    except UniqueViolation as exc:
        raise HTTPException(409, f'You already have a mix named "{body.name}".') from exc


def _found(row: dict | None) -> dict:
    if row is None:
        raise HTTPException(404, "mix not found")
    return row


@router.get("")
def list_mixes(user: CurrentUser = Depends(current_user)) -> list[dict]:
    with connection() as conn:
        rows = conn.execute(
            """
            select id, name, holdings, created_at, updated_at
            from public.mixes where user_id = %s order by lower(name)
            """,
            (user.id,),
        ).fetchall()
    permissions = permissions_for(user)
    for row in rows:
        if reason := mix_restriction(permissions, [h["symbol"] for h in row["holdings"]]):
            row["unavailable_reason"] = reason
    return rows


@router.get("/{mix_id}")
def get_mix(mix_id: UUID, user: CurrentUser = Depends(current_user)) -> dict:
    with connection() as conn:
        return _found(
            conn.execute(
                """
                select id, name, holdings, created_at, updated_at
                from public.mixes where user_id = %s and id = %s
                """,
                (user.id, mix_id),
            ).fetchone()
        )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_mix(body: NamedMix, user: CurrentUser = Depends(current_user)) -> dict:
    with _saving(body, user) as conn:
        return conn.execute(
            """
            insert into public.mixes (user_id, name, holdings) values (%s, %s, %s)
            returning id, name, holdings, created_at, updated_at
            """,
            (user.id, body.name, Jsonb(body.model_dump()["holdings"])),
        ).fetchone()


@router.put("/{mix_id}")
def update_mix(mix_id: UUID, body: NamedMix, user: CurrentUser = Depends(current_user)) -> dict:
    with _saving(body, user, mix_id) as conn:
        return _found(
            conn.execute(
                """
                update public.mixes set name = %s, holdings = %s, updated_at = now()
                where user_id = %s and id = %s
                returning id, name, holdings, created_at, updated_at
                """,
                (body.name, Jsonb(body.model_dump()["holdings"]), user.id, mix_id),
            ).fetchone()
        )


@router.delete("/{mix_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_mix(mix_id: UUID, user: CurrentUser = Depends(current_user)) -> None:
    with connection() as conn:
        _found(
            conn.execute(
                "delete from public.mixes where user_id = %s and id = %s returning id",
                (user.id, mix_id),
            ).fetchone()
        )
