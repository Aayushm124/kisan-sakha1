import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { InvalidImageError, processImage } from "../src/diagnosis/image.js";
import { leafPhoto } from "./helpers/fixtures.js";

describe("processImage", () => {
  it("shrinks the photo, makes a thumbnail and strips EXIF/GPS", async () => {
    const input = await leafPhoto(1600, 1200);
    expect((await sharp(input).metadata()).exif).toBeDefined();

    const { image, thumbnail } = await processImage(input);
    const full = await sharp(image).metadata();
    const thumb = await sharp(thumbnail).metadata();
    expect([full.format, full.width, full.height]).toEqual(["jpeg", 1024, 768]);
    expect([thumb.width, thumb.height]).toEqual([256, 256]);
    expect(full.exif).toBeUndefined();
  });

  it("keeps small photos at their size", async () => {
    const { image } = await processImage(await leafPhoto(400, 300));
    expect((await sharp(image).metadata()).width).toBe(400);
  });

  it("rejects files that are not images, unsupported formats and tiny images", async () => {
    await expect(processImage(Buffer.from("not an image at all"))).rejects.toThrow(InvalidImageError);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"/>');
    await expect(processImage(svg)).rejects.toThrow("JPG, PNG or WebP");
    await expect(processImage(await leafPhoto(40, 40))).rejects.toThrow("too small");
  });
});
