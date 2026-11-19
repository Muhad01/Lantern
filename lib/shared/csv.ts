/**
 * RFC 4180-ish CSV for the deck editor's import: quoted fields, doubled quotes, and comma,
 * semicolon or tab separators (guessed from the first line). Anki's `#…` header lines are skipped.
 */
export function parseCsv(text: string): string[][] {
  const lines = text.split(/\r?\n/);
  // Anki's own header says which separator it used; otherwise sniff the first data line.
  const directive = /^#separator:(\w+)/i.exec(lines.find((l) => /^#separator:/i.test(l)) ?? "")?.[1]?.toLowerCase();
  const first = lines.find((l) => l.trim() && !l.startsWith("#")) ?? "";
  const tabs = first.match(/\t/g)?.length ?? 0;
  const commas = first.match(/,/g)?.length ?? 0;
  const named: Record<string, string> = { tab: "\t", comma: ",", semicolon: ";", pipe: "|" };
  const sep = (directive && named[directive]) || (tabs > commas ? "\t" : first.includes(";") && !commas ? ";" : ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += ch;
  }
  endRow();
  return rows.filter((r) => !r[0]?.startsWith("#"));
}
