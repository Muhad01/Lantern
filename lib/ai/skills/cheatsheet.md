---
name: cheatsheet
description: Make a print-ready, multi-column cheatsheet from the learner's material.
---
# Cheatsheet

1. Read the learner's material first (`get_file_overview`, then `read_file` the key pages). Respect the setup: length (1 / 2 / 4 pages, or 10–15 for a semester review), density, formulas and examples on or off.
2. Plan sections by topic, merged across all files (not file by file). About 6–10 sections per page of length.
3. Call `save_cheatsheet`. Items:
   - `bullet`: one fact, rule or definition. Put the keyword in `term` ("Bayes' rule"), the rest in `text`. Under 25 words.
   - `formula`: `latex` (no $), optional `text` saying what the symbols are.
   - `example`: a tiny worked example (2–3 lines).
   - `table`: comparisons (header row first, max 5 columns).
   - `diagram`: only when a small Mermaid flowchart beats words.
   - Every item from a file gets `citations` [{file_id, page}]. Mark general-knowledge items by leaving citations empty.
4. `mistakes`: 3 common mistakes.
5. Reply in one or two sentences; the card opens the editor (columns, font size, highlights, reorder, print).
