import express, { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { optionalUser, requireUser, type VerifyToken } from "../auth/middleware.js";
import { InvalidImageError, processImage } from "../diagnosis/image.js";
import { CATEGORIES, UNITS, type ListingRepository } from "./repository.js";

export interface ListingDeps {
  repo: ListingRepository;
  verifyToken: VerifyToken;
  /** Available listings one seller may have at a time. */
  maxActivePerUser?: number;
  /** New listings one seller may post per rolling 24 hours. */
  maxPerDay?: number;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 20 },
});

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value && value.toLowerCase() !== "all" ? value : undefined));

const listingBody = z.object({
  sellerName: text(60).min(2, "Enter your name"),
  // Indian mobile numbers: 10 digits starting 6-9, optionally written with +91 / 0 / spaces.
  phone: z
    .string()
    .transform((value) => value.replace(/[\s-]/g, "").replace(/^(\+91|91|0)(?=\d{10}$)/, ""))
    .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number")),
  category: z.enum(CATEGORIES),
  commodity: text(60).min(2, "Enter the crop"),
  variety: text(60).default(""),
  quantity: z.coerce.number().positive("Enter a quantity above 0").max(1_000_000),
  unit: z.enum(UNITS),
  price: z.coerce.number().positive("Enter a price above 0").max(10_000_000),
  organic: z
    .union([z.boolean(), z.enum(["true", "false", "on"])])
    .default(false)
    .transform((value) => value === true || value === "true" || value === "on"),
  state: text(60).min(2, "Choose a state"),
  district: text(80).min(2, "Enter your district"),
  description: text(1000).default(""),
});

const browseQuery = z.object({
  state: optionalText(60),
  district: optionalText(80),
  category: z
    .enum(CATEGORIES)
    .optional()
    .or(z.literal("all").transform(() => undefined)),
  search: optionalText(80),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
  includeSold: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  limit: z.coerce.number().int().min(1).max(48).default(24),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

const updateBody = z
  .object({
    status: z.enum(["available", "sold"]).optional(),
    price: z.coerce.number().positive().max(10_000_000).optional(),
    quantity: z.coerce.number().positive().max(1_000_000).optional(),
    description: text(1000).optional(),
  })
  .strict();

const idParam = z.object({ id: z.uuid() });

export function listingRouter(deps: ListingDeps | null) {
  const router = Router();
  if (!deps) {
    router.use((_req, res) => {
      res.status(503).json({ error: "The marketplace is not set up on this server yet." });
    });
    return router;
  }
  const maxActive = deps.maxActivePerUser ?? 20;
  const maxPerDay = deps.maxPerDay ?? 10;
  const signedIn = requireUser(deps.verifyToken, "Please log in to sell on the marketplace.");

  router.use(optionalUser(deps.verifyToken));

  // ---- public
  router.get("/", async (req, res) => {
    const filters = browseQuery.parse(req.query);
    res.set("Cache-Control", "no-store");
    res.json(await deps.repo.browse(filters));
  });

  router.get("/facets", async (_req, res) => {
    res.json(await deps.repo.facets());
  });

  router.get("/mine", signedIn, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json({ items: await deps.repo.mine(req.user!.id) });
  });

  router.get("/:id", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const listing = await deps.repo.get(id);
    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    const { sellerId, phone, ...rest } = listing;
    res.set("Cache-Control", "private, no-store");
    // The phone number is for signed-in visitors only, so it isn't scraped from public pages.
    res.json({
      ...rest,
      phone: req.user ? phone : null,
      contactRequiresLogin: !req.user && Boolean(phone),
      mine: Boolean(req.user && sellerId === req.user.id),
    });
  });

  router.get("/:id/image", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { size } = z.object({ size: z.enum(["full", "thumb"]).default("full") }).parse(req.query);
    const image = await deps.repo.image(id, size);
    if (!image) {
      res.status(404).json({ error: "No photo" });
      return;
    }
    res.set("Cache-Control", "public, max-age=86400");
    // Helmet sets Cross-Origin-Resource-Policy: same-origin; the frontend lives on another origin.
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.type("image/jpeg").send(image);
  });

  // ---- signed-in sellers
  router.post(
    "/",
    signedIn,
    (req, res, next) => {
      upload.single("photo")(req, res, (error: unknown) => {
        if (error instanceof multer.MulterError) {
          res.status(400).json({
            error: error.code === "LIMIT_FILE_SIZE" ? "The photo is larger than 10 MB." : "Please attach one photo at most.",
          });
          return;
        }
        next(error);
      });
    },
    async (req, res) => {
      const sellerId = req.user!.id;
      const body = listingBody.parse(req.body);

      if ((await deps.repo.countCreatedSince(sellerId, new Date(Date.now() - 86_400_000))) >= maxPerDay) {
        res.status(429).json({ error: `You can post up to ${maxPerDay} listings a day. Please try again tomorrow.` });
        return;
      }
      if ((await deps.repo.countAvailable(sellerId)) >= maxActive) {
        res.status(400).json({ error: `You can have up to ${maxActive} listings for sale. Mark some as sold first.` });
        return;
      }

      let photo = null;
      if (req.file) {
        try {
          photo = await processImage(req.file.buffer);
        } catch (error) {
          if (error instanceof InvalidImageError) {
            res.status(400).json({ error: error.message });
            return;
          }
          throw error;
        }
      }
      res.status(201).json(await deps.repo.create(sellerId, body, photo));
    },
  );

  router.patch("/:id", signedIn, express.json({ limit: "10kb" }), async (req, res) => {
    const { id } = idParam.parse(req.params);
    const changes = updateBody.parse(req.body);
    const listing = await deps.repo.update(req.user!.id, id, changes);
    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    res.json(listing);
  });

  router.delete("/:id", signedIn, async (req, res) => {
    const { id } = idParam.parse(req.params);
    if (!(await deps.repo.remove(req.user!.id, id))) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    res.status(204).end();
  });

  return router;
}
