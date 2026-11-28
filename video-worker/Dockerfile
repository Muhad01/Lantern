# Lantern video worker (spec 14): Manim + ffmpeg + LaTeX, sandboxed.
# The official image already ships Python, Manim, ffmpeg and a minimal TeX Live.
FROM manimcommunity/manim:stable

USER root
COPY worker.py /opt/worker/worker.py
RUN chmod 0555 /opt/worker/worker.py

# A non-root user; compose can override the uid to match the owner of the jobs folder.
USER manimuser
WORKDIR /tmp
ENV JOBS_DIR=/jobs PYTHONUNBUFFERED=1
ENTRYPOINT ["python", "/opt/worker/worker.py"]
