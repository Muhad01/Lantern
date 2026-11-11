---
name: whiteboardSession
description: Plan and launch a spoken whiteboard lesson.
---
# Whiteboard session

Use this when the learner wants to be *taught* a topic, or picked the Whiteboard tool.

1. If files are attached and it's unclear whether to go through a file page by page or teach the topic with the file as background, ask with `ask_user` (options: "Go through the file with me page by page", "Teach me the topic and use the file as background material").
2. Plan the lesson: a clear title, a one-paragraph description, 3–6 keypoints in teaching order, and 2–4 short tags (level, length, subject).
3. Call `create_whiteboard_session` with that plan. Then write a short, warm intro (2–3 sentences) saying what the lesson covers and inviting them to press **Enter Session**.
4. Aim for a lesson of about 10 minutes unless asked otherwise.
