import { createLetterFromText } from "./letters";
import { getSampleLetter } from "./samples";
import { store } from "./store";
import type { Family, Letter, User } from "./types";

export const DEMO_USER_ID = "demo-user";
export const DEMO_FAMILY_ID = "demo-family";

export async function ensureDemoData(): Promise<number> {
  const user = await store.get<User>("users", DEMO_USER_ID);
  const family = await store.get<Family>("families", DEMO_FAMILY_ID);
  if (!user || !family) return 0;

  const existing = (await store.list<Letter>("letters")).filter(
    (letter) => letter.familyId === DEMO_FAMILY_ID && !letter.deletedAt,
  );
  if (existing.length > 0) return 0;

  const samples = [
    getSampleLetter("irs-cp2000"),
    getSampleLetter("hospital-bill"),
  ];

  let created = 0;
  for (const sample of samples) {
    await createLetterFromText({
      user,
      family,
      text: sample.text,
      fileName: `${sample.title}.txt`,
      letterType: sample.letterType,
      whose: "Myself",
      language: "English",
      sourceKind: "sample",
      consent: true,
      sendSummaryEmail: false,
      forceDemo: true,
    });
    created += 1;
  }
  return created;
}
