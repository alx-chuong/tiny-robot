import { expect, it } from "vitest";
import { auditCampaign } from "../scripts/audit-campaign.ts";

it("admits a scripted solution through the public compact protocol in every room at both turn granularities", () => {
  const levels = auditCampaign();
  expect(levels).toHaveLength(100);
  for (const level of levels) {
    expect(level.single.length).toBeGreaterThanOrEqual(level.controls.minActions);
    expect(level.stagedScore).toBeGreaterThan(0);
    expect(level.singleScore).toBeGreaterThan(0);
  }
}, 30000);
