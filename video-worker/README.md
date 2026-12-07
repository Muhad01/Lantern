# Lantern video worker

Renders the Manim scenes for explainer videos (spec 14). It runs the Python code the model
writes, so it is locked down: no network, a read-only filesystem, a non-root user, no Linux
capabilities, and CPU, memory, process and time limits on every render.

The app and the worker never talk over the network. They share one folder, and the worker must
run on the same machine as the app.

## Setup

1. Create the shared folder and make it writable by the worker's user (uid 1000 by default):

   ```sh
   mkdir -p /srv/lantern/video-jobs
   sudo chown 1000:1000 /srv/lantern/video-jobs
   ```

   Or run the worker as your own user: `WORKER_UID=$(id -u) WORKER_GID=$(id -g)`.

2. Start the worker from this folder:

   ```sh
   VIDEO_JOBS_DIR=/srv/lantern/video-jobs docker compose up -d --build
   ```

3. Set the same path in the app's `.env.local` and restart the app:

   ```sh
   VIDEO_JOBS_DIR=/srv/lantern/video-jobs
   ```

4. In Lantern, turn on **Settings › Voice › Enable video generation**. The toggle only appears
   while the worker is running.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `WORKERS` | 2 | Scenes rendered at the same time |
| `MAX_SCENE_SECONDS` | 180 | Hard cap on one render (the app asks for 120 s) |
| `SCENE_MEMORY_MB` | 1536 | Memory limit per render |
| `WORKER_CPUS` / `WORKER_MEMORY` | 4 / 4g | Limits for the whole container |

## How it works

For each scene the app writes a job folder with `scene.py`, `job.json` and finally `ready`. The
worker claims it, renders it in a scratch folder under `/tmp`, and writes `out.mp4` and
`done.json` (or the error, which goes back to the model so it can fix the code). The app then
deletes the folder. The worker touches `.heartbeat` every 5 seconds; when it goes quiet for 30
seconds, the app hides video generation.

## Troubleshooting

- **Toggle doesn't appear**: check `docker compose logs` and that `.heartbeat` in the folder is
  being updated. Both sides must use the same absolute path.
- **Permission denied**: the folder isn't writable by the worker's uid (see step 1).
- **Every scene shows a title card**: look at the scene error in the video card; LaTeX-heavy
  scenes are the usual cause. Regenerate the scene, or ask for a simpler video.
- Jobs the app never collected are deleted after an hour.
