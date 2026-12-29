"""Administrative role, grant and user management routes."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field

from . import store as s
from .auth import Person, current, require
from .policy import Model, Name, defaults, permissions

router = APIRouter()


class Assignment(Model):
    version: int = Field(default=0, ge=0)
    username: Name
    roles: list[Name] = Field(min_length=1, max_length=100)


class Grant(Model):
    version: int = Field(default=0, ge=0)
    permissions: list[str]


class Role(Grant):
    role: Name


class ListedRole(Role):
    builtin: bool


@router.get("/permissions")
def catalogue(user=Depends(current)) -> list[str]:
    return permissions


@router.get("/menu-roles")
def menu_roles(user=require("menu.read")) -> list[str]:
    if not user.is_admin:
        raise HTTPException(403, "Administrator access required")
    return sorted(row["role"] for row in s.query("ROLE"))


@router.get("/roles")
def roles(user=require("role.manage")) -> list[ListedRole]:
    return [r | {"builtin": r["role"] in defaults} for r in s.query("ROLE")]


@router.delete("/roles/{role_id}", status_code=204)
def delete_role(
    role_id: Name,
    version: Annotated[int, Query(ge=0)],
    user=require("role.manage", "permission.manage"),
):
    if role_id == "SUPER_ADMIN":
        raise HTTPException(403, "SUPER_ADMIN cannot be deleted")
    guard = s.role_guard([role_id])
    if not s.get("ROLE", role_id):
        raise HTTPException(404, "Role missing")
    for account in s.query("USER"):
        if role_id in Person.from_row(account).roles:
            raise HTTPException(
                409, f"Remove {role_id} from {account['username']} under Roles first."
            )
    for group in s.query("GROUP"):
        head = s.get("G#" + group["name"], "HEAD")
        for snapshot in {head.get("draft"), head.get("live")} - {None, ""}:
            for link in s.query(snapshot):
                if role_id in link.get("allowed_roles", []):
                    raise HTTPException(
                        409,
                        f"Change the audience for {link['title']} in {group['name']} and publish before deleting {role_id}.",
                    )
    guard.append(s.write("ROLE_VERSION", role_id, {"version": version + 1}))
    s.checked_delete("ROLE", role_id, version, guard)


@router.get("/roles/{role_id}/permissions")
def role_details(role_id: Name, user=require("role.manage")) -> Role:
    row = s.get("ROLE", role_id)
    if not row:
        raise HTTPException(404, "Role missing")
    return row


def save_role(role, values, new, version=0):
    if role == "SUPER_ADMIN" or set(values) - set(permissions):
        raise HTTPException(422, "Protected role or unknown permission")
    if not new and not s.get("ROLE", role):
        raise HTTPException(404, "Role missing")
    row = dict(role=role, permissions=sorted(set(values)))
    if not new:
        return s.checked_update("ROLE", role, row, version)
    row["version"] = int(s.get("ROLE_VERSION", role).get("version", 0))
    s.put("ROLE", role, row, new)
    return row


@router.post("/roles", status_code=201)
def create(body: Role, user=require("role.manage", "permission.manage")) -> Role:
    return save_role(body.role, body.permissions, True)


@router.put("/roles/{role_id}")
@router.put("/roles/{role_id}/permissions")
def update(
    role_id: Name, body: Grant, user=require("role.manage", "permission.manage")
) -> Role:
    return save_role(role_id, body.permissions, False, body.version)


@router.get("/users")
def users(user=require("role.manage")) -> list[Person]:
    return [Person.from_row(row) for row in s.query("USER")]


@router.delete("/users/{username}", status_code=204)
def delete_user(
    username: Name,
    version: Annotated[int, Query(ge=0)],
    user=require("role.manage", "permission.manage"),
):
    row = s.get("USER", username)
    if not row:
        raise HTTPException(404, "User missing")
    if username == user.username or "SUPER_ADMIN" in Person.from_row(row).roles:
        raise HTTPException(403, "Protected account")
    s.checked_delete(
        "USER",
        username,
        version,
        [s.write("USER_VERSION", username, {"version": version + 1})],
    )


class LegacyAssignment(Model):
    username: Name
    role: Name
    version: int = Field(default=0, ge=0)


@router.put("/users/{username}")
def assign(
    username: Name,
    body: Assignment | LegacyAssignment,
    user=require("role.manage", "permission.manage"),
) -> Person:
    row = s.get("USER", username)
    if not row or username != body.username:
        raise HTTPException(422, "Invalid user")
    roles = body.roles if isinstance(body, Assignment) else [body.role]
    if (
        username == user.username
        or "SUPER_ADMIN" in Person.from_row(row).roles
        or "SUPER_ADMIN" in roles
    ):
        raise HTTPException(403, "Protected user or role")
    guard = s.role_guard(roles)
    if len(set(roles)) != len(roles) or set(roles) - {
        r["role"] for r in s.query("ROLE")
    }:
        raise HTTPException(422, "Unknown or duplicate role")
    updated = s.checked_update(
        "USER",
        username,
        row | {"role": roles[0], "roles": roles},
        body.version,
        guard=guard,
    )
    return Person.from_row(updated)
