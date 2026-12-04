import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { requireUser, type VerifyToken } from "../auth/middleware.js";
import { DiagnosisBusyError, DiagnosisFailedError, DiagnosisProviderError, type Diagnoser } from "./gemini.js";
import { InvalidImageError, processImage } from "./image.js";
import type { DiagnosisRepository } from "./repository.js";

export interface DiagnosisDeps {
  repo: DiagnosisRepository;
  diagnoser: Diagnoser;
  verifyToken: VerifyToken;
  /** Diagnoses each user may run per rolling 24 hours (protects the AI quota). */
  dailyLimit: number;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 },
});

const createBody = z.object({
  cropHint: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((value) => value || undefined),
  language: z.enum(["en", "hi"]).default("en"),
});

const idParam = z.object({ id: z.uuid() });

export function diagnosisRouter(deps: DiagnosisDeps | null) {
  const router = Router();

  if (!deps) {
    // The server can run without an AI key; say so plainly instead of failing obscurely.
    router.use((_req, res) => {
      res.status(503).json({ error: "Disease detection is not set up on this server yet." });
    });
    return router;
  }

  router.use(requireUser(deps.verifyToken, "Please log in to use disease detection."));
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });

  router.post("/", (req, res, next) => {
    upload.single("photo")(req, res, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        const message =
          error.code === "LIMIT_FILE_SIZE" ? "The photo is larger than 10 MB." : "Please upload exactly one photo.";
        res.status(400).json({ error: message });
        return;
      }
      next(error);
    });
  });

  router.post("/", async (req, res) => {
    const userId = req.user!.id;
    if (!req.file) {
      res.status(400).json({ error: "Please attach a photo of the crop." });
      return;
    }
    const body = createBody.parse(req.body);

    const used = await deps.repo.countSince(userId, new Date(Date.now() - 24 * 60 * 60 * 1000));
    if (used >= deps.dailyLimit) {
      res.status(429).json({
        error: `You have used all ${deps.dailyLimit} scans for today. Please try again tomorrow.`,
      });
      return;
    }

    let processed;
    try {
      processed = await processImage(req.file.buffer);
    } catch (error) {
      if (error instanceof InvalidImageError) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }

    let result;
    let model: string;
    try {
      ({ result, model } = await deps.diagnoser.diagnose({
        imageJpeg: processed.image,
        cropHint: body.cropHint,
        language: body.language,
      }));
    } catch (error) {
      if (error instanceof DiagnosisBusyError) {
        console.error(`[diagnosis] all models busy (${deps.diagnoser.models.join(", ")}): ${error.message}`);
        res.status(503).json({ error: error.message });
        return;
      }
      if (error instanceof DiagnosisFailedError) {
        console.error(`[diagnosis] unusable AI reply (models ${deps.diagnoser.models.join(", ")}): ${error.message}`);
        res.status(502).json({ error: error.message });
        return;
      }
      if (error instanceof DiagnosisProviderError) {
        console.error(
          `[diagnosis] Gemini rejected the request (models ${deps.diagnoser.models.join(", ")}, status ${error.status ?? "?"}): ${error.message}`,
        );
        res.status(502).json({
          error: `The AI service returned an error${error.status ? ` (${error.status})` : ""}: ${error.message}`,
        });
        return;
      }
      throw error;
    }

    const record = await deps.repo.create({
      userId,
      cropHint: body.cropHint ?? null,
      language: body.language,
      model,
      result,
      image: processed.image,
      thumbnail: processed.thumbnail,
    });
    res.status(201).json(record);
  });

  router.get("/", async (req, res) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) }).parse(req.query);
    res.json({ items: await deps.repo.list(req.user!.id, limit) });
  });

  router.get("/:id", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const record = await deps.repo.get(req.user!.id, id);
    if (!record) {
      res.status(404).json({ error: "Scan not found" });
      return;
    }
    res.json(record);
  });

  router.get("/:id/image", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { size } = z.object({ size: z.enum(["full", "thumb"]).default("full") }).parse(req.query);
    const image = await deps.repo.getImage(req.user!.id, id, size);
    if (!image) {
      res.status(404).json({ error: "Scan not found" });
      return;
    }
    res.type("image/jpeg").send(image);
  });

  router.delete("/:id", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const removed = await deps.repo.remove(req.user!.id, id);
    if (!removed) {
      res.status(404).json({ error: "Scan not found" });
      return;
    }
    res.status(204).end();
  });

  return router;
}
