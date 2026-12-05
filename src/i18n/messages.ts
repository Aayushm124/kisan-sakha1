import type { Leaves } from "./core";
import { common } from "./sections/common";
import { home } from "./sections/home";
import { auth } from "./sections/auth";
import { mandi } from "./sections/mandi";
import { disease } from "./sections/disease";
import { market } from "./sections/market";
import { weather } from "./sections/weather";

const sections = { common, home, auth, mandi, disease, market, weather };

type Sections = typeof sections;
type English = { [K in keyof Sections]: Sections[K]["en"] };

export const messages = {
  en: Object.fromEntries(Object.entries(sections).map(([name, s]) => [name, s.en])) as English,
  hi: Object.fromEntries(Object.entries(sections).map(([name, s]) => [name, s.hi])),
};

export type MessageKey = Leaves<English>;
