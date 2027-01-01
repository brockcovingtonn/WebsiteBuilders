import { notFound } from "next/navigation";
import { Builder } from "@/components/builder";
import { aiReady } from "@/lib/ai";
import { requireUser } from "@/lib/auth";
import { getBusiness, getSite, siteImages } from "@/lib/data";

export const metadata = { title: "Builder" };

export default async function BuilderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string }> }) {
  await requireUser();
  const site = await getSite((await params).id);
  if (!site) notFound();
  const [business, images, { note }] = await Promise.all([getBusiness(site.businessId), siteImages(site.id), searchParams]);
  return <Builder key={site.id} site={{ id: site.id, name: site.name, doc: site.doc, revision: site.revision }} business={{ id: site.businessId, name: business?.name ?? "" }} images={images} live={!!site.liveAt} aiReady={aiReady()} note={typeof note === "string" ? note.slice(0, 500) : ""} />;
}
