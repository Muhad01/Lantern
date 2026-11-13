import "server-only";
import { ObjectId, type Filter } from "mongodb";
import { collections, type ChunkDoc, type UserDoc } from "@/lib/server/db";
import { embedderFor, ensureVectorIndex } from "./embed";

export type SearchHit = {
  fileId: string;
  fileName: string;
  page: number;
  label: string;
  snippet: string;
  score: number;
};

export type SearchScope = {
  fileIds?: ObjectId[];
  subjectId?: ObjectId | null;
  pageFrom?: number;
  pageTo?: number;
};

const RRF_K = 60;

function cosine(a: number[], b: number[]) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

/**
 * Hybrid retrieval (spec 06 `search_files`): vector similarity + full-text, merged with reciprocal
 * rank fusion. Vector search uses Atlas Vector Search when the index exists, otherwise scores
 * candidates in the app (fine up to tens of thousands of chunks).
 */
export async function hybridSearch(
  user: UserDoc,
  query: string,
  scope: SearchScope = {},
  limit = 8,
): Promise<SearchHit[]> {
  const { chunks, files } = await collections();
  const embedder = await embedderFor(user);

  const base: Filter<ChunkDoc> = { userId: user._id };
  if (scope.fileIds?.length) base.fileId = { $in: scope.fileIds };
  if (scope.subjectId) base.subjectId = scope.subjectId;
  if (scope.pageFrom || scope.pageTo) {
    base.page = {
      ...(scope.pageFrom ? { $gte: scope.pageFrom } : {}),
      ...(scope.pageTo ? { $lte: scope.pageTo } : {}),
    };
  }

  // ---- vector half (chunks made with the current embedding model only) ----
  let vectorIds: ObjectId[] = [];
  const hasModelChunks = await chunks.findOne(
    { ...base, model: embedder.key },
    { projection: { _id: 1, dims: 1 } },
  );
  if (hasModelChunks) {
    const qv = await embedder.query(query);
    const dims = qv.length;
    const path = `v${dims}`;
    await ensureVectorIndex(dims);
    try {
      const filter: Record<string, unknown> = { userId: user._id, model: embedder.key };
      if (scope.fileIds?.length) filter.fileId = { $in: scope.fileIds };
      if (scope.subjectId) filter.subjectId = scope.subjectId;
      if (base.page) filter.page = base.page;
      const rows = await chunks
        .aggregate<{
          _id: ObjectId;
        }>([{ $vectorSearch: { index: `chunks_v${dims}`, path, queryVector: qv, numCandidates: 200, limit: 30, filter } }, { $project: { _id: 1 } }])
        .toArray();
      vectorIds = rows.map((r) => r._id);
    } catch {
      // No Atlas Vector Search (or the index is still building): score in the app.
      const cands = await chunks
        .find({ ...base, model: embedder.key }, { projection: { _id: 1, [path]: 1 } })
        .limit(20_000)
        .toArray();
      vectorIds = cands
        .map((c) => ({ id: c._id, s: cosine(qv, (c as Record<string, unknown>)[path] as number[]) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 30)
        .map((x) => x.id);
    }
  }

  // ---- full-text half ----
  let textIds: ObjectId[] = [];
  try {
    const rows = await chunks
      .find({ ...base, $text: { $search: query } }, { projection: { _id: 1, score: { $meta: "textScore" } } })
      .sort({ score: { $meta: "textScore" } })
      .limit(30)
      .toArray();
    textIds = rows.map((r) => r._id);
  } catch {
    textIds = [];
  }

  // ---- reciprocal rank fusion ----
  const score = new Map<string, number>();
  for (const list of [vectorIds, textIds]) {
    list.forEach((id, rank) =>
      score.set(id.toHexString(), (score.get(id.toHexString()) ?? 0) + 1 / (RRF_K + rank + 1)),
    );
  }
  const top = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  if (!top.length) return [];
  const docs = await chunks
    .find(
      { _id: { $in: top.map(([id]) => new ObjectId(id)) } },
      { projection: { fileId: 1, page: 1, label: 1, content: 1 } },
    )
    .toArray();
  const names = new Map(
    (
      await files
        .find(
          { _id: { $in: [...new Set(docs.map((d) => d.fileId.toHexString()))].map((i) => new ObjectId(i)) } },
          { projection: { name: 1 } },
        )
        .toArray()
    ).map((f) => [f._id.toHexString(), f.name]),
  );
  const byId = new Map(docs.map((d) => [d._id.toHexString(), d]));
  return top
    .map(([id, s]) => {
      const d = byId.get(id);
      if (!d) return null;
      return {
        fileId: d.fileId.toHexString(),
        fileName: names.get(d.fileId.toHexString()) ?? "file",
        page: d.page,
        label: d.label,
        snippet: d.content.slice(0, 600),
        score: Math.round(s * 10000) / 10000,
      };
    })
    .filter((x): x is SearchHit => Boolean(x));
}
