"use strict";

function localDate(date = new Date()) {
  const pad = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function createPlanner(table, recipes = []) {
  const { meals, daily, kcal } = table;
  const foods = new Map();
  const categories = {};
  for (const row of table.rows) {
    const category = row.group === "谷薯" ? row.use : row.group;
    (categories[category] ??= []).push(...row.names);
    for (const name of row.names) {
      if (foods.has(name) || !(row.qty > 0)) throw new Error(`交换表错误：${name}`);
      foods.set(name, row);
    }
  }
  const sides = categories.另配主食;
  const fixed = recipes.filter(recipe => recipe.portions);
  const byId = new Map(fixed.map(recipe => [recipe.id, recipe]));
  const empty = () => ({谷薯: 0, 肉蛋豆: 0, 蔬菜: 0, 油脂: 0, 水果: 0, 奶类: 0});
  const goals = { ...empty(), 油脂: daily.油脂[1], 水果: daily.水果,
    奶类: daily.milkMl * daily.milkTimes / foods.get("牛奶").qty };
  for (const meal of Object.values(meals)) {
    goals.谷薯 += meal.谷薯;
    goals.肉蛋豆 += meal.肉蛋豆;
    goals.蔬菜 += meal.蔬菜;
  }
  const energy = groups => Math.round(Object.values(groups).reduce((a, b) => a + b, 0) * kcal);
  const range = daily.油脂.map(oil => energy({...goals, 油脂: oil}));
  const epsilon = 1e-8;

  function item(name, quantity) {
    const food = foods.get(name);
    if (!food || !Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(`食材或数量无效：${name}`);
    }
    const shares = quantity / food.qty;
    return { name, quantity, unit: food.unit, group: food.group, shares, kcal: shares * kcal };
  }

  // 只分配选中的组。先平分交换份，再按每种食材的单位换算，不能平分克数。
  function allocate({meal, selected = [], side = ""}) {
    if (!Object.hasOwn(meals, meal)) throw new Error("餐次无效");
    if (side && !sides.includes(side)) throw new Error("主食无效");
    const names = new Set(selected);
    if (side) names.add(side);
    const target = meals[meal];
    const counts = empty();
    const groups = empty();
    for (const name of names) {
      const group = foods.get(name)?.group;
      if (!Object.hasOwn(target, group)) throw new Error(`配餐食材无效：${name}`);
      counts[group]++;
      groups[group] = target[group];
    }
    const items = Array.from(names, name => {
      const {group, qty} = foods.get(name);
      return item(name, qty * (target[group] / counts[group]));
    });
    return {meal, items, side: items.find(part => part.name === side) || null, groups, kcal: energy(groups)};
  }

  function recommend(entry, cuisine = "all") {
    const names = new Set(entry.items.map(i => i.name));
    const hasOil = entry.items.some(i => foods.get(i.name).use === "用油" && i.name !== "香油");
    const ingredients = recipe => Object.keys(recipe.portions[entry.meal]);
    return fixed.filter(recipe => recipe.portions[entry.meal] &&
      (cuisine === "all" || recipe.cuisine === cuisine) &&
      ingredients(recipe).every(name => name === "植物油" ? hasOil : names.has(name)))
      .sort((a, b) => ingredients(b).length - ingredients(a).length || a.difficulty - b.difficulty);
  }

  // 旧记录保留当时实际记入的数量，只有用户主动替换后才改用等分。
  function readLegacy(recipe, meal, {side: sideName, oil, nuts: nutName}) {
    const amounts = recipe?.portions[meal];
    if (!Object.hasOwn(meals, meal) || !amounts) throw new Error("没有此餐的固定配方");
    if (oil && (foods.get(oil)?.use !== "用油" || !(oil === "香油" ? amounts.香油 : amounts.植物油))) {
      throw new Error("用油不符合配方");
    }
    if (nutName && foods.get(nutName)?.use !== "坚果籽类") throw new Error("坚果籽类无效");
    const items = Object.entries(amounts).map(([name, qty]) =>
      item(name === "植物油" && oil ? oil : name, qty));
    const groups = empty();
    for (const part of items) groups[part.group] += part.shares;
    const gap = meals[meal].谷薯 - groups.谷薯;
    if (Math.abs(groups.肉蛋豆 - meals[meal].肉蛋豆) > epsilon || gap < -epsilon ||
        groups.水果 || groups.奶类) {
      throw new Error(`${recipe.name}不符合${meal}配比`);
    }
    let side = null;
    if (sideName && gap > epsilon) {
      if (foods.get(sideName)?.group !== "谷薯") throw new Error("主食无效");
      side = item(sideName, gap * foods.get(sideName).qty);
      items.push(side);
      groups.谷薯 += side.shares;
    }
    const nuts = nutName ? item(nutName, foods.get(nutName).qty) : null;
    if (nuts) {
      items.push(nuts);
      groups.油脂 += nuts.shares;
    }
    return {legacy: true, meal, items, groups, side, kcal: energy(groups)};
  }

  function exceeded(groups, extra = empty()) {
    return Object.keys(goals).find(group => groups[group] + extra[group] > goals[group] + epsilon);
  }

  // 旧记录中原本另配的谷物，改按现在的分类恢复为勾选项。
  function restoreSelection({selected, side = ""}) {
    if (foods.get(side)?.use === "菜内谷物") return {selected: [...selected, side], side: ""};
    return {selected, side};
  }

  // 读回时按交换表重新计算，不信任缓存的热量。
  function summarize(day = {}, skipMeal) {
    const groups = empty();
    const entries = {};
    const unavailable = [];
    const milk = day.milk ?? 0;
    if (!Number.isInteger(milk) || milk < 0 || milk > daily.milkTimes) throw new Error("牛奶次数无效");
    if (day.dairy && foods.get(day.dairy)?.group !== "奶类") throw new Error("奶类无效");
    groups.奶类 = milk * daily.milkMl / foods.get("牛奶").qty;
    if (day.fruit) {
      const fruit = foods.get(day.fruit);
      if (fruit?.group !== "水果") throw new Error("水果无效");
      groups.水果 = daily.水果;
    }
    for (const [meal, saved] of Object.entries(day.meals || {})) {
      if (meal === skipMeal) continue;
      if (!Object.hasOwn(meals, meal)) throw new Error("餐次无效");
      if (!Array.isArray(saved.selected) && saved.id && !byId.get(saved.id)?.portions[meal]) {
        unavailable.push(meal);
        continue;
      }
      const entry = Array.isArray(saved.selected)
        ? allocate({meal, ...restoreSelection(saved)})
        : readLegacy(byId.get(saved.id), meal, saved);
      if (!entry.items.length) throw new Error("空配餐");
      entries[meal] = entry;
      for (const group of Object.keys(groups)) groups[group] += entry.groups[group];
    }
    const over = exceeded(groups);
    if (over) throw new Error(`${over}超出全天份额`);
    return { entries, groups, unavailable, kcal: energy(groups) };
  }

  function record(day, meal, entry) {
    const next = { ...day, meals: { ...day.meals } };
    if (entry) {
      if (entry.meal !== meal) throw new Error("餐次不匹配");
      next.meals[meal] = {
        selected: entry.items.filter(part => part !== entry.side).map(part => part.name),
        side: entry.side?.name || ""
      };
    } else {
      delete next.meals[meal];
    }
    summarize(next);
    return next;
  }

  return { foods, categories, sides, fixed, goals, range, item, allocate, recommend, exceeded, restoreSelection, record, summarize };
}

if (typeof module !== "undefined") module.exports = { createPlanner, localDate };
