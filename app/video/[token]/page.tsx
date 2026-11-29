import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import FullScreenNotice from "@/components/FullScreenNotice";
import SharedVideoActions from "@/components/video/SharedVideoActions";
import { collections } from "@/lib/server/db";

export const metadata: Metadata = { title: "Explainer video", robots: { index: false, follow: false } };

/**
 * /video/[token]: a public explainer video (spec 14 sharing). Anyone with the link can watch and
 * download it; once the owner revokes the link the page says so.
 */
export default function Page({ params }: PageProps<"/video/[token]">) {
  return (
    <Suspense fallback={<div className="ln-root" aria-busy="true" />}>
      <SharedVideo params={params} />
    </Suspense>
  );
}

async function SharedVideo({ params }: Pick<PageProps<"/video/[token]">, "params">) {
  await connection();
  const { token } = await params;
  const v = token.length >= 20 ? await (await collections()).videos.findOne({ shareToken: token }) : null;
  if (!v?.fileId) {
    return (
      <FullScreenNotice title="This video is no longer available" action={{ href: "/", label: "About Lantern" }}>
        The link is wrong, or its owner turned it off.
      </FullScreenNotice>
    );
  }
  return (
    <main className="ln-root vid-share">
      <h1 className="h-title" style={{ margin: 0 }}>
        {v.title}
      </h1>
      <video className="vid-player" controls preload="metadata" src={`/api/v/${token}/file`}>
        <track kind="captions" src={`/api/v/${token}/captions`} srcLang="en" label="Captions" default />
      </video>
      <SharedVideoActions token={token} />
      <p className="ln-muted" style={{ fontSize: 13, margin: 0 }}>
        Made with <Link className="ln-link" href="/">Lantern</Link>, the open-source AI tutor.
      </p>
    </main>
  );
}
