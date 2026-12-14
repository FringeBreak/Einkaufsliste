from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.entities import AuditLog, Profile


def log_action(
    db: Session,
    *,
    actor: Profile | None,
    action: str,
    entity_type: str,
    entity_id: str | int | None = None,
    detail: str | None = None,
    commit: bool = False,
) -> None:
    db.add(
        AuditLog(
            actor_id=actor.id if actor else None,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            detail=detail,
        )
    )
    if commit:
        db.commit()
