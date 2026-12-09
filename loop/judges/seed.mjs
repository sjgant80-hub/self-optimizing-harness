// seed.mjs — the seed's own gate: the plan the night starts from is a valid plan and runs a case to a report.
import { validatePlan, run } from '../../src/harness.mjs';

export const seedPasses = (plan, cases) => validatePlan(plan).ok && run(cases[0], plan) !== null;
