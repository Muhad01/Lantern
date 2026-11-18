import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { ObjectId } from "mongodb";
import { Suspense } from "react";
import FullScreenNotice from "@/components/FullScreenNotice";
import ReplayPlayer from "@/components/session/ReplayPlayer";
import { collections } from "@/lib/server/db";
import { SESSION_COOKIE, userFromToken } from "@/lib/server/session";
import { replayData } from "@/lib/teach/replay";

export const metadata: Metadata = { title: "Lesson replay" };

/** /whiteboard/[id]/replay: the owner's replay of a finished lesson (History opens ended lessons here, spec 13). */
export default function Page({ params }: PageProps<"/whiteboard/[id]/replay">) {
  return (
    <Suspense fallback={<div className="ln-root tb-root" aria-busy="true" />}>
      <OwnerReplay params={params} />
    </Suspense>
  );
}

async function OwnerReplay({ params }: Pick<PageProps<"/whiteboard/[id]/replay">, "params">) {
  await connection();
  const { id } = await params;
  const user = await userFromToken((await cookies()).get(SESSION_COOKIE)?.value);
  const { activities } = await collections();
  const a =
    user && ObjectId.isValid(id)
      ? await activities.findOne({ _id: new ObjectId(id), userId: user._id, type: "whiteboard", session: { $exists: true } })
      : null;
  if (!a) {
    return (
      <FullScreenNotice title="This lesson isn't available" action={{ href: "/history", label: "Back to History" }}>
        It was deleted, or it belongs to another account.
      </FullScreenNotice>
    );
  }
  return <ReplayPlayer data={await replayData(a)} slideSrc={`/api/sessions/${id}/slides`} resumeHref={`/whiteboard/${id}`} />;
}
