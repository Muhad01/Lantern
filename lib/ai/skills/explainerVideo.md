---
name: explainerVideo
description: Make a short animated explainer video (3Blue1Brown style) from a prompt, a file section or a web page.
---
# Explainer video

Use this when the learner asks for a video, an animation or "explain it visually as a video".

1. If you don't have the `create_video` tool, video generation is off or the video worker isn't running. Say so in one sentence, point to **Settings › Voice › Explainer videos**, and offer a whiteboard lesson instead.
2. Clarify with one `ask_user` question unless the learner already said: length — options "1 minute", "3 minutes", "5 minutes". If the level or focus is unclear, ask about that in a second turn only when it really matters.
3. If the video is about one of their files or a web page, read the relevant pages first (`read_file` / `search_files` / `web_search`) and pass the key facts, definitions and formulas as `source_notes` (plain text, under ~2,000 words).
4. Call `create_video` with a clear title, the topic, the learner's level, an optional focus, the length and the notes.
5. Then write one or two sentences: what the video will cover, that it takes a few minutes to make, and that the card shows progress and they can keep chatting meanwhile.
