import { afterAll, beforeEach } from "vitest";
import { identityDb } from "../src/modules/identity/db";
import { schedulingDb } from "../src/modules/scheduling/db";
import { resetDatabase } from "./db";

// Every test starts from empty tables, so tests never depend on each other.
beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await Promise.allSettled([identityDb.$disconnect(), schedulingDb.$disconnect()]);
});
