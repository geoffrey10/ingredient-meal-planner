const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

const home = pathToFileURL(path.resolve(__dirname, "../index.html")).href;

async function check(browser, width) {
  const page = await browser.newPage({
    viewport: {width, height: 844}, offline: true, isMobile: width < 600, hasTouch: width < 600
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("requestfailed", request => errors.push(request.url()));
  page.setDefaultTimeout(4000);
  const text = selector => page.locator(selector).innerText();
  const fits = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth
  ), `页面超出 ${width}px`);

  await page.goto(home);
  await fits();
  const checkFoods = async () => {
    const coverage = await page.evaluate(() => {
      const shown = document.querySelectorAll("#ingredients input, #side option, #fruit option, #dairy option");
      return {
        options: Array.from(shown, el => el.value).filter(Boolean).sort(),
        source: window.EXCHANGES.rows.flatMap(row => row.names).sort()
      };
    });
    assert.deepEqual(coverage.options, coverage.source);
  };
  await checkFoods();
  assert.deepEqual(await page.locator("#ingredients > .choices > span").allTextContents(),
    ["菜内谷物", "肉蛋豆", "蔬菜", "油脂"]);
  assert.equal(await page.locator("#ingredients > .choices:first-child label:visible").count(), 14);
  assert.equal(await page.locator("#side option").count(), 24);
  await page.click("#ingredients button:has-text('全部 33')");
  await page.click("label:has(input[value='大白菜'])");
  await page.click("#ingredients button:has-text('收起')");
  assert.ok(await page.locator("label:has(input[value='大白菜'])").isVisible());
  await page.click("label:has(input[value='大白菜'])");
  assert.equal(await page.locator("#ingredients :checked").count(), 0);
  await page.click("label:has(input[value='番茄'])");
  await page.click("label:has(input[value='西兰花'])");
  assert.match(await text("#preview"), /番茄\s*375 克\s*0.75 份[\s\S]*西兰花\s*187.5 克\s*0.75 份[\s\S]*135 千卡/);
  assert.equal(await page.locator("#preview .portion").count(), 2);
  await page.click("#preview .primary");
  await page.reload();
  assert.equal(await text("#total"), "135");
  assert.equal(await page.locator("#ingredients :checked").count(), 2);
  await page.click("label:has(input[value='鸡蛋'])");
  await page.click("label:has(input[value='豆油'])");
  await page.selectOption("#side", "大米");
  assert.match(await text("#preview"), /75 克[\s\S]*675 千卡[\s\S]*番茄炒蛋/);
  assert.equal(await text("#total"), "135");
  await page.click("#preview summary");
  assert.equal(await page.locator("#preview details[open] li").count(), 3);
  const parts = await text("#preview .parts");
  await page.click("#preview .link");
  assert.match(await text("#preview"), /番茄烘蛋/);
  assert.equal(await text("#preview .parts"), parts);
  await page.click("#preview .primary");
  await page.reload();
  assert.equal(await text("#total"), "675");
  assert.match(await text("#progress"), /蔬菜\s*1.5 \/ 4.5 份\s*还差 3 份/);
  assert.equal(await page.locator("#entries [aria-label='删除午餐']").count(), 1);
  await page.click("#plus");
  await page.click("#plus");
  assert.ok(await page.isDisabled("#plus"));
  await page.selectOption("#fruit", "苹果");
  assert.equal(await text("#total"), "1,046");
  await page.click("[aria-label='删除午餐']");
  assert.equal(await text("#total"), "371");
  await page.selectOption("#dairy", "无糖酸奶");
  assert.match(await text("#milk-label"), /203.125 克/);
  assert.equal(await text("#total"), "371");
  await page.click("#reset-snack");
  assert.equal(await text("#total"), "0");
  await page.click("#clear");
  await page.click("label:has(input[value='凉粉'])");
  assert.ok(await page.isChecked("input[value='凉粉']"));
  await page.click("label:has(input[value='绿豆'])");
  assert.match(await text("#preview"), /凉粉\s*450 克[\s\S]*绿豆\s*37.5 克/);
  await page.click("#clear");
  await page.click("label:has(input[value='土豆'])");
  await page.click("label:has(input[value='瘦牛肉'])");
  await page.selectOption("#side", "馒头");
  await page.click("label:has(input[value='花生油'])");
  await page.click("label:has(input[value='核桃'])");
  assert.match(await text("#preview"), /土豆\s*150 克[\s\S]*馒头\s*52.5 克[\s\S]*瘦牛肉\s*100 克[\s\S]*花生油\s*5 克[\s\S]*核桃\s*1.5 个/);
  assert.doesNotMatch(await text("#preview"), /未用：土豆/);
  await page.click("#preview .primary");
  await page.reload();
  assert.equal(await text("#total"), "540");
  assert.ok(await page.isChecked("input[value='花生油']"));
  assert.ok(await page.isChecked("input[value='核桃']"));
  await page.click("#clear");
  assert.equal(await page.locator("#ingredients :checked").count(), 0);
  await page.click("#meals button:has-text('早餐')");
  await checkFoods();
  await page.click("label:has(input[value='鸡蛋'])");
  await page.click("label:has(input[value='植物油'])");
  await page.selectOption("#side", "面包");
  assert.match(await text("#preview"), /香煎鸡蛋吐司/);
  await page.click("#preview .primary");
  await page.click("#meals button:has-text('午餐')");
  await page.click("#meals button:has-text('早餐')");
  assert.equal(await page.inputValue("#side"), "面包");
  assert.match(await text("#preview"), /早餐已记录/);
  await page.click("#meals button:has-text('晚餐')");
  await checkFoods();
  assert.doesNotMatch(await text("#preview"), /番茄和鸡蛋/);
  await page.click("label:has(input[value='鸡蛋'])");
  assert.match(await text("#preview"), /1.5 个/);
  await page.click("label:has(input[value='北豆腐'])");
  await page.click("label:has(input[value='香油'])");
  assert.match(await text("#preview"), /豆腐蒸蛋/);
  await page.selectOption("#cuisine", "western");
  assert.doesNotMatch(await text("#preview"), /豆腐蒸蛋/);
  assert.match(await text("#preview"), /0.75 个[\s\S]*75 克/);
  assert.ok(await page.isEnabled("#preview .primary"));
  await page.click("#open-guide");
  assert.ok(await page.locator("dialog").isVisible());
  await page.click("#close-guide");
  await fits();
  await page.click("nav a");
  await page.waitForURL("**/reference.html");
  await page.locator("#results .card").first().waitFor();
  assert.equal(await page.locator(".card").count(), 36);
  await page.fill("#ingredients", "西红柿、鸡蛋");
  await page.click("[data-cuisine='chinese']");
  assert.match(await text("#results"), /番茄炒蛋/);
  await page.close();
  assert.deepEqual(errors, []);
  console.log(`${width}px：离线加载、选菜、换餐、保存、删除、加餐、普通菜谱通过`);
}

async function checkDraft(browser) {
  const context = await browser.newContext({offline: true});
  const page = await context.newPage();
  const other = await context.newPage();
  await Promise.all([page.goto(home), other.goto(home)]);
  await page.selectOption("#cuisine", "chinese");
  await page.selectOption("#side", "小米");
  await page.click("label:has(input[value='番茄'])");
  await page.click("label:has(input[value='鸡蛋'])");
  await page.click("label:has(input[value='植物油'])");
  await page.click("label:has(input[value='菠菜'])");
  await page.click("#preview .link");
  const dish = await page.innerText(".dish h2");
  await other.click("#plus");
  await page.locator("#total").filter({hasText: "141"}).waitFor({timeout: 4000});
  assert.equal(await page.inputValue("#cuisine"), "chinese");
  assert.equal(await page.inputValue("#side"), "小米");
  assert.ok(await page.isChecked("input[value='菠菜']"));
  assert.equal(await page.innerText(".dish h2"), dish);
  await context.close();
  console.log("跨标签同步牛奶次数，不覆盖配餐草稿");
}

async function checkLegacy(browser) {
  const page = await browser.newPage({offline: true});
  page.setDefaultTimeout(4000);
  await page.goto(home);
  for (const [id, side, kcal] of [
    ["portion-toast", "大米", 495],
    ["portion-toast", "", 405],
    ["portion-tomato-egg", "山药", 540]
  ]) {
    await page.evaluate(saved => {
      localStorage.setItem(`meal-planner:v1:${localDate()}`, JSON.stringify({meals: {午餐: saved}}));
    }, {id, side});
    await page.reload();
    assert.equal(await page.innerText("#total"), String(kcal));
    assert.match(await page.innerText("#preview"), /旧版记录/);
    assert.ok(await page.isEnabled("#preview .primary"));
  }
  await page.click("label:has(input[value='番茄'])");
  assert.equal(await page.inputValue("#side"), "");
  assert.ok(await page.isChecked("input[value='山药']"));
  assert.match(await page.innerText("#preview"), /山药\s*450 克/);
  await page.evaluate(() => {
    const day = {meals: {午餐: {selected: ["土豆"], side: "红豆"}}};
    localStorage.setItem(`meal-planner:v1:${localDate()}`, JSON.stringify(day));
  });
  await page.reload();
  assert.ok(await page.isChecked("input[value='红豆']"));
  assert.equal(await page.inputValue("#side"), "");
  assert.equal(await page.innerText("#total"), "270");
  assert.ok(await page.isDisabled("#preview .primary"));
  await page.close();
  console.log("旧版午餐吐司、另配山药还原及新配方主食限制通过");
}

async function main() {
  const browser = await chromium.launch({channel: "chrome"});
  try {
    await checkLegacy(browser);
    for (const width of [1280, 390, 320]) await check(browser, width);
    await checkDraft(browser);
    const full = await browser.newPage({offline: true});
    await full.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException("已满", "QuotaExceededError"); };
    });
    await full.goto(home);
    await full.click("label:has(input[value='番茄'])");
    await full.click("#preview .primary", {timeout: 4000});
    assert.match(await full.innerText("#notice"), /未保存/);
    assert.match(await full.innerText("#preview .primary"), /临时/);
    assert.equal(await full.innerText("#total"), "135");
    await full.close();
    console.log("写入失败时就地提示未保存");
    const page = await browser.newPage({offline: true});
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {get() { throw new Error("存储不可用"); }});
    });
    await page.goto(home);
    await page.click("label:has(input[value='番茄'])");
    await page.click("#preview .primary", {timeout: 4000});
    assert.match(await page.innerText("#warning"), /仅本次/);
    assert.match(await page.innerText("#notice"), /未保存/);
    assert.equal(await page.innerText("#total"), "135");
    console.log("禁用存储时提示且本次仍可记录");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
