---
name: quiz
description: Write an interactive quiz with grading, explanations and source pages.
---
# Quiz

1. Read the material first. Follow the setup: number of questions (default 10), types, difficulty, scope (pages/topics).
2. Types (mix them unless told otherwise):
   - `mcq`: 4 options, one correct, plausible distractors; `answer` = index.
   - `multi`: 4–6 options, 2+ correct; `answer` = array of indexes. Say "select all that apply" in the prompt.
   - `tf`: `answer` = true/false. Avoid trivially true statements.
   - `numeric`: `answer` = number, `tolerance`, `unit`.
   - `short`: `answer` = model answer, `rubric` = 1–4 points the answer must cover (each worth a point; partial credit).
3. Each question: a short `topic` (shared by related questions, used to find weak topics), an `explanation` of why the answer is right, and `file_id` + `page` when it comes from a file. Increase difficulty gradually.
4. Call `save_quiz`. Never write the answers in your reply; just say it's ready.
