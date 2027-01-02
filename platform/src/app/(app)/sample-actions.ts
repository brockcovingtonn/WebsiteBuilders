"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { addSample, clearSample, hasSample } from "@/lib/sample";

export async function loadSampleData() {
  const user = await requireUser();
  if (!(await hasSample())) await addSample(user.id);
  revalidatePath("/", "layout");
  redirect("/");
}

export async function removeSampleData() {
  await requireUser();
  await clearSample();
  revalidatePath("/", "layout");
  redirect("/");
}
