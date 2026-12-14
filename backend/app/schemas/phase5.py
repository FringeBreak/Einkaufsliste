from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class PushKeysIn(BaseModel):
    p256dh: str
    auth: str


class PushSubscribeIn(BaseModel):
    endpoint: str = Field(min_length=8)
    keys: PushKeysIn


class NotificationPrefsOut(BaseModel):
    push_enabled: bool = False
    notify_urgent: bool = True
    notify_shopping_start: bool = True
    notify_urgent_reminder: bool = True
    quiet_start: Optional[str] = None
    quiet_end: Optional[str] = None
    push_configured: bool = False
    subscription_count: int = 0


class NotificationPrefsIn(BaseModel):
    push_enabled: bool = False
    notify_urgent: bool = True
    notify_shopping_start: bool = True
    notify_urgent_reminder: bool = True
    quiet_start: Optional[str] = Field(default=None, max_length=5)
    quiet_end: Optional[str] = Field(default=None, max_length=5)


class PushStatusOut(BaseModel):
    configured: bool
    public_key: Optional[str] = None
    subscription_count: int = 0
    last_push_at: Optional[datetime] = None
    http_lan_note: str = (
        "Web Push braucht in Chrome/Edge i. d. R. HTTPS (oder localhost). "
        "Unter reinem HTTP im LAN kann die Anmeldung fehlschlagen – "
        "später einen Reverse-Proxy mit HTTPS davor setzen."
    )


class BackupInfoOut(BaseModel):
    filename: str
    size_bytes: int
    created_at: datetime
    path_hint: str


class BackupListOut(BaseModel):
    backups: list[BackupInfoOut]
    retention_days: int
    last_backup_at: Optional[datetime] = None
    backup_dir: str


class BackupRestoreIn(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    confirm: bool = False
