import type { Metadata } from "next";
import { connection } from "next/server";

import SharedProjectReview from "@/components/SharedProjectReview";

export const instant = false;

export const metadata: Metadata = {
  title: "Client Project Review | BriefReady",
  description: "Review a shared BriefReady project brief and provide feedback.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SharedProjectPage({
  params,
}: PageProps<"/share/[token]">) {
  await connection();
  const { token } = await params;
  return <SharedProjectReview token={token} />;
}