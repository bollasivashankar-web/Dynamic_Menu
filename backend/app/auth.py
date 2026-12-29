import getpass
import os
import sys
import time

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from . import store as s
from .policy import Model, Name, defaults

router = APIRouter()
secret = os.environ["JWT_SECRET"]
if len(secret) < 32:
    raise RuntimeError("JWT_SECRET must have at least 32 random characters")
ph = PasswordHasher()
dummy = ph.hash(s.uid())


class Login(BaseModel):
    username: Name
    password: str = Field(min_length=1, max_length=256)


class Person(Model):
    version: int = Field(default=0, ge=0)
    username: Name
    role: Name
    roles: list[Name] = Field(default_factory=list)

    @classmethod
    def from_row(cls, row):
        return cls(
            username=row["username"],
            version=row.get("version", 0),
            role=row["role"],
            roles=row.get("roles", [row["role"]]),
        )


class Profile(Person):
    permissions: list[str]

    @property
    def is_admin(self):
        return bool({"ADMIN", "SUPER_ADMIN"}.intersection(self.roles))


def add_user(name, role, password, *, registration=False):
    guard = s.role_guard([role])
    Person(username=name, role=role)
    definition = s.get("ROLE", role)
    if registration:
        if definition.get("permissions") != []:
            raise HTTPException(503, "Registration is temporarily unavailable")
        guard.append(
            {
                "ConditionCheck": dict(
                    TableName=s.table,
                    Key=s.key("ROLE", role),
                    ConditionExpression="attribute_exists(pk) AND size(#p) = :zero",
                    ExpressionAttributeNames={"#p": "permissions"},
                    ExpressionAttributeValues=s.encode({":zero": 0}),
                )
            }
        )
    if not 8 <= len(password) <= 256 or not definition:
        raise ValueError("Invalid role or password length (8–256)")
    data = dict(username=name, role=role, hash=ph.hash(password))
    # Keep versions increasing across username reuse and reject the old cookies.
    previous = s.get("USER_VERSION", name)
    if previous:
        data.update(version=previous["version"], password_id=s.uid())
    guard.append(
        {
            "ConditionCheck": dict(
                TableName=s.table,
                Key=s.key("USER_VERSION", name),
                **(
                    dict(
                        ConditionExpression="#v=:v",
                        ExpressionAttributeNames={"#v": "version"},
                        ExpressionAttributeValues=s.encode({":v": previous["version"]}),
                    )
                    if previous
                    else dict(ConditionExpression="attribute_not_exists(pk)")
                ),
            )
        }
    )
    s.atomic(
        guard
        + [s.write("USER", name, data, ConditionExpression="attribute_not_exists(pk)")]
    )


def init():
    s.setup()
    for role, values in defaults.items():
        if not s.get("ROLE", role) and not s.get("ROLE_VERSION", role):
            s.put("ROLE", role, dict(role=role, permissions=values), True)
    name = os.getenv("ADMIN_USER", "admin")
    if not s.get("USER", name):
        add_user(
            name,
            "SUPER_ADMIN",
            os.getenv("ADMIN_PASSWORD") or getpass.getpass("Admin password: "),
        )


def unauthorized():
    raise HTTPException(401, "Sign in required")


def issue(response, name, sid, nonce, password_id):
    now = int(time.time())
    for kind, seconds in [("access", 900), ("refresh", 604800)]:
        token = jwt.encode(
            dict(
                sub=name,
                sid=sid,
                nonce=nonce,
                password_id=password_id,
                kind=kind,
                iat=now,
                exp=now + seconds,
                iss=s.tenant,
            ),
            secret,
            algorithm="HS256",
        )
        response.set_cookie(
            kind,
            token,
            max_age=seconds,
            httponly=True,
            secure=not s.local,
            samesite="strict",
            path="/api/v1" if kind == "access" else "/api/v1/auth",
        )
    return profile(name, password_id)


def profile(name, password_id=None):
    user = s.get("USER", name)
    if not user or user.get("password_id") != password_id:
        unauthorized()
    person = Person.from_row(user)
    grants = set()
    for name in person.roles:
        role = s.get("ROLE", name)
        if not role:
            unauthorized()
        grants.update(role["permissions"])
    return Profile(**person.model_dump(), permissions=sorted(grants))


def claims(request, kind="access"):
    try:
        data = jwt.decode(
            request.cookies.get(kind, ""),
            secret,
            algorithms=["HS256"],
            issuer=s.tenant,
            options={"require": ["exp", "sub", "sid", "kind", "nonce"]},
        )
    except jwt.InvalidTokenError:
        unauthorized()
    if (
        data["kind"] != kind
        or s.get("SESSION", data["sid"]).get("nonce") != data["nonce"]
    ):
        unauthorized()
    return data


def current(request: Request):
    data = claims(request)
    return profile(data["sub"], data.get("password_id"))


def optional(request: Request):
    if not request.cookies.get("access"):
        return None
    try:
        return current(request)
    except HTTPException as exc:
        if exc.status_code != 401:
            raise
        # Public routes still serve the anonymous view after session expiry.
        return None


def require(*perms):
    def check(request: Request, user: Profile = Depends(current)):
        # Existing editor and custom roles may still carry write grants.
        if request.method != "GET" and not user.is_admin:
            raise HTTPException(403, "Administrator access required")
        if not set(perms) <= set(user.permissions):
            raise HTTPException(403, "Permission denied")
        return user

    return Depends(check)


def limit_attempts(request):
    bucket = f"{request.client.host}#{int(time.time()) // 60}"
    if int(s.increment("LIMIT", bucket, 120)) > 30:
        raise HTTPException(429, "Try again in one minute")


class Signup(Login):
    model_config = ConfigDict(extra="forbid")
    password: str = Field(min_length=8, max_length=256)


@router.post("/auth/signup", status_code=201)
def signup(body: Signup, request: Request) -> bool:
    limit_attempts(request)
    try:
        add_user(body.username, "MEMBER", body.password, registration=True)
    except HTTPException as exc:
        if exc.status_code == 409 and s.get("USER", body.username):
            raise HTTPException(409, "Choose another username") from exc
        raise
    return True


@router.post("/auth/login")
def login(body: Login, response: Response, request: Request) -> Profile:
    limit_attempts(request)
    user = s.get("USER", body.username)
    try:
        ph.verify(user.get("hash", dummy), body.password)
    except VerifyMismatchError:
        raise HTTPException(401, "Incorrect username or password")
    if not user:
        unauthorized()
    sid, nonce = s.uid(), s.uid()
    s.put("SESSION", sid, dict(nonce=nonce, ttl=int(time.time()) + 604800), True)
    return issue(response, body.username, sid, nonce, user.get("password_id"))


@router.post("/auth/refresh")
def refresh(request: Request, response: Response) -> Profile:
    data = claims(request, "refresh")
    nonce = s.uid()
    try:
        s.db.update_item(
            TableName=s.table,
            Key=s.key("SESSION", data["sid"]),
            UpdateExpression="SET nonce=:new,#t=:ttl",
            ConditionExpression="nonce=:old",
            ExpressionAttributeNames={"#t": "ttl"},
            ExpressionAttributeValues=s.encode(
                {
                    ":new": nonce,
                    ":old": data["nonce"],
                    ":ttl": int(time.time()) + 604800,
                }
            ),
        )
    except s.db.exceptions.ConditionalCheckFailedException:
        unauthorized()
    return issue(response, data["sub"], data["sid"], nonce, data.get("password_id"))


@router.post("/auth/logout")
def logout(request: Request, response: Response) -> bool:
    for kind, path in [("access", "/api/v1"), ("refresh", "/api/v1/auth")]:
        try:
            s.db.delete_item(
                TableName=s.table, Key=s.key("SESSION", claims(request, kind)["sid"])
            )
        except HTTPException:
            pass
        response.delete_cookie(kind, path=path)
    return True


class SessionStatus(BaseModel):
    user: Profile | None
    signup_enabled: bool


@router.get("/auth/status")
def status(request: Request, user=Depends(optional)) -> SessionStatus:
    if user is None and request.cookies.get("refresh"):
        # Only prompt the client to rotate a session that can still be renewed.
        try:
            data = claims(request, "refresh")
            profile(data["sub"], data.get("password_id"))
        except HTTPException as error:
            if error.status_code != 401:
                raise
        else:
            unauthorized()
    return SessionStatus(
        user=user,
        signup_enabled=user is None
        and s.get("ROLE", "MEMBER").get("permissions") == [],
    )


@router.get("/auth/me")
def me(user=Depends(current)) -> Profile:
    return user


class PasswordChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=8, max_length=256)
    confirm_password: str = Field(min_length=8, max_length=256)


def replace_password(row, password):
    if not 8 <= len(password) <= 256:
        raise ValueError("Password must be 8 to 256 characters")
    s.checked_update(
        "USER",
        row["username"],
        row | {"hash": ph.hash(password), "password_id": s.uid()},
        int(row.get("version", 0)),
    )


@router.post("/auth/change-password")
def change_password(
    body: PasswordChange, request: Request, response: Response, user=Depends(current)
) -> bool:
    limit_attempts(request)
    if body.new_password != body.confirm_password:
        raise HTTPException(422, "New passwords do not match")
    if body.new_password == body.current_password:
        raise HTTPException(422, "Choose a different password")
    row = s.get("USER", user.username)
    try:
        ph.verify(row["hash"], body.current_password)
    except VerifyMismatchError:
        raise HTTPException(403, "Current password is incorrect")
    replace_password(row, body.new_password)
    return logout(request, response)


if __name__ == "__main__":
    if len(sys.argv) == 3:
        add_user(*sys.argv[1:], getpass.getpass("Password: "))
    else:
        init()
