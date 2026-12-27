const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const table = require("../data/food-exchanges.json");
const recipes = require("../data/recipes.json");
const { createPlanner, localDate } = require("../js/meal-planner.js");

const planner = createPlanner(table, recipes);
const lunch = { meal: "午餐", selected: ["番茄", "鸡蛋"] };
const rice = { ...lunch, side: "大米" };
const first = input => planner.allocate(input);

test("没有任何菜谱也能平分每餐蔬菜份数，按各自交换量换算生重", () => {
  const engine = createPlanner(table, []);
  for (const meal of Object.keys(table.meals)) {
    const entry = engine.allocate({meal, selected: ["番茄", "西兰花"]});
    assert.deepEqual(entry.items.map(i => [i.name, i.shares, i.quantity]), [
      ["番茄", 0.75, 375], ["西兰花", 0.75, 187.5]
    ]);
    assert.equal(entry.kcal, 135);
    assert.equal(engine.summarize(engine.record({}, meal, entry)).kcal, 135);
  }
});

test("14 种菜内谷物与 23 种另配主食互不重复，不再单列其他谷薯", () => {
  assert.equal(planner.sides.length, 23);
  const grains = ["土豆", "山药", "藕", "芋头", "荸荠", "毛豆", "鲜豌豆", "凉粉", "鲜玉米",
    "苏打饼干", "绿豆", "红豆", "芸豆", "干莲子"];
  assert.deepEqual([...planner.categories.菜内谷物].sort(), grains.sort());
  assert.equal(planner.categories.其他谷薯, undefined);
  for (const name of grains) assert.ok(!planner.sides.includes(name));
  for (const group of ["蔬菜", "肉蛋豆", "油脂"]) {
    assert.deepEqual(planner.categories[group], table.rows.filter(r => r.group === group).flatMap(r => r.names));
  }
  for (const side of planner.sides) {
    assert.equal(first({...lunch, side}).side.quantity, planner.foods.get(side).qty * 3);
  }
  assert.throws(() => first({...lunch, side: "山药"}), /主食/);
  const old = {meals: {午餐: {id: "portion-tomato-egg", side: "山药"}}};
  assert.equal(planner.summarize(old).entries.午餐.side.quantity, 450);
  assert.equal(planner.summarize(old).kcal, 540);
  assert.equal(planner.summarize(planner.record(old, "午餐", first(lunch))).kcal, 315);
});

test("原先另配的五种主食读回时转为菜内谷物，不改变用量、热量或旧配方", () => {
  for (const name of ["苏打饼干", "绿豆", "红豆", "芸豆", "干莲子"]) {
    const saved = {meals: {午餐: {selected: ["土豆"], side: name}}};
    const entry = planner.summarize(saved).entries.午餐;
    assert.equal(entry.side, null);
    assert.deepEqual(entry.items.map(i => [i.name, i.quantity]), [["土豆", 150], [name, 37.5]]);
    assert.equal(entry.kcal, 270);
    assert.throws(() => first({...lunch, side: name}), /主食/);
    assert.equal(planner.summarize({meals: {午餐: {id: "portion-tomato-egg", side: name}}}).kcal, 540);
  }
});

test("只计算所选的油脂，油和坚果平分，保存、还原和换餐不重复计算", () => {
  const entry = first({meal: "午餐", selected: ["花生油", "核桃"]});
  assert.deepEqual(entry.items.map(i => i.quantity), [5, 1.5]);
  assert.equal(entry.kcal, 90);
  const day = planner.record({}, "午餐", entry);
  assert.deepEqual(planner.summarize(day).entries.午餐, entry);
  assert.equal(planner.summarize(day).groups.油脂, 1);
  assert.equal(planner.summarize(planner.record(day, "午餐", first(rice))).groups.油脂, 0);
});

test("推荐只看所选食材，不拿香油或坚果当炒菜油", () => {
  const suggestions = extra => planner.recommend(first({meal: "午餐", selected: [...lunch.selected, extra]}));
  assert.ok(suggestions("豆油").some(recipe => recipe.name === "番茄炒蛋"));
  for (const name of ["香油", "核桃"]) assert.ok(!suggestions(name).some(r => r.name === "番茄炒蛋"));
});

test("全部配餐食材都能单独计算，无需固定配方", () => {
  for (const [name, row] of planner.foods) {
    if (["奶类", "水果"].includes(row.group)) continue;
    for (const [meal, target] of Object.entries(table.meals)) {
      const entry = first({meal, selected: [name]});
      assert.equal(entry.items.length, 1);
      assert.equal(entry.items[0].quantity, row.qty * target[row.group]);
      assert.equal(entry.kcal, target[row.group] * table.kcal);
    }
  }
});

test("面包只算一遍，不按吐司配方增加鸡蛋或油", () => {
  const entry = first({meal: "午餐", selected: ["面包"], side: "面包"});
  assert.equal(entry.items.length, 1);
  assert.equal(entry.side.quantity, 105);
  assert.equal(entry.kcal, 270);
});

test("离线脚本与源数据一致，普通菜谱和配餐互不混用", () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("../js/recipes.js"), "utf8"), {window});
  assert.equal(JSON.stringify(window.EXCHANGES), JSON.stringify(table));
  assert.equal(JSON.stringify(window.FIXED_RECIPES), JSON.stringify(planner.fixed));
  assert.equal(JSON.stringify(window.RECIPES), JSON.stringify(recipes.filter(r => !r.portions)));
});

test("午餐只选番茄和鸡蛋，不自动添加油，另配生大米 75 克", () => {
  const dish = first(lunch);
  assert.deepEqual(dish.items.map(i => [i.name, i.quantity, i.shares]), [
    ["番茄", 750, 1.5], ["鸡蛋", 2, 2]
  ]);
  assert.equal(dish.kcal, 315);
  const meal = first(rice);
  assert.equal(meal.side.quantity, 75);
  assert.equal(meal.kcal, 585);
  assert.equal(planner.summarize().kcal, 0);
});

test("按比例保留小数，未知或非法数量拒绝换算", () => {
  assert.equal(planner.item("西兰花", 125).shares, 0.5);
  assert.equal(planner.item("青椒", 200).shares, 0.5);
  assert.equal(planner.item("北豆腐", 50).shares, 0.5);
  assert.equal(planner.item("鸡蛋", 1.5).shares, 1.5);
  assert.throws(() => planner.item("熟饭", 75));
  for (const value of [0, -1, NaN, "2", Infinity]) assert.throws(() => planner.item("鸡蛋", value));
});

test("没有推荐也能记录，未知食材、加餐或空记录被拒绝", () => {
  const entry = first({meal: "午餐", selected: ["白萝卜", "丝瓜", "青椒"]});
  assert.deepEqual(planner.recommend(entry), []);
  assert.deepEqual(entry.items.map(i => i.quantity), [200, 175, 200]);
  assert.equal(planner.summarize(planner.record({}, "午餐", entry)).kcal, 135);
  for (const name of ["五花肉", "苹果", "奶粉"]) assert.throws(() => first({meal: "晚餐", selected: [name]}));
  assert.throws(() => planner.record({}, "早餐", first({meal: "早餐", selected: []})));
});

test("推荐菜系、菜谱用量均不影响选材和热量", () => {
  const input = {...lunch, selected: ["番茄", "鸡蛋", "白萝卜", "花生油"]};
  const result = first(input);
  const snapshot = structuredClone(result);
  for (const cuisine of ["chinese", "western"]) assert.equal(planner.recommend(result, cuisine)[0].cuisine, cuisine);
  assert.deepEqual(result, snapshot);
  assert.deepEqual(createPlanner(table, []).allocate(input), snapshot);
  assert.equal(result.items.length, 4);
});

test("晚餐肉蛋豆平分 1.5 份，菜内土豆与另配主食平分谷薯", () => {
  const dinner = first({ meal: "晚餐", selected: ["鸡蛋", "北豆腐"] });
  assert.equal(dinner.groups.肉蛋豆, 1.5);
  assert.deepEqual(dinner.items.map(i => i.quantity), [0.75, 75]);
  const stew = first({ meal: "午餐", selected: ["土豆", "瘦牛肉"], side: "大米" });
  assert.equal(stew.groups.谷薯, 3);
  assert.equal(stew.side.quantity, 37.5);
  assert.equal(stew.items[0].quantity, 150);
});

test("预览不计入，换餐先撤回原餐，删除只影响该餐", () => {
  const day = planner.record({}, "午餐", first(rice));
  const again = planner.record(day, "午餐", first(rice, day));
  assert.equal(planner.summarize(again).kcal, 585);
  assert.equal(planner.summarize(again).groups.蔬菜, 1.5);
  const replaced = planner.record(day, "午餐", first(lunch, day));
  assert.equal(planner.summarize(replaced).kcal, 315);
  assert.equal(planner.summarize(planner.record(replaced, "午餐", null)).kcal, 0);
  assert.equal(planner.summarize(day).kcal, 585);
});

test("全天目标、牛奶合计后取整、单份水果和异常存档", () => {
  assert.deepEqual(planner.range, [1991, 2081]);
  const day = { milk: 2, fruit: "苹果" };
  assert.equal(planner.summarize(day).kcal, 371);
  assert.equal(planner.summarize(day).groups.奶类, 3.125);
  for (const invalid of [{milk: 3}, {fruit: "大米"}, {meals: {午餐: {selected: ["未知"]}}}]) {
    assert.throws(() => planner.summarize(invalid));
  }
  assert.equal(localDate(new Date(2026, 0, 9, 23, 59)), "2026-01-09");
});

test("旧菜单缺失时保留原始记录，不影响其他餐次、加餐和后续保存", () => {
  const engine = createPlanner(table, []);
  const old = {id: "portion-tomato-egg", side: ""};
  const day = {meals: {早餐: old, 午餐: {selected: ["番茄", "西兰花"]}}, milk: 1};
  const result = engine.summarize(day);
  assert.deepEqual(result.unavailable, ["早餐"]);
  assert.equal(result.kcal, 276);
  const next = engine.record(day, "晚餐", engine.allocate({meal: "晚餐", selected: ["白萝卜"]}));
  assert.deepEqual(next.meals.早餐, old);
  assert.equal(engine.summarize(next).kcal, 411);
  assert.equal(planner.summarize(next).kcal, 591);
});

test("三餐蔬菜各 1.5 份，合计 4.5 份，另计加餐", () => {
  let day = {milk: 2, fruit: "草莓"};
  for (const [meal, selected] of [
    ["早餐", ["菠菜", "鸡蛋"]],
    ["午餐", ["番茄", "鸡蛋", "豆油"]],
    ["晚餐", ["西兰花", "虾仁", "核桃"]]
  ]) {
    day = planner.record(day, meal, first({meal, selected, side: "大米"}, day));
  }
  const result = planner.summarize(day);
  assert.deepEqual(result.groups, {谷薯: 7, 肉蛋豆: 4.5, 蔬菜: 4.5, 油脂: 2, 水果: 1, 奶类: 3.125});
  assert.equal(result.kcal, 1991);
});

test("每餐目标可单独配置，读回不依赖菜谱，按组总量计算而非累加舍入", () => {
  const custom = structuredClone(table);
  custom.meals.午餐.蔬菜 = 1;
  const engine = createPlanner(custom);
  const entry = engine.allocate({meal: "午餐", selected: planner.categories.蔬菜});
  assert.equal(engine.goals.蔬菜, 4);
  assert.equal(entry.items[0].shares, 1 / 33);
  assert.equal(entry.kcal, 90);
  assert.deepEqual(engine.summarize(engine.record({}, "午餐", entry)).entries.午餐, entry);
  const day = {meals: {早餐: {id: "portion-tomato-egg", nuts: "核桃"}, 午餐: {selected: ["豆油"]}}};
  assert.throws(() => planner.record(day, "晚餐", first({meal: "晚餐", selected: ["核桃"]})), /油脂/);
});

test("原有菜谱可作为推荐，三餐均覆盖中西餐", () => {
  const coverage = new Set();
  assert.equal(new Set(planner.fixed.map(recipe => recipe.id)).size, planner.fixed.length);
  for (const recipe of recipes.filter(r => r.portions)) {
    for (const [meal, amounts] of Object.entries(recipe.portions)) {
      const names = Object.keys(amounts);
      const match = first({meal, selected: names});
      assert.ok(planner.recommend(match, recipe.cuisine).includes(recipe), recipe.name + meal);
      const saved = planner.record({}, meal, match);
      assert.deepEqual(planner.summarize(saved).entries[meal], match);
      coverage.add(meal + recipe.cuisine);
    }
  }
  assert.equal(coverage.size, 6);
});
