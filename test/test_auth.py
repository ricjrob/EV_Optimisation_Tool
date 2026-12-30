import unittest

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient

from api.auth import configure_logins, parse_logins
from api.paths import STATIC_DIR
from api.routes import router

ALICE = ("alice", "correct-horse-1")
BOB = ("bob", "pass:with:colons")
LOGINS = f"{':'.join(ALICE)}, {':'.join(BOB)}\n"


def make_client(environ):
    app = FastAPI()
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
    app.include_router(router)
    configure_logins(app, environ)
    return TestClient(app)


class LoginTests(unittest.TestCase):
    def setUp(self):
        self.client = make_client({"TESTER_LOGINS": LOGINS})

    def test_everything_needs_a_login(self):
        for path in ("/", "/static/index.html", "/api/presets", "/docs", "/nope"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 401)
                self.assertIsInstance(response.json()["detail"], str)
                self.assertTrue(
                    response.headers["www-authenticate"].startswith("Basic ")
                )
        self.assertEqual(self.client.post("/api/calculate", json={}).status_code, 401)

    def test_each_person_can_sign_in(self):
        for login in (ALICE, BOB):
            for path in ("/", "/static/index.html", "/api/presets"):
                with self.subTest(name=login[0], path=path):
                    response = self.client.get(path, auth=login)
                    self.assertEqual(response.status_code, 200)

    def test_wrong_details_are_refused(self):
        for login in ((ALICE[0], BOB[1]), (ALICE[0], ""), ("carol", ""), ("", "")):
            with self.subTest(login=login):
                self.assertEqual(self.client.get("/", auth=login).status_code, 401)

    def test_malformed_headers_are_refused(self):
        for header in ("", "Basic", "Basic !!!", "Basic /w==", "Bearer abc"):
            with self.subTest(header=header):
                response = self.client.get("/", headers={"Authorization": header})
                self.assertEqual(response.status_code, 401)


class ConfigurationTests(unittest.TestCase):
    def test_open_when_no_logins_are_set(self):
        self.assertEqual(make_client({}).get("/").status_code, 200)

    def test_refuses_to_run_on_render_without_logins(self):
        with self.assertRaises(ValueError):
            make_client({"RENDER": "true", "TESTER_LOGINS": " "})

    def test_bad_logins_are_refused_without_echoing_them(self):
        for raw in ("secretvalue", "alice:short", f"{LOGINS}alice:another-password"):
            with self.subTest(raw=raw), self.assertRaises(ValueError) as caught:
                parse_logins(raw)
            for secret in ("secretvalue", "short", "another-password"):
                self.assertNotIn(secret, str(caught.exception))
