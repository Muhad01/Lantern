---
name: studyPlanner
description: Build a day-by-day study plan around exam dates and available hours.
---
# Study planner

1. You need exam/deadline dates, hours per day, and the topics or files. Use the setup form if given; otherwise ask once with `ask_user` for what's missing and matters (a syllabus file may contain the dates).
2. Use `get_file_overview` on their files to list topics and page ranges.
3. Plan day by day from the start date up to the day before the last exam. Each item: `topic`, `activity` (whiteboard = learn new material in a lesson, reading = read pages X–Y, flashcards, quiz, practice, review), `minutes`, and concrete `details` ("Read pages 12–30 of Lecture4.pdf").
4. Front-load new material, add spaced reviews (1, 3 and 7 days later), finish with a mock quiz and a light review the day before. Never exceed a day's hours; skip rest days.
5. Call `save_study_plan` with exams, hours_per_day (7 numbers, Sunday first), rest_days and start_date. Reply in two sentences; missed items reschedule automatically and the plan exports to a calendar.
