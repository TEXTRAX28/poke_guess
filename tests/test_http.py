from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from fastapi.testclient import TestClient

from server import create_app


class HTTPTests(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(TemporaryDirectory())
        self.client = self.enterContext(TestClient(create_app(Path(temp) / "test.db")))
        self.headers = {"X-Atlas-Request": "1", "Origin": "http://testserver"}

    def post(self, path, body):
        return self.client.post(path, json=body, headers=self.headers)

    def test_private_assets_origin_and_guest_boundary(self):
        page = self.client.get("/")
        self.assertIn("HttpOnly", page.headers["set-cookie"])
        self.assertIn("SameSite=lax", page.headers["set-cookie"])
        for path in ["/catalogue/bank.json", "/assets/bank.json", "/engine.py", "/var/game.sqlite3"]:
            self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.post("/api/sessions", json={"mode":"daily"}).status_code,403)
        foreign = self.client.post("/api/sessions", headers={**self.headers,"Origin":"https://elsewhere.example"},
                                   json={"mode":"daily"})
        self.assertEqual(foreign.status_code,403)
        state = self.post("/api/sessions", {"mode":"daily"}).json()
        self.assertEqual(self.client.get("/api/home").json()["daily_id"],state["id"])
        self.assertNotIn("prompt",state["round"])
        self.client.cookies.clear()
        self.assertEqual(self.client.get("/api/sessions/"+state["id"]).status_code,404)

    def test_transport_handles_invalid_input_and_safe_retries(self):
        session = self.post("/api/sessions", {"mode":"unlimited","seconds":0}).json()
        path = "/api/sessions/"+session["id"]
        active = self.post(path+"/start", {"index":1}).json()
        self.assertEqual(active["phase"],"active")
        self.assertIsNone(active["round"]["deadline"])
        attempt = {"index":1,"key":"guess-key-0001","action":"submit","text":"definitely unknown"}
        rejected = self.post(path+"/act",attempt).json()
        self.assertEqual(rejected["feedback"]["code"],"unrecognised")
        self.assertEqual(self.post(path+"/act",attempt).json()["remaining_attempts"],7)
        self.assertEqual(self.post(path+"/act",{**attempt,"text":"other"}).status_code,409)
        self.assertEqual(self.post(path+"/act",{**attempt,"score":100}).status_code,422)
        self.assertEqual(self.post(path+"/report",{"index":1,"note":"Example issue"}).status_code,409)
        closed = self.post(path+"/act",{"index":1,"key":"skip-key-0001","action":"skip"}).json()
        self.assertEqual(closed["phase"],"result")
        self.assertEqual(self.post(path+"/report",{"index":1,"note":"Example issue"}).json(),{"status":"queued"})
        self.assertEqual(self.post(path+"/advance",{"index":1}).json()["index"],2)
        self.assertEqual(self.client.get(path).json()["phase"],"ready")

    def test_search_and_filtered_pagination(self):
        response = self.client.get("/api/journal",params={"q":"Blastoise"}).json()
        entry = next(item for item in response["items"] if item["name"]=="Blastoise")
        self.assertTrue(entry["source"].startswith("https://"))
        self.assertTrue(entry["description"])
        first = self.client.get("/api/journal",params={"kind":entry["type"]}).json()
        second = self.client.get("/api/journal",params={"kind":entry["type"],"page":2}).json()
        self.assertTrue(second["items"])
        self.assertFalse({e["id"] for e in first["items"]} & {e["id"] for e in second["items"]})
