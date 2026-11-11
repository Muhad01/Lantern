import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import FullScreenNotice from "@/components/FullScreenNotice";
import { LanternMark } from "@/components/Brand";
import SharedConversation from "@/components/chat/SharedConversation";
import { collections } from "@/lib/server/db";
import { toChatMessage } from "@/lib/server/conversations";

export const metadata: Metadata = { title: "Shared conversation", robots: { index: false } };

/**
 * /share/[token]: public read-only conversation (spec 05). Files are hidden (names only), step
 * details are hidden (they can include memory), and revoking the link makes this page 404.
 */
export default function Page({ params }: PageProps<"/share/[token]">) {
  return (
    <Suspense fallback={<div className="ln-root share-page" aria-busy="true" />}>
      <Shared params={params} />
    </Suspense>
  );
}

async function Shared({ params }: Pick<PageProps<"/share/[token]">, "params">) {
  await connection();
  const { token } = await params;
  const { activities, messages } = await collections();
  const activity = /^[\w-]{20,100}$/.test(token) ? await activities.findOne({ shareToken: token }) : null;
  if (!activity) {
    return (
      <FullScreenNotice title="This link isn't available" action={{ href: "/", label: "About Lantern" }}>
        This shared conversation doesn&apos;t exist, or its owner turned the link off.
      </FullScreenNotice>
    );
  }
  const docs = await messages.find({ activityId: activity._id }).sort({ createdAt: 1 }).toArray();
  const msgs = docs
    .filter((d) => d.status !== "streaming")
    .map(toChatMessage)
    .map((m) => ({ ...m, feedback: null, meta: m.meta ? { tool: m.meta.tool } : null }));

  return (
    <div className="ln-root share-page">
      <header className="share-page__top">
        <Link className="plain lp-brand" href="/">
          <LanternMark size={22} />
          <b>Lantern</b>
        </Link>
        <span className="ln-badge ln-badge--neutral">Read-only shared conversation</span>
      </header>
      <main className="share-page__main">
        <h1 className="h-title">{activity.title}</h1>
        <SharedConversation messages={msgs} />
        <p className="ln-muted share-page__note">
          Files are hidden in shared links. <Link href="/">Learn with Lantern</Link>, free and open source.
        </p>
      </main>
    </div>
  );
}
