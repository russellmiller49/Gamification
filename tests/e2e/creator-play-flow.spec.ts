import { expect, test } from "@playwright/test";

import { E2E_CREATOR_EMAIL, E2E_CREATOR_PASSWORD } from "../../playwright.config";

const GAME_TITLE = "E2E Airway Quest";
const QUESTION_STEM =
  "Which feature defines the transition from bronchi to bronchioles?";
const CORRECT_OPTION = "Loss of cartilage in the airway wall";
const WRONG_OPTIONS = [
  "Appearance of alveoli",
  "Diameter under 5 mm",
  "Loss of ciliated epithelium",
];
const TF_STEM = "The right main bronchus is more vertical than the left.";

test("creator builds and publishes a game; a learner completes it; results appear", async ({
  page,
  browser,
}) => {
  // --- Creator signs in -----------------------------------------------------
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_CREATOR_EMAIL);
  await page.getByLabel("Password").fill(E2E_CREATOR_PASSWORD);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // --- Creates a game --------------------------------------------------------
  await page.getByRole("link", { name: "New game" }).first().click();
  await expect(page).toHaveURL(/\/games\/new/);
  await page.getByLabel("Title").fill(GAME_TITLE);
  await page.getByLabel("Subject").fill("Pulmonary medicine");
  await page.getByLabel("Audience").fill("Pulmonary fellows");
  await page
    .getByLabel("Description")
    .fill("End-to-end test of the vertical slice.");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Create game" })
    .click();
  await expect(page).toHaveURL(/\/games\/(?!new)[a-z0-9]+/);
  await expect(
    page.getByRole("heading", { name: GAME_TITLE, level: 1 }),
  ).toBeVisible();

  // --- Adds a multiple-choice question ---------------------------------------
  await page.getByRole("button", { name: "Add question" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Question", { exact: true }).fill(QUESTION_STEM);
  await dialog.getByLabel("Option 1 text").fill(CORRECT_OPTION);
  await dialog.getByLabel("Option 2 text").fill(WRONG_OPTIONS[0]!);
  await dialog.getByLabel("Option 3 text").fill(WRONG_OPTIONS[1]!);
  await dialog.getByLabel("Option 4 text").fill(WRONG_OPTIONS[2]!);
  // Option 1 is marked correct by default; make it explicit anyway.
  await dialog.getByLabel("Mark option 1 as correct").click();
  await dialog
    .getByLabel("Explanation (shown after answering)")
    .fill("Bronchioles have no cartilage in their walls.");
  await dialog.getByRole("button", { name: "Add question" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText(QUESTION_STEM)).toBeVisible();
  await expect(page.getByText(`Correct: ${CORRECT_OPTION}`)).toBeVisible();

  // --- Adds a second question via the type picker (true/false) ---------------
  await page.getByRole("button", { name: "Add question" }).click();
  const tfDialog = page.getByRole("dialog");
  await expect(tfDialog).toBeVisible();
  await tfDialog.getByRole("combobox", { name: "Question type" }).click();
  await page.getByRole("option", { name: "True / False" }).click();
  await tfDialog.getByLabel("Question", { exact: true }).fill(TF_STEM);
  // Default: "True" is the correct answer — keep it.
  await tfDialog.getByRole("button", { name: "Add question" }).click();
  await expect(tfDialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText(TF_STEM)).toBeVisible();

  // --- Enables battle mode (Customize panel) ----------------------------------
  await page
    .getByLabel("Battle mode (quests play as monster battles)")
    .check();
  await page.getByRole("button", { name: "Save mechanics" }).click();
  await expect(
    page.getByText(/Mechanics saved/).first(),
  ).toBeVisible();

  // --- Publishes and gets the share link -------------------------------------
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const shareLink = page.getByLabel("Share link");
  await expect(shareLink).toBeVisible();
  const playUrl = await shareLink.inputValue();
  expect(playUrl).toContain("/play/");
  await expect(page.getByText(/Live · v1/)).toBeVisible();
  // Embed code is offered too.
  await expect(page.getByLabel("Embed on your website")).toBeVisible();

  // --- Anonymous learner plays in a fresh browser context --------------------
  const learnerContext = await browser.newContext();
  const learnerPage = await learnerContext.newPage();
  await learnerPage.goto(playUrl);

  await expect(
    learnerPage.getByRole("heading", { name: GAME_TITLE }),
  ).toBeVisible();
  await learnerPage.getByLabel(/Display name/).fill("Playwright Learner");
  await learnerPage.getByRole("button", { name: "Start" }).click();

  await expect(learnerPage.getByText(QUESTION_STEM)).toBeVisible();
  // Battle mode: the enemy fields a full HP bar (2 questions → 2 HP).
  await expect(learnerPage.getByText("HP 2 / 2")).toBeVisible();
  await learnerPage.getByRole("radio", { name: CORRECT_OPTION }).click();
  await learnerPage.getByRole("button", { name: "Submit answer" }).click();

  // Correct answer charges a strike — unleash it. (Generous timeout: this
  // is the first submission the freshly-booted server handles.)
  await expect(learnerPage.getByText(/Your attack is charged/)).toBeVisible({
    timeout: 10_000,
  });
  await learnerPage.getByRole("button", { name: /Attack/ }).click();

  await expect(learnerPage.getByText(/Correct!/)).toBeVisible();
  await expect(
    learnerPage.getByText("Bronchioles have no cartilage in their walls."),
  ).toBeVisible();
  // The hit landed: HP dropped and the battle narrates it.
  await expect(learnerPage.getByText("HP 1 / 2")).toBeVisible();
  await expect(learnerPage.getByText(/Direct hit!/)).toBeVisible();
  await learnerPage.getByRole("button", { name: "Next" }).click();

  // Second question: true/false. Deliberately do NOT press Attack — the
  // auto-unleash timer must deliver the result on its own (a11y guarantee).
  await expect(learnerPage.getByText(TF_STEM)).toBeVisible();
  await learnerPage.getByRole("radio", { name: "True", exact: true }).click();
  await learnerPage.getByRole("button", { name: "Submit answer" }).click();
  await expect(learnerPage.getByText(/Correct!/)).toBeVisible({
    timeout: 10_000,
  });
  // Answering the quest's last question defeats the enemy → interstitial.
  await learnerPage.getByRole("button", { name: "Continue" }).click();
  await expect(learnerPage.getByText("Enemy defeated!")).toBeVisible();
  await learnerPage.getByRole("button", { name: "See your results" }).click();

  await expect(learnerPage.getByText("Quest complete")).toBeVisible();
  await expect(learnerPage.getByText("100%")).toBeVisible();
  await learnerContext.close();

  // --- Creator sees the results ----------------------------------------------
  await page.getByRole("link", { name: "Results" }).click();
  await expect(page).toHaveURL(/\/results/);
  await expect(page.getByText("Playwright Learner")).toBeVisible();
  const questionRow = page.getByRole("row").filter({ hasText: QUESTION_STEM });
  await expect(questionRow).toContainText("100%");
  const tfRow = page.getByRole("row").filter({ hasText: TF_STEM });
  await expect(tfRow).toContainText("100%");
});
