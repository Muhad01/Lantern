"""
Lantern video worker (spec 14): renders LLM-written Manim scenes in a sandbox.

There is no HTTP server. The container runs with no network at all and talks to the app
through one shared directory (JOBS_DIR, mounted at /jobs):

  /jobs/<job>/scene.py   the Manim code (written by the app)
  /jobs/<job>/job.json   {"scene": "Scene1", "timeout": 120, "quality": "m"}
  /jobs/<job>/ready      created last by the app: the job is complete and may be claimed
  /jobs/<job>/claimed    created by the worker when it starts the job
  /jobs/<job>/out.mp4    the rendered video (on success)
  /jobs/<job>/done.json  {"ok": true, "seconds": 4.2} or {"ok": false, "error": "<traceback>"}
  /jobs/.heartbeat       touched every few seconds; the app hides the feature when it's stale

Each render runs in a fresh scratch directory under /tmp, as a child process with CPU, memory,
file-size and process limits, and is killed after its timeout.
"""

import json
import os
import resource
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

JOBS = Path(os.environ.get("JOBS_DIR", "/jobs"))
WORKERS = max(1, int(os.environ.get("WORKERS", "2")))
MAX_TIMEOUT = int(os.environ.get("MAX_SCENE_SECONDS", "180"))
MEM_BYTES = int(os.environ.get("SCENE_MEMORY_MB", "1536")) * 1024 * 1024
STALE_SECONDS = 3600

claim_lock = threading.Lock()


def log(*args):
    print("[video-worker]", *args, flush=True)


def limits(timeout):
    """Runs in the child before exec: hard resource limits for LLM-written code."""

    def apply():
        resource.setrlimit(resource.RLIMIT_CPU, (timeout * 2, timeout * 2))
        resource.setrlimit(resource.RLIMIT_AS, (MEM_BYTES, MEM_BYTES))
        resource.setrlimit(resource.RLIMIT_FSIZE, (512 * 1024 * 1024, 512 * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_NPROC, (64, 64))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

    return apply


def write_json(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data))
    tmp.replace(path)


def render(job):
    spec = json.loads((job / "job.json").read_text())
    scene = str(spec.get("scene", "Scene1"))
    if not scene.isidentifier():
        raise ValueError("bad scene name")
    timeout = max(10, min(int(spec.get("timeout", 120)), MAX_TIMEOUT))
    quality = {"l": "-ql", "m": "-qm", "h": "-qh"}.get(spec.get("quality", "m"), "-qm")

    with tempfile.TemporaryDirectory(dir="/tmp") as scratch:
        work = Path(scratch)
        shutil.copy(job / "scene.py", work / "scene.py")
        env = {
            "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
            "HOME": str(work),
            "TMPDIR": str(work),
            "XDG_CACHE_HOME": str(work / ".cache"),
            "MPLCONFIGDIR": str(work / ".mpl"),
            "PYTHONDONTWRITEBYTECODE": "1",
        }
        started = time.time()
        proc = subprocess.Popen(
            [sys.executable, "-m", "manim", "render", quality, "--disable_caching",
             "--media_dir", str(work / "media"), "--progress_bar", "none",
             "-o", "out.mp4", "scene.py", scene],
            cwd=work, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
            start_new_session=True, preexec_fn=limits(timeout),
        )
        try:
            stdout, stderr = proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            # Kill the whole process group (LaTeX and ffmpeg children too).
            os.killpg(proc.pid, signal.SIGKILL)
            proc.communicate()
            return {"ok": False, "error": f"Render timed out after {timeout} s. Make the animation simpler or shorter."}
        if proc.returncode != 0:
            err = (stderr or stdout or "").strip()
            return {"ok": False, "error": err[-4000:] or f"manim exited with {proc.returncode}"}
        out = next((p for p in (work / "media").rglob("out.mp4")), None)
        if not out:
            return {"ok": False, "error": "manim finished but produced no video. Does the scene call self.play or self.wait?"}
        shutil.copy(out, job / "out.mp4")
        return {"ok": True, "seconds": round(time.time() - started, 2)}


def claim():
    with claim_lock:
        for job in sorted(JOBS.iterdir(), key=lambda p: p.stat().st_mtime):
            if job.is_dir() and (job / "ready").exists() and not (job / "claimed").exists():
                (job / "claimed").touch()
                return job
    return None


def loop():
    while True:
        job = None
        try:
            job = claim()
            if not job:
                time.sleep(0.5)
                continue
            log("render", job.name)
            result = render(job)
        except Exception as e:  # never let one job kill the worker
            result = {"ok": False, "error": f"worker error: {e}"}
        if job:
            try:
                write_json(job / "done.json", result)
                log("done", job.name, "ok" if result["ok"] else "failed")
            except Exception as e:
                log("couldn't write result", job.name, e)


def heartbeat():
    while True:
        try:
            (JOBS / ".heartbeat").write_text(str(time.time()))
            # Jobs the app never collected (it crashed or restarted).
            now = time.time()
            for job in JOBS.iterdir():
                if job.is_dir() and now - job.stat().st_mtime > STALE_SECONDS:
                    shutil.rmtree(job, ignore_errors=True)
        except Exception as e:
            log("heartbeat failed", e)
        time.sleep(5)


if __name__ == "__main__":
    JOBS.mkdir(parents=True, exist_ok=True)
    log(f"watching {JOBS} with {WORKERS} worker(s)")
    threading.Thread(target=heartbeat, daemon=True).start()
    threads = [threading.Thread(target=loop, daemon=True) for _ in range(WORKERS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
