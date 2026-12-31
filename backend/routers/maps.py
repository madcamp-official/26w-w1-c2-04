from datetime import timedelta
import hashlib
import secrets
from uuid import UUID, uuid4

import psycopg
from fastapi import APIRouter, Depends, HTTPException, status
from config import INVITATION_DAYS
from db import get_db
from schemas import MapCreate, MapSummary, MapDetail, InvitationResponse, JoinInput, InvitationStatus
from security import current_user, now

router = APIRouter(prefix="/api/maps", tags=["Shared maps"])

def code_hash(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()

def map_summary(db: psycopg.Connection, map_id: UUID, user_id: UUID) -> dict:
    row = db.execute(
        """SELECT m.id,m.name,m.owner_id,m.created_at,mm.role,
           (SELECT COUNT(*) FROM history_app.map_members WHERE map_id=m.id) AS member_count
           FROM history_app.maps AS m
           JOIN history_app.map_members AS mm ON mm.map_id=m.id
           WHERE m.id=%s AND mm.user_id=%s""", (map_id, user_id)
    ).fetchone()
    if row is None:
        raise HTTPException(404, "지도를 찾을 수 없습니다.")
    return row

def require_owner(db: psycopg.Connection, map_id: UUID, user_id: UUID) -> None:
    if map_summary(db, map_id, user_id)["role"] != "owner":
        raise HTTPException(403, "지도 소유자만 초대를 관리할 수 있습니다.")

@router.post("", response_model=MapSummary, status_code=status.HTTP_201_CREATED)
def create_map(body: MapCreate, user=Depends(current_user), db=Depends(get_db)):
    mid = uuid4()
    with db.transaction():
        db.execute(
            "INSERT INTO history_app.maps(id,name,owner_id) VALUES (%s,%s,%s)",
            (mid, body.name, user["id"]),
        )
        db.execute(
            "INSERT INTO history_app.map_members(map_id,user_id,role) VALUES (%s,%s,%s)",
            (mid, user["id"], "owner"),
        )
    return map_summary(db, mid, user["id"])

@router.get("", response_model=list[MapSummary])
def list_maps(user=Depends(current_user), db=Depends(get_db)):
    return db.execute(
        """SELECT m.id,m.name,m.owner_id,m.created_at,mm.role,
           (SELECT COUNT(*) FROM history_app.map_members WHERE map_id=m.id) AS member_count
           FROM history_app.maps AS m
           JOIN history_app.map_members AS mm ON mm.map_id=m.id
           WHERE mm.user_id=%s ORDER BY m.created_at DESC,m.id""",
        (user["id"],)
    ).fetchall()

# Static route must precede dynamic /{map_id}.
@router.post("/join", response_model=MapSummary)
def join_map(body: JoinInput, user=Depends(current_user), db=Depends(get_db)):
    with db.transaction():
        # Only one transaction can consume a particular invite at a time.
        inv = db.execute(
            "SELECT * FROM history_app.invitations WHERE code_hash=%s FOR UPDATE",
            (code_hash(body.code.strip()),)
        ).fetchone()
        if inv is None or inv["revoked_at"] or inv["expires_at"] <= now():
            raise HTTPException(404, "초대 코드가 존재하지 않거나 만료되었습니다.")
        if inv["used_at"]:
            raise HTTPException(409, "이미 사용된 초대 코드입니다.")
        mid = inv["map_id"]
        # Handles two different valid invites accepted by the same user concurrently.
        inserted = db.execute(
            """INSERT INTO history_app.map_members(map_id,user_id,role)
               VALUES (%s,%s,%s) ON CONFLICT (map_id,user_id) DO NOTHING""",
            (mid, user["id"], "member")
        )
        if inserted.rowcount != 1:
            raise HTTPException(409, "이미 참여 중인 지도입니다.")
        db.execute(
            "UPDATE history_app.invitations SET used_by=%s,used_at=now() WHERE id=%s",
            (user["id"], inv["id"])
        )
    return map_summary(db, mid, user["id"])

@router.get("/{map_id}", response_model=MapDetail)
def get_map(map_id: UUID, user=Depends(current_user), db=Depends(get_db)):
    item = map_summary(db, map_id, user["id"])
    members = db.execute(
        """SELECT u.id AS user_id,u.nickname,mm.role,mm.joined_at
           FROM history_app.map_members mm JOIN history_app.users u ON u.id=mm.user_id
           WHERE mm.map_id=%s ORDER BY CASE mm.role WHEN 'owner' THEN 0 ELSE 1 END,mm.joined_at""",
        (map_id,)
    ).fetchall()
    return {**item, "members": members}

@router.post("/{map_id}/invitations", response_model=InvitationResponse,
             status_code=status.HTTP_201_CREATED)
def create_invitation(map_id: UUID, user=Depends(current_user), db=Depends(get_db)):
    require_owner(db, map_id, user["id"])
    invitation_id = uuid4()
    code = secrets.token_urlsafe(32)
    expires_at = now() + timedelta(days=INVITATION_DAYS)
    with db.transaction():
        db.execute(
            """INSERT INTO history_app.invitations(id,map_id,creator_id,code_hash,expires_at)
               VALUES (%s,%s,%s,%s,%s)""",
            (invitation_id, map_id, user["id"], code_hash(code), expires_at)
        )
    return {"id": invitation_id, "map_id": map_id, "code": code, "expires_at": expires_at}

@router.get("/{map_id}/invitations", response_model=list[InvitationStatus])
def list_invitations(map_id: UUID, user=Depends(current_user), db=Depends(get_db)):
    require_owner(db, map_id, user["id"])
    return db.execute(
        """SELECT id,map_id,expires_at,
            CASE WHEN revoked_at IS NOT NULL THEN 'revoked'
                 WHEN used_at IS NOT NULL THEN 'used'
                 WHEN expires_at<=now() THEN 'expired'
                 ELSE 'active' END AS status
           FROM history_app.invitations
           WHERE map_id=%s ORDER BY created_at DESC""",
        (map_id,)
    ).fetchall()

@router.delete("/{map_id}/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_invitation(map_id: UUID, invitation_id: UUID, user=Depends(current_user), db=Depends(get_db)):
    require_owner(db, map_id, user["id"])
    with db.transaction():
        result = db.execute(
            """UPDATE history_app.invitations SET revoked_at=now()
               WHERE id=%s AND map_id=%s AND used_at IS NULL AND revoked_at IS NULL""",
            (invitation_id, map_id)
        )
        if result.rowcount != 1:
            raise HTTPException(404, "취소할 수 있는 초대가 없습니다.")
