import photo from "@/assets/sample-tomato-leaf.jpg";
import type { Lang } from "@/i18n/core";
import type { Diagnosis } from "@/lib/diagnosisApi";

/**
 * A finished scan that visitors can read without an account.
 *
 * These are real answers: the photo below was scanned on the live site and the
 * AI's reply was saved here word for word. Don't edit the wording. To replace a
 * sample, scan the photo again and paste the new reply. While a language has no
 * scan, the page shows the other one; with none, it only offers to log in.
 */
const SCANS: Partial<Record<Lang, Diagnosis>> = {};

/** Cropped from the original. The licence asks for this credit wherever the photo is shown. */
export const SAMPLE_PHOTO = {
  src: photo,
  credit: "Clemson University, USDA Cooperative Extension Slide Series",
  source: "https://commons.wikimedia.org/wiki/File:Alternaria_solani_-_leaf_lesions.jpg",
  licence: "CC BY 3.0 US",
  licenceUrl: "https://creativecommons.org/licenses/by/3.0/us/",
};

export function pickSample(lang: Lang, scans = SCANS): Diagnosis | undefined {
  return scans[lang] ?? scans.en ?? scans.hi;
}
