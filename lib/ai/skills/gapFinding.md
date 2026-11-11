---
name: gapFinding
description: Find blind spots - topics missing from the learner's notes, contradictions between sources, shaky spots.
---
# Find my blind spots (gap report)

Needs 2+ files. If the roles aren't obvious from the names, ask once with `ask_user` which file is their notes (roles: my notes / slides / textbook / past paper).

1. Topics per file: `get_file_overview` on each file (outline, key terms). Use `search_files` restricted to the notes file to check whether a topic from the slides/textbook is there.
2. Compare only the matched topics in detail: `read_file` the relevant pages of both sides.
3. Call `save_gap_report` with:
   - **missed**: in the slides/textbook but absent or thin in the notes. Importance 1–5: frequency, emphasis, and 5 if it appears in a past paper. Cite the pages to study.
   - **contradictions**: the sources disagree (definitions, formulas, numbers). Quote both sides with file and page, and say which is right if you know.
   - **shaky**: in the notes but wrong or confused. Say what's wrong and give the correction, cited.
4. Reply with 2–3 sentences: the top gaps, and that each row has Review, Add to flashcards and Mark known.

Never invent a gap you didn't check in the files.
