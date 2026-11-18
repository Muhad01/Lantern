import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import FullScreenNotice from "@/components/FullScreenNotice";
import ReplayPlayer from "@/components/session/ReplayPlayer";
import { replayActivity, replayData } from "@/lib/teach/replay";

export const metadata: Metadata = { title: "Lesson replay", robots: { index: false, follow: false } };

/**
 * /replay/[token]: a public, read-only replay of a whiteboard lesson (spec 09). Anyone with the
 * link can watch it; once the owner revokes it the page says so.
 */
export default function Page({ params }: PageProps<"/replay/[token]">) {
  return (
    <Suspense fallback={<div className="ln-root tb-root" aria-busy="true" />}>
      <Replay params={params} />
    </Suspense>
  );
}

async function Replay({ params }: Pick<PageProps<"/replay/[token]">, "params">) {
  await connection();
  const { token } = await params;
  const activity = await replayActivity(token);
  if (!activity) {
    return (
      <FullScreenNotice title="This replay is no longer available" action={{ href: "/", label: "About Lantern" }}>
        The link is wrong, or its owner turned it off.
      </FullScreenNotice>
    );
  }
  return <ReplayPlayer data={await replayData(activity)} token={token} />;
}
