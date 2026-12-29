"""Shared names and permission definitions. No runtime or storage initialization."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

permissions = [
    "menu." + x
    for x in [
        "read",
        "create",
        "update",
        "delete",
        "move",
        "reorder",
        "publish",
        "rollback",
    ]
] + ["role.manage", "permission.manage", "audit.read"]
defaults = {
    "SUPER_ADMIN": permissions,
    "ADMIN": permissions[:8] + ["audit.read"],
    "EDITOR": permissions[:6],
    "MEMBER": [],
    "VIEWER": ["menu.read"],
    "CUSTOM_ROLE": [],
}
Name = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
