import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { parseObjectId } from "@/lib/study/common";
import { prepareTask, preparedHref } from "@/lib/feed/prepare";

/**
 * POST /api/feed/tasks/:id/start: where a task's button goes. Prepared materials open at once;
 * otherwise the quiz or review session is generated now (the learner asked, so no budget cap).
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/feed/tasks/[id]/start">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const { feedTasks } = await collections();
  const task = await feedTasks.findOne({ _id: parseObjectId((await ctx.params).id), userId: user._id });
  if (!task) throw new HttpError(404, "That task is no longer on your feed.");
  const ready = preparedHref(task);
  if (ready) return json({ href: ready });
  if (task.action?.href) return json({ href: task.action.href });
  if (!task.prepare) throw new HttpError(400, "This task has nothing to open.");
  await rateLimit(`feed-start:${user._id.toHexString()}`, 20, 3600);
  try {
    return json({ href: await prepareTask(user, task) });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, err instanceof Error ? err.message : "Couldn't prepare that. Try again.");
  }
});
