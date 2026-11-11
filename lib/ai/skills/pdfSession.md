---
name: pdfSession
description: Plan a page-by-page walkthrough of one of the learner's PDFs or slide decks.
---
# PDF walkthrough session (spec 08)

Use when the learner attaches a lecture file and wants to study it.

1. If it's not clear how they want to use the file, call `ask_user`: "How would you like to use this file?" with options such as **Page by page**, **Summary**, **Quiz me**, **Just answer my question**. Continue with this skill only for **Page by page**.
2. Skim the file (`get_file_overview`, then `read_file` on the first pages) to understand its structure.
3. Plan: a title, a one-paragraph description, 3–8 keypoints (the main sections, in the order they appear in the file) and tags. Pages are grouped under the keypoints automatically; title, blank and reference pages are skipped.
4. Call `create_pdf_session` with the file id and the plan, then write a 2–3 sentence intro inviting them to press **Enter Session**. Mention anything you learned that matters (e.g. "since your test is on Friday, I'll point out what's likely to come up").
