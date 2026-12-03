import sharp from "sharp";
import type { DiagnosisResult } from "../../src/diagnosis/schema.js";

/** A real (synthetic) photo: green square with a brown "lesion", plus EXIF/GPS metadata. */
export async function leafPhoto(width = 1600, height = 1200) {
  const spot = Math.max(1, Math.floor(Math.min(width, height) / 6));
  return sharp({ create: { width, height, channels: 3, background: { r: 40, g: 140, b: 60 } } })
    .composite([
      {
        input: await sharp({ create: { width: spot, height: spot, channels: 3, background: { r: 120, g: 80, b: 30 } } })
          .png()
          .toBuffer(),
        top: Math.floor(height / 4),
        left: Math.floor(width / 4),
      },
    ])
    .withExif({ IFD0: { Make: "TestPhone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "23/1 15/1 0/1" } })
    .jpeg()
    .toBuffer();
}

export const sampleResult: DiagnosisResult = {
  isPlantPhoto: true,
  photoUsable: true,
  crop: "Tomato",
  status: "diseased",
  diagnosis: { name: "Early blight", scientificName: "Alternaria solani", cause: "fungal", confidence: "high" },
  severity: "moderate",
  symptoms: ["Brown spots with rings on older leaves"],
  treatment: {
    immediate: ["Remove and destroy badly affected leaves"],
    organic: ["Spray neem oil 5 ml per litre"],
    chemical: ["Mancozeb 75% WP, follow the label dose"],
  },
  prevention: ["Rotate crops", "Avoid wetting leaves"],
  seeExpertIf: "Spots spread quickly; contact your KVK or Kisan Call Centre 1800-180-1551.",
  summary: "Your tomato has early blight. Remove affected leaves and spray.",
};
