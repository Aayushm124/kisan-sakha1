import express, { Router } from "express";
import { z } from "zod";
import { requireUser, type VerifyToken } from "../auth/middleware.js";
import type { AlertRepository } from "./repository.js";

export interface AlertDeps {
  repo: AlertRepository;
  verifyToken: VerifyToken;
  defaultState: string;
  /** Alerts each user may keep. */
  maxPerUser?: number;
}

const createBody = z.object({
  state: z.string().trim().min(1).max(60).optional(),
  district: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .transform((value) => (value && value.toLowerCase() !== "all" ? value : null)),
  commodity: z.string().trim().min(1, "Choose a crop").max(80),
  direction: z.enum(["above", "below"]),
  targetPrice: z.coerce.number().positive("Enter a price above 0").max(1_000_000),
});

const idParam = z.object({ id: z.uuid() });

export function alertRouter(deps: AlertDeps | null) {
  const router = Router();
  if (!deps) {
    router.use((_req, res) => {
      res.status(503).json({ error: "Price alerts are not set up on this server yet." });
    });
    return router;
  }
  const maxPerUser = deps.maxPerUser ?? 10;

  router.use(requireUser(deps.verifyToken, "Please log in to manage price alerts."));
  router.use(express.json({ limit: "10kb" }));
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });

  router.get("/", async (req, res) => {
    res.json({ items: await deps.repo.list(req.user!.id) });
  });

  router.post("/", async (req, res) => {
    const body = createBody.parse(req.body);
    const user = req.user!;
    if (!user.email) {
      res.status(400).json({ error: "Your account has no email address to send alerts to." });
      return;
    }
    if ((await deps.repo.count(user.id)) >= maxPerUser) {
      res.status(400).json({ error: `You can keep up to ${maxPerUser} alerts. Delete one to add another.` });
      return;
    }
    const alert = await deps.repo.create({
      userId: user.id,
      email: user.email,
      state: body.state ?? deps.defaultState,
      district: body.district,
      commodity: body.commodity,
      direction: body.direction,
      targetPrice: body.targetPrice,
    });
    res.status(201).json(alert);
  });

  router.patch("/:id", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { active } = z.object({ active: z.boolean() }).parse(req.body);
    const alert = await deps.repo.setActive(req.user!.id, id, active);
    if (!alert) {
      res.status(404).json({ error: "Alert not found" });
      return;
    }
    res.json(alert);
  });

  router.delete("/:id", async (req, res) => {
    const { id } = idParam.parse(req.params);
    if (!(await deps.repo.remove(req.user!.id, id))) {
      res.status(404).json({ error: "Alert not found" });
      return;
    }
    res.status(204).end();
  });

  return router;
}
