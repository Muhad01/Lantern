import type { BoardCommand, Rect } from "@/lib/shared/teach";

/** A mark drawn on a PDF page. */
export type PdfMark = {
  seq: number;
  cmd: "highlight" | "underline" | "circle" | "margin_note";
  rects: Rect[];
  color?: string;
  text?: string;
};

/** An item on the whiteboard. */
export type WbItem = { seq: number; id: string } & BoardCommand;
export type WbLink = {
  seq: number;
  cmd: "arrow" | "circle" | "highlight" | "underline";
  from?: string;
  to?: string;
  element?: string;
  label?: string;
  /** highlight / underline: just this phrase of the element (else all of it). */
  phrase?: string;
  color?: "yellow" | "green" | "blue";
};

export type BoardState = {
  // PDF
  page: number;
  marks: Record<number, PdfMark[]>;
  zoom: Rect | "fit";
  // Whiteboard
  boards: { items: WbItem[]; links: WbLink[] }[];
  board: number;
  /** Seq of the newest command, so fresh items can animate in. */
  latest: number;
};

export const emptyBoard = (page = 1): BoardState => ({
  page,
  marks: {},
  zoom: "fit",
  boards: [{ items: [], links: [] }],
  board: 0,
  latest: 0,
});

/** Applies one board command (spec 07 catalog). Pure, so a session can be rebuilt from its events. */
export function applyCommand(s: BoardState, seq: number, c: BoardCommand): BoardState {
  const next: BoardState = { ...s, latest: seq };
  switch (c.cmd) {
    case "go_to_page":
      next.page = c.page ?? s.page;
      next.zoom = "fit";
      return next;
    case "zoom":
      if (c.page && c.page !== s.page) next.page = c.page;
      next.zoom = c.region ?? "fit";
      return next;
    case "highlight":
    case "underline":
    case "margin_note":
    case "circle": {
      if (c.rects?.length && c.page) {
        const mark: PdfMark = { seq, cmd: c.cmd, rects: c.rects, color: c.color, text: c.text };
        next.marks = { ...s.marks, [c.page]: [...(s.marks[c.page] ?? []), mark] };
        next.page = c.page;
        return next;
      }
      if (c.cmd === "circle" && c.element) return withLink(next, { seq, cmd: "circle", element: c.element });
      if ((c.cmd === "highlight" || c.cmd === "underline") && c.element)
        return withLink(next, { seq, cmd: c.cmd, element: c.element, phrase: c.phrase, color: c.color });
      return s;
    }
    case "write":
    case "bullet_list":
    case "equation":
    case "diagram":
    case "insert_slide":
    case "quiz": {
      const boards = s.boards.slice();
      const cur = boards[s.board];
      boards[s.board] = { ...cur, items: [...cur.items, { ...c, seq, id: c.id ?? `e${seq}` }] };
      next.boards = boards;
      return next;
    }
    case "arrow":
      return withLink(next, { seq, cmd: "arrow", from: c.from, to: c.to, label: c.label });
    case "new_page":
      next.boards = [...s.boards, { items: [], links: [] }];
      next.board = next.boards.length - 1;
      return next;
    case "clear_region": {
      const boards = s.boards.slice();
      boards[s.board] = { items: [], links: [] };
      next.boards = boards;
      return next;
    }
    default:
      return s;
  }
}

function withLink(s: BoardState, link: WbLink): BoardState {
  const boards = s.boards.slice();
  const cur = boards[s.board];
  boards[s.board] = { ...cur, links: [...cur.links, link] };
  return { ...s, boards };
}

/** A quick check, written onto the current whiteboard page (spec 09 lesson flow step 5). */
export const quizCommand = (question: string, options: string[]): BoardCommand => ({
  cmd: "quiz",
  text: question,
  options,
});
