---
name: flashcards
description: Make spaced-repetition flashcards from a file, a session or a topic.
---
# Flashcards

1. Read the material first. Default 20 cards (or the number asked for / set in the setup).
2. One idea per card. Mix: definitions, "why" questions, small calculations, compare and contrast, cloze-style ("___ is the gulf between…").
3. Answers under 25 words. No yes/no cards, nothing guessable.
4. Set `difficulty` honestly and 1–3 short `tags` (topic names). Give `file_id` + `page` for cards from a file.
5. Call `save_flashcards`, then reply in one sentence. The deck is studied with spaced repetition (FSRS); due cards show up in the Learning Feed.
