import { expect, test, type Page } from "@playwright/test";

import { E2E_CREATOR_EMAIL, E2E_CREATOR_PASSWORD } from "../../playwright.config";

/**
 * Overworld progression: a 2-quest battle game shows the map phase with a
 * fast-travel list; quest 2 stays locked until quest 1 is cleared. All
 * interaction is text/role based — the 3D canvas is never touched (the
 * fast-travel list is the accessibility contract).
 */

const GAME_TITLE = "E2E Island Hopper";
const Q1_STEM = "What is 2 + 2?";
const Q2_STEM = "What is 3 + 3?";

async function addMcq(page: Page, stem: string, correct: string) {
  await page.getByRole("button", { name: "Add question" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Option rows render dynamically; a router.refresh from a preceding
  // outline action can remount the dialog — wait for a stable form.
  await expect(dialog.getByLabel("Option 1 text")).toBeVisible();
  await dialog.getByLabel("Question", { exact: true }).fill(stem);
  await dialog.getByLabel("Option 1 text").fill(correct);
  await dialog.getByLabel("Option 2 text").fill("Nope");
  await dialog.getByLabel("Option 3 text").fill("Nah");
  await dialog.getByLabel("Option 4 text").fill("Never");
  await dialog.getByLabel("Mark option 1 as correct").click();
  await dialog.getByRole("button", { name: "Add question" }).click();
  // Server action + refresh close the dialog; generous timeout for a busy
  // machine (parallel builds make cold actions slow).
  await expect(dialog).toBeHidden({ timeout: 15_000 });
}

test("two-quest battle game unlocks islands sequentially via fast travel", async ({
  page,
  browser,
}) => {
  // --- Creator: game with two quests, battle on ------------------------------
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_CREATOR_EMAIL);
  await page.getByLabel("Password").fill(E2E_CREATOR_PASSWORD);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.getByRole("link", { name: "New game" }).first().click();
  await page.getByLabel("Title").fill(GAME_TITLE);
  await page.getByLabel("Subject").fill("Math");
  await page.getByLabel("Audience").fill("Kids");
  await page.getByLabel("Description").fill("Overworld e2e.");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Create game" })
    .click();
  await expect(page).toHaveURL(/\/games\/(?!new)[a-z0-9]+/);

  // Quest 1 (default quest) gets a question.
  await addMcq(page, Q1_STEM, "4");

  // Add Quest 2 (created directly with a default title) and select it.
  await page.getByRole("button", { name: "+ Quest" }).click();
  const quest2Row = page.getByRole("button", { name: "Quest 2", exact: true });
  await expect(quest2Row).toBeVisible();
  await quest2Row.click();
  // Wait for the questions panel (CardTitle div) to switch to Quest 2
  // before opening the dialog — selection re-renders would wipe the form.
  await expect(
    page.locator('[data-slot="card-title"]').filter({ hasText: /^Quest 2$/ }),
  ).toBeVisible();
  await addMcq(page, Q2_STEM, "6");

  // Battle mode on.
  await page
    .getByLabel("Battle mode (quests play as monster battles)")
    .check();
  await page.getByRole("button", { name: "Save mechanics" }).click();
  await expect(page.getByText(/Mechanics saved/).first()).toBeVisible();

  // Publish.
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const shareLink = page.getByLabel("Share link");
  await expect(shareLink).toBeVisible();
  const playUrl = await shareLink.inputValue();

  // --- Learner: overworld progression ----------------------------------------
  const learnerContext = await browser.newContext();
  const learnerPage = await learnerContext.newPage();
  await learnerPage.goto(playUrl);
  await learnerPage.getByRole("button", { name: "Start" }).click();

  // Map phase: fast-travel list with quest 2 locked.
  const fastTravel = learnerPage.getByRole("navigation", { name: "Fast travel" });
  await expect(fastTravel).toBeVisible();
  const quest1Button = fastTravel.getByRole("button", { name: /Quest 1.*ready/ });
  await expect(quest1Button).toBeEnabled();
  await expect(
    fastTravel.getByRole("button", { name: /Quest 2.*locked/ }),
  ).toBeDisabled();

  // Clear quest 1 via fast travel.
  await quest1Button.click();
  await expect(learnerPage.getByText(Q1_STEM)).toBeVisible();
  await expect(learnerPage.getByText("HP 1 / 1")).toBeVisible();
  await learnerPage.getByRole("radio", { name: "4", exact: true }).click();
  await learnerPage.getByRole("button", { name: "Submit answer" }).click();
  await learnerPage.getByRole("button", { name: /Attack/ }).click();
  await expect(learnerPage.getByText(/Correct!/)).toBeVisible();
  await learnerPage.getByRole("button", { name: "Continue" }).click();
  await expect(learnerPage.getByText("Enemy defeated!")).toBeVisible();
  await learnerPage.getByRole("button", { name: "Back to the map" }).click();

  // Quest 2 is now unlocked (and quest 1 shows cleared).
  await expect(
    fastTravel.getByRole("button", { name: /Quest 2.*ready/ }),
  ).toBeEnabled();
  await expect(
    fastTravel.getByRole("button", { name: /Quest 1.*cleared/ }),
  ).toBeDisabled();

  await learnerContext.close();
});
