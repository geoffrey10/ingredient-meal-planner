(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const table = window.EXCHANGES;
  const planner = createPlanner(table, window.FIXED_RECIPES);
  const { daily, meals } = table;
  const { foods, goals, categories, sides } = planner;
  const format = n => String(Number(n.toFixed(3)));
  const mealButtons = [...$("meals").querySelectorAll("button")];
  const selected = new Set();
  let meal = "午餐";
  let day = {};
  let date = "";
  let canSave = true;
  let noticeTimer;
  let previewId;

  function node(tag, text, style) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (style) el.className = style;
    return el;
  }

  function action(text, callback, style = "link") {
    const button = node("button", text, style);
    button.onclick = callback;
    return button;
  }

  function notify(text) {
    $("notice").textContent = text;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $("notice").textContent = ""; }, 3000);
  }

  const storageKey = () => `meal-planner:v1:${date}`;
  function warn(text) {
    $("warning").hidden = false;
    $("warning").textContent = text;
  }

  function loadToday() {
    date = localDate();
    $("date").dateTime = date;
    $("date").textContent = new Date().toLocaleDateString("zh-CN", {
      month: "long", day: "numeric", weekday: "long"
    });
    day = {};
    let saved;
    try {
      saved = localStorage.getItem(storageKey());
    } catch {
      canSave = false;
      warn("当前浏览器无法保存记录，仅本次打开有效。");
    }
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      planner.summarize(parsed);
      day = parsed;
    } catch {
      warn("今天的本地记录无法读取。重新记录后将覆盖旧数据。");
    }
  }

  function checkDate() {
    if (date === localDate()) return true;
    loadToday();
    openMeal(meal);
    renderDay();
    notify("日期已更新，请重新确认配餐。");
    return false;
  }

  function save(next, message) {
    if (!checkDate()) return;
    planner.summarize(next);
    day = next;
    if (canSave) {
      try {
        localStorage.setItem(storageKey(), JSON.stringify(day));
        $("warning").hidden = true;
      } catch {
        canSave = false;
        warn("当前浏览器无法保存记录，仅本次打开有效。");
      }
    }
    renderDay();
    renderPreview(previewId);
    notify(canSave ? message : "未保存到浏览器，仅本次打开有效。");
  }

  function renderDay() {
    const {entries, groups, kcal, unavailable} = planner.summarize(day);
    $("total").textContent = kcal.toLocaleString("zh-CN");
    $("range").textContent = `目标 ${planner.range.join("–")} 千卡`;
    const percent = Math.round(kcal / planner.range[1] * 100);
    $("percent").textContent = `${percent}%`;
    $("percent").parentNode.style.setProperty("--progress", `${percent}%`);
    $("percent").parentNode.title = "相对全天热量目标上限";
    $("progress").replaceChildren();
    for (const [name, goal] of Object.entries(goals)) {
      const oil = name === "油脂";
      const amount = groups[name];
      const min = oil ? daily.油脂[0] : goal;
      const status = amount < min ? `还差 ${format(min - amount)} 份` :
        amount < goal ? `可再用 ${format(goal - amount)} 份` : "已达标";
      const row = node("div", null, "meter");
      const label = node("div", null, "row");
      label.append(node("b", name), node("span", `${format(amount)} / ${oil ? daily.油脂.join("–") : format(goal)} 份`), node("small", status));
      const bar = node("progress");
      bar.setAttribute("aria-label", name);
      bar.max = goal;
      bar.value = amount;
      row.append(label, bar);
      $("progress").append(row);
    }
    $("entries").replaceChildren();
    for (const name of Object.keys(meals)) {
      const entry = entries[name];
      const row = node("div", null, "entry");
      const edit = action(name, () => {
        openMeal(name);
        $("meals").scrollIntoView({block: "start"});
      });
      row.append(edit);
      if (entry || unavailable.includes(name)) {
        const detail = node("div", entry ? entry.items.map(i => i.name).join("、") : "旧菜谱缺失，暂未计入");
        if (entry) detail.append(node("small", `${entry.legacy ? "旧版记录 · " : ""}${entry.kcal} 千卡`));
        const remove = action("删除", () => {
          save(planner.record(day, name, null), `已删除${name}`);
        });
        remove.setAttribute("aria-label", `删除${name}`);
        row.append(detail, remove);
      } else {
        row.append(node("span", "未记录", "muted"));
      }
      $("entries").append(row);
    }
    const times = day.milk || 0;
    const dairy = day.dairy || "牛奶";
    const grams = daily.milkMl * foods.get(dairy).qty / foods.get("牛奶").qty;
    $("dairy").value = dairy;
    $("milk-label").textContent = dairy === "牛奶" ? `${daily.milkMl} 毫升 / 次` : `约 ${format(grams)} 克 / 次`;
    $("milk-count").textContent = `${times} / ${daily.milkTimes}`;
    $("minus").disabled = !times;
    $("plus").disabled = times === daily.milkTimes;
    $("fruit").value = day.fruit || "";
    $("reset-snack").disabled = !times && !day.fruit;
    const milkKcal = Math.round(groups.奶类 * table.kcal);
    $("snack-note").textContent = `${dairy}约 ${milkKcal} 千卡，水果约 ${groups.水果 * table.kcal} 千卡。奶类每次按 ${daily.milkMl} 毫升牛奶等份换算，切换品种会替换今日记录。`;
  }

  function searchLinks(keyword) {
    const query = encodeURIComponent(keyword + " 做法");
    const links = node("div", null, "search");
    links.append("更多做法");
    for (const [name, url] of [
      ["小红书", `https://www.xiaohongshu.com/search_result/?keyword=${query}`],
      ["抖音", `https://www.douyin.com/search/${query}?type=general`]
    ]) {
      const link = node("a", `${name} ↗`);
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      links.append(link);
    }
    return links;
  }

  function portionLine(part) {
    const line = node("div", null, "portion");
    const note = foods.get(part.name).note;
    line.append(node("b", part.name + (note ? `（${note}）` : "")),
      node("span", `${format(part.quantity)} ${part.unit}`),
      node("span", `${format(part.shares)} 份`),
      node("span", `${format(part.kcal)} 千卡`));
    return line;
  }

  function renderPreview(preferredId) {
    const preview = $("preview");
    const side = $("side").value;
    const entry = planner.allocate({meal, selected, side});
    preview.replaceChildren();
    $("clear").disabled = !entry.items.length;
    if (!entry.items.length) {
      preview.append(node("h2", "本餐配比"), node("p", "选择食材后显示用量和热量。同类食材平分本餐份数。", "muted"));
      return;
    }
    const saved = day.meals?.[meal];
    const previous = saved?.selected && planner.restoreSelection(saved);
    const same = previous?.selected.length === selected.size && previous.side === side &&
      previous.selected.every(name => selected.has(name));
    const recorded = canSave ? "已记录" : "临时记录";
    preview.append(node("h2", `${meal}配比 · ${entry.items.length} 种食材`));
    if (saved?.id) {
      const old = planner.summarize(day).entries[meal];
      const note = old ? `旧版记录为 ${old.kcal} 千卡` : "旧菜谱缺失，原记录暂未计入";
      preview.append(node("p", `${note}。下方按所选食材重新分份，点击替换后才会更新。`, "hint"));
    }
    const parts = node("div", null, "parts");
    for (const group of Object.keys(meals[meal])) {
      const items = entry.items.filter(i => i.group === group);
      if (!items.length) continue;
      const split = items.length > 1 ? ` ÷ ${items.length} 种，每种 ${format(items[0].shares)} 份` : "";
      const title = group === "谷薯" && !side ? "菜内谷物" : group;
      parts.append(node("small", `${title} · ${entry.groups[group]} 份${split}`));
      items.forEach(part => parts.append(portionLine(part)));
    }
    preview.append(parts);
    if (entry.items.some(i => i.unit === "个" && !Number.isInteger(i.quantity))) {
      preview.append(node("p", "个数有小数时，按可食部分的重量分取，蛋类可打散后按比例称取。", "muted"));
    }
    const over = planner.exceeded(planner.summarize(day, meal).groups, entry.groups);
    if (over) preview.append(node("p", `${over}超过全天上限，请调整后再记录。`, "hint"));
    const row = node("div", null, "row confirm");
    const total = node("div", "已选合计");
    total.append(node("b", `约 ${entry.kcal} 千卡`));
    const confirm = action(same ? `${meal}${recorded}` : saved ? `替换${meal}` : `记录${meal}`, () => {
      save(planner.record(day, meal, entry), `${meal}已记录 · ${entry.kcal} 千卡`);
    }, "primary");
    confirm.disabled = same || Boolean(over);
    row.append(total, confirm);
    preview.append(row);
    renderRecommendation(preview, entry, preferredId);
  }

  function renderRecommendation(preview, entry, preferredId) {
    const matches = planner.recommend(entry, $("cuisine").value);
    const index = Math.max(0, matches.findIndex(recipe => recipe.id === preferredId));
    const recipe = matches[index];
    previewId = recipe?.id;
    if (!recipe) {
      preview.append(searchLinks(entry.items.map(i => i.name).join(" ")));
      return;
    }
    const header = node("div", null, "row dish");
    header.append(node("h2", recipe.name));
    if (matches.length > 1) {
      header.append(action(`换一道  ${index + 1}/${matches.length}`, () =>
        renderPreview(matches[(index + 1) % matches.length].id)));
    }
    const cuisine = recipe.cuisine === "chinese" ? "中国菜" : "西餐";
    preview.append(node("p", "推荐做法 · 仅供参考，不改变上方配比", "eyebrow"), header,
      node("p", `${cuisine} · ${["", "简单", "中等", "复杂"][recipe.difficulty]} · ${recipe.minutes} 分钟`, "muted"));
    const detail = node("details");
    const steps = node("ol");
    recipe.steps.forEach(step => steps.append(node("li", step)));
    detail.append(node("summary", "查看做法"), steps, node("p", recipe.tips, "muted"), searchLinks(recipe.name));
    preview.append(detail);
  }

  function ingredientRow(title, names, common) {
    const row = node("div", null, "choices");
    if (title) row.append(node("span", title));
    const ordered = common ? [...names].sort((a, b) => Number(common.includes(b)) - Number(common.includes(a))) : names;
    for (const food of ordered) {
      const info = foods.get(food);
      const label = node("label");
      label.title = `${info.qty} ${info.unit} / 份${info.note ? " · " + info.note : ""}`;
      const input = node("input");
      input.type = "checkbox";
      input.value = food;
      input.name = info.group;
      input.checked = selected.has(food);
      if (common && !common.includes(food)) label.className = "extra";
      input.onchange = () => {
        if (input.checked) selected.add(food);
        else selected.delete(food);
        renderPreview();
      };
      label.append(input, node("span", food));
      row.append(label);
    }
    if (common) {
      const toggle = action(`全部 ${names.length} 种`, () => {
        const expanded = row.classList.toggle("expanded");
        toggle.textContent = expanded ? "收起" : `全部 ${names.length} 种`;
        toggle.setAttribute("aria-expanded", expanded);
      });
      toggle.setAttribute("aria-expanded", "false");
      row.append(toggle);
    }
    return row;
  }

  function openMeal(name) {
    meal = name;
    const current = planner.summarize(day).entries[meal];
    selected.clear();
    const names = current?.items.map(i => i.name) || [];
    const side = sides.includes(current?.side?.name) ? current.side.name : names.find(n => sides.includes(n)) || "";
    for (const food of names) if (food !== side) selected.add(food);
    $("side").value = side;
    $("cuisine").value = "all";
    mealButtons.forEach(b => b.setAttribute("aria-pressed", b.textContent.trim() === meal));
    const goal = meals[meal];
    $("target").textContent = Object.entries(goal).map(([group, shares]) => `${group} ${shares} 份`).join(" · ");
    $("ingredients").replaceChildren(
      ingredientRow("菜内谷物", categories.菜内谷物),
      ingredientRow("肉蛋豆", categories.肉蛋豆, ["鸡蛋", "瘦牛肉", "瘦猪肉", "鸡胸肉", "虾仁", "北豆腐"]),
      ingredientRow("蔬菜", categories.蔬菜, ["番茄", "菠菜", "青椒", "西兰花", "黄瓜", "冬瓜"]),
      ingredientRow("油脂", categories.油脂),
      node("small", "不选油脂就不计油脂。食用油、坚果和瓜子共用油脂份额。")
    );
    const extraSides = [...selected].filter(food => sides.includes(food));
    if (extraSides.length) {
      const oldIngredient = ingredientRow("旧版菜内", extraSides);
      oldIngredient.id = "legacy-ingredient";
      oldIngredient.onchange = () => oldIngredient.remove();
      $("ingredients").append(oldIngredient);
    }
    renderPreview();
  }

  for (const name of categories.奶类) $("dairy").add(new Option(name, name));
  for (const row of table.rows) {
    const line = node("div");
    line.append(node("b", [row.group, row.use, `${row.qty} ${row.unit}`, row.note].filter(Boolean).join(" · ")),
      node("p", row.names.join("、")));
    $("guide-rows").append(line);
    if (row.use === "另配主食") {
      const group = node("optgroup");
      group.label = `每份 ${row.qty} 克`;
      for (const name of row.names) group.append(new Option(name === "大米" ? "大米（生重）" : name, name));
      $("side").append(group);
    }
    if (row.group === "水果") {
      for (const name of row.names) $("fruit").add(new Option(`${name} ${row.qty} 克 · ${row.note}`, name));
    }
  }
  $("open-guide").onclick = () => $("guide").showModal();
  $("close-guide").onclick = () => $("guide").close();
  $("dairy").onchange = () => save({...day, dairy: $("dairy").value}, "已切换奶类");
  $("plus").onclick = () => save({...day, milk: (day.milk || 0) + 1}, "已添加一次奶类");
  $("minus").onclick = () => save({...day, milk: day.milk - 1}, "已减少一次奶类");
  $("fruit").onchange = () => save({...day, fruit: $("fruit").value}, "已更新水果记录");
  $("reset-snack").onclick = () => save({...day, fruit: "", milk: 0, dairy: "牛奶"}, "已清除奶类和水果记录");
  $("clear").onclick = () => {
    selected.clear();
    $("legacy-ingredient")?.remove();
    $("ingredients").querySelectorAll("input").forEach(input => { input.checked = false; });
    $("side").value = "";
    renderPreview();
  };
  mealButtons.forEach(button => { button.onclick = () => openMeal(button.textContent.trim()); });
  $("cuisine").onchange = () => renderPreview();
  $("side").onchange = () => {
    if (selected.delete($("side").value)) $("legacy-ingredient")?.remove();
    renderPreview();
  };
  window.addEventListener("focus", checkDate);
  window.addEventListener("storage", event => {
    if (canSave && event.key === storageKey() && checkDate()) {
      loadToday();
      renderDay();
      renderPreview(previewId);
    }
  });
  setInterval(checkDate, 30000);
  loadToday();
  openMeal(meal);
  renderDay();
})();
