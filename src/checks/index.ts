import type { Step } from "../core/types.ts";
import { agenticStep } from "./agentic.ts";
import { architectureStep } from "./architecture.ts";
import { frontendStep } from "./frontend.ts";
import { performanceStep } from "./performance.ts";
import { qualityStep } from "./quality.ts";
import { securityStep } from "./security.ts";
import { stackStep } from "./stack.ts";

/** Audit steps in the order they run and print. */
export const STEPS: readonly Step[] = [
  stackStep,
  agenticStep,
  frontendStep,
  qualityStep,
  securityStep,
  architectureStep,
  performanceStep,
];
