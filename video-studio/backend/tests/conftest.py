"""Test fixtures: isolated data dir, synthetic media generated with FFmpeg (no binary fixtures in git)."""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

_DATA = Path(tempfile.mkdtemp(prefix="vs_test_"))
os.environ["VS_DATA_DIR"] = str(_DATA)
os.environ["VS_SECRET_KEY"] = "test-secret-key-not-for-production-0123456789"
os.environ.pop("ANTHROPIC_API_KEY", None)
os.environ["VS_PUBLIC_BASE_URL"] = "http://testserver"
os.environ["VS_USE_HWACCEL"] = "0"
os.environ["VS_CHUNK_SIZE_MB"] = "1"
os.environ["VS_WORKER_THREADS"] = "2"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def _ff(*args: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


@pytest.fixture(scope="session")
def media_dir() -> Path:
    d = _DATA / "fixtures"
    d.mkdir(exist_ok=True)
    # talking-head-like clip: tone bursts separated by silences, with a scene change at 4 s
    _ff("-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=4", "-f", "lavfi", "-i", "smptebars=s=640x360:r=30:d=4",
        "-f", "lavfi", "-i", "sine=f=440:d=8,volume='if(between(mod(t,2),0,1.2),1,0)':eval=frame",
        "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-map", "2:a",
        "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-shortest", str(d / "talk.mp4"))
    _ff("-f", "lavfi", "-i", "color=c=0x00FF00:s=640x360:r=30:d=3", "-f", "lavfi", "-i", "sine=f=300:d=3",
        "-vf", "drawbox=x=220:y=80:w=200:h=200:color=red:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac",
        str(d / "green.mp4"))
    _ff("-f", "lavfi", "-i", "color=c=white:s=200x80", "-vf", "drawtext=text=LOGO:fontsize=40:fontcolor=black:x=20:y=20",
        "-frames:v", "1", str(d / "logo.png"))
    _ff("-f", "lavfi", "-i", "sine=f=220:d=5", "-c:a", "aac", str(d / "music.m4a"))
    (d / "fake.mp4").write_bytes(b"this is not a video at all" * 100)
    return d


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def admin(client):
    r = client.post("/api/auth/register", json={"email": "admin@test.dev", "password": "Admin12345", "name": "Admin"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def upload(client, headers, path: Path, role: str = "original", chunk_parts: int = 3) -> dict:
    data = path.read_bytes()
    s = client.post("/api/uploads", headers=headers, json={"filename": path.name, "size": len(data), "role": role}).json()
    assert "id" in s, s
    cs = s["chunk_size"]
    for i in range(s["total_chunks"]):
        r = client.put(f"/api/uploads/{s['id']}/chunks/{i}", headers=headers, content=data[i * cs:(i + 1) * cs])
        assert r.status_code == 200, r.text
    r = client.post(f"/api/uploads/{s['id']}/complete", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["asset"]


def wait_job(client, headers, job_id: int, timeout: float = 600) -> dict:
    import time
    t0 = time.time()
    while time.time() - t0 < timeout:
        j = client.get(f"/api/jobs/{job_id}", headers=headers).json()
        if j["status"] in ("done", "failed", "cancelled"):
            return j
        time.sleep(0.5)
    raise TimeoutError(f"job {job_id} did not finish")
