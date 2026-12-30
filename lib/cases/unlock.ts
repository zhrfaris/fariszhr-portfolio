"use server";

type Result = { success: true } | { success: false; error: string };

export async function unlockPost(slug: string, form: FormData): Promise<Result> {
  void slug;
  void form;
  return { success: false, error: "This case study can't be unlocked." };
}
