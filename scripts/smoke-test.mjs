import { chromium } from "playwright";

// Walks every mode the way a player would, on a laptop and on a phone. Fails on
// console errors, sideways scrolling and any step that does not work.

const url = process.env.SMOKE_URL ?? "http://localhost:3000";
const channel = process.env.PLAYWRIGHT_CHANNEL ?? "chrome";
const viewports = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 375, height: 812 },
];

const problems = [];

function check(condition, problem) {
  if (!condition) {
    problems.push(problem);
  }
}

async function walk(browser, { name, width, height }) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) {
      problems.push(`${name}: ${message.text()}`);
    }
  });

  const button = (label) => page.getByRole("button", { name: label });

  async function expectFits(place) {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    check(overflow <= 0, `${name}: ${place} scrolls sideways by ${overflow}px`);
  }

  // Only closing is sure not to run out of money, so long games use it alone.
  async function playRounds(count, choices = [/^Close it/, /^Leave it open/, /^Double it/]) {
    for (let round = 0; round < count; round += 1) {
      await button(choices[round % choices.length]).click();
      await button(/^(Next|See|Finish)/).click();
    }
  }

  await page.goto(url, { waitUntil: "networkidle" });
  await button(/^Close it/).click();
  await expectFits("home");

  await page.goto(`${url}/learn`, { waitUntil: "networkidle" });
  await playRounds(6);
  await page.getByRole("heading", { name: "That is the whole game" }).waitFor();
  await expectFits("learn");

  await page.goto(`${url}/arcade`, { waitUntil: "networkidle" });
  await button(/Start one shift/).click();
  await playRounds(12, [/^Close it/]);
  await expectFits("arcade result");
  await page.goto(`${url}/arcade`, { waitUntil: "networkidle" });
  await button(/Start survival/).click();
  await playRounds(2);
  await button(/^Close it/).click();
  await button(/^Stop here/).click();
  await page.getByRole("heading", { name: "You stopped after round 3" }).waitFor();

  await page.goto(`${url}/daily`, { waitUntil: "networkidle" });
  await button(/Play today/).click();
  await playRounds(2);
  await page.reload({ waitUntil: "networkidle" });
  await button("Go on from round 3").click();
  await playRounds(6, [/^Close it/]);
  await page.getByRole("heading", { name: "Done for today" }).waitFor();
  await expectFits("daily result");

  await page.goto(`${url}/desk`, { waitUntil: "networkidle" });
  const ticket = page.locator("#order-ticket");
  const status = page.getByTestId("status-message");
  const openTab = (label) =>
    page
      .getByRole("navigation", { name: "Desk" })
      .getByRole("button", { name: label })
      .click();

  await ticket.waitFor();
  await expectFits("desk");

  for (const [label, heading] of [
    [/^Help/, "How the desk works"],
    [/^Alerts/, "Alerts"],
  ]) {
    await button(label).click();
    await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
  }

  // Typing a negative price key by key used to turn it into another number.
  const price = page.getByLabel(/(Highest|Lowest) price/);
  await price.fill("");
  await price.pressSequentially("-120.5");
  check((await price.inputValue()) === "-120.5", `${name}: a negative price cannot be typed`);

  await button("Load 13:00 into the order").click();
  await page.getByRole("heading", { name: "Order for 13:00" }).waitFor();
  await ticket.getByRole("button", { name: /^(Buy|Sell) \d/ }).click();
  await ticket.getByText(/^(Bought|Sold) .+ for 13:00/).waitFor();

  await button(/Next 15 min/).click();
  await status.getByText("11:00 is settled").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await ticket.waitFor();
  check(
    (await page.getByTestId("clock").textContent()) === "11:00",
    `${name}: a reload loses the day`
  );

  await openTab("Contracts");
  await button("Sign Daytime block sale").click();
  await status.getByText(/Daytime block sale signed/).waitFor();
  await expectFits("contracts");

  await openTab("Scenario");
  await page.getByLabel("Seed").fill("22222");
  await button("Start this day").click();
  await button("Keep trading").click();
  await button("Start this day").click();
  await button("Start new day").click();
  await status.getByText(/seed 22222/).waitFor();

  await openTab("Scenario");
  await expectFits("scenario");
  await openTab("Review");
  await page.getByRole("heading", { name: "Nothing to review yet" }).waitFor();

  // A damaged save has to start a new day, not break the page.
  await page.evaluate(() => {
    const key = "gridbalance-desk-v1";
    const day = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.setItem(key, JSON.stringify({ ...day, currentPeriod: 999 }));
  });
  await page.reload({ waitUntil: "networkidle" });
  await ticket.waitFor();
  await button("End day").click();
  await button("Settle the day").click();
  await page.getByRole("heading", { name: "You made no trades" }).waitFor();
  await expectFits("review");
  await button(/^Next: /).click();
  await page.getByRole("heading", { name: /^Order for / }).waitFor();
  await page.close();
}

const browser = await chromium.launch({
  headless: true,
  ...(channel === "bundled" ? {} : { channel }),
});

await Promise.all(
  viewports.map((viewport) =>
    walk(browser, viewport).catch((error) => problems.push(`${viewport.name}: ${error.message}`))
  )
);
await browser.close();

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}

console.log("All modes work on desktop and phone.");
