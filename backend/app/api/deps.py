from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models.entities import Profile
from app.services import auth as auth_service


def extract_token(
    authorization: str | None = Header(default=None),
    einkauf_session: str | None = Cookie(default=None),
) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return einkauf_session


def get_current_profile(
    db: Session = Depends(get_db),
    token: str | None = Depends(extract_token),
) -> Profile:
    profile = auth_service.get_profile_by_token(db, token)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Nicht angemeldet.",
        )
    return profile
