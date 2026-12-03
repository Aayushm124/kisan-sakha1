import sharp from "sharp";

const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "heif"]);
const MAX_SIDE = 1024;
const THUMB_SIDE = 256;

export class InvalidImageError extends Error {}

export interface ProcessedImage {
  /** JPEG, at most 1024px on the longest side. Sent to the model and stored. */
  image: Buffer;
  /** JPEG, at most 256px, for the history list. */
  thumbnail: Buffer;
}

/**
 * Checks the upload really is a photo (by decoding it, not by trusting the
 * file name or Content-Type), turns it upright, shrinks it, and re-encodes it.
 * Re-encoding drops all metadata, including the GPS location phones embed.
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  let format: string | undefined;
  let width = 0;
  let height = 0;
  try {
    ({ format, width = 0, height = 0 } = await sharp(input).metadata());
  } catch {
    throw new InvalidImageError("That file is not an image we can read. Please upload a JPG, PNG or WebP photo.");
  }
  if (!format || !ACCEPTED_FORMATS.has(format)) {
    throw new InvalidImageError("Please upload a JPG, PNG or WebP photo.");
  }
  if (width < 64 || height < 64) {
    throw new InvalidImageError("The photo is too small. Please take a closer photo of the affected leaf.");
  }

  const upright = sharp(input, { failOn: "error" }).rotate();
  const [image, thumbnail] = await Promise.all([
    upright
      .clone()
      .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer(),
    upright
      .clone()
      .resize(THUMB_SIDE, THUMB_SIDE, { fit: "cover" })
      .jpeg({ quality: 70 })
      .toBuffer(),
  ]);
  return { image, thumbnail };
}
