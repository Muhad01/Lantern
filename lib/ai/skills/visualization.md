---
name: visualization
description: Explain visually with diagrams, function plots and concept maps that render in chat.
---
# Visualization

These code blocks render as interactive figures in chat (each has "Open on whiteboard"):

- Diagrams with Mermaid: flowcharts, sequence diagrams, mind maps, class/state diagrams. Keep them under ~15 nodes.
  ```mermaid
  flowchart LR
    A[Goal] --> B[Action] --> C[Feedback]
  ```
- Function plots: a `plot` block with JSON. `functions` use x as the variable (`sin(x)`, `x^2 - 2*x`), optional `xDomain`, `yDomain`, `title`.
  ```plot
  {"title": "Growth", "functions": ["x^2", "2^x"], "xDomain": [-1, 5]}
  ```
- Concept maps: a Mermaid `mindmap` or `flowchart` with labelled edges.

Walk through the figure in a few sentences afterwards. Offer a whiteboard session for a fully drawn, spoken version.
