"""New accounts are refused unless the server says otherwise."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import main
import user_messages

BODY = {"user_name": "Test", "user_email": "new@example.com", "password": "long enough"}


@pytest.mark.parametrize("value, is_open", [
    (None, False), ("", False), ("false", False), ("1", False), ("true", True), (" TRUE ", True)])
def test_signups_open_only_when_set_to_true(monkeypatch, value, is_open):
    if value is None:
        monkeypatch.delenv("SIGNUPS_OPEN", raising=False)
    else:
        monkeypatch.setenv("SIGNUPS_OPEN", value)
    created = []

    def create_user(body):
        created.append(body)
        raise ValueError("stop here")

    monkeypatch.setattr(main, "create_user", create_user)
    client = TestClient(main.app)
    assert client.get("/api/auth/signup").json() == {"open": is_open}
    response = client.post("/api/auth/signup", json=BODY)
    assert bool(created) is is_open
    if not is_open:
        assert response.status_code == 403
        assert response.json()["detail"] == user_messages.SIGNUPS_CLOSED


def test_login_still_works_when_signups_are_closed(monkeypatch):
    monkeypatch.delenv("SIGNUPS_OPEN", raising=False)
    monkeypatch.setattr(main, "authenticate_user", lambda _body: None)
    response = TestClient(main.app).post("/api/auth/login", json={"user_email": "a@example.com", "password": "x"})
    assert response.status_code == 401
