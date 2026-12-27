(function () {
  var DIFFICULTY = { 1: "简单", 2: "中等", 3: "复杂" };
  var CUISINE = { chinese: "中国菜", western: "西餐" };
  var cuisine = "all";

  var form = document.getElementById("planner");
  var input = document.getElementById("ingredients");
  var results = document.getElementById("results");
  var cuisineButtons = form.querySelectorAll("[data-cuisine]");

  function normalize(text) {
    return String(text || "").trim().toLowerCase().replace(/\s+/g, "");
  }

  function rawIngredients(text) {
    var seen = {};
    return String(text || "").split(/[,，、;；\s\n]+/).map(function (token) {
      return token.trim();
    }).filter(function (token) {
      var key = normalize(token);
      if (!key || seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  function cuisineHint() {
    if (cuisine === "chinese") return "家常菜";
    if (cuisine === "western") return "西餐";
    return "";
  }

  function searchKeyword(parts) {
    var seen = {};
    return parts.filter(function (part) {
      var key = normalize(part);
      if (!key || seen[key]) return false;
      seen[key] = true;
      return true;
    }).join(" ");
  }

  function channelLinks(keyword) {
    var query = encodeURIComponent(keyword);
    return [
      {
        name: "小红书",
        href: "https://www.xiaohongshu.com/search_result?keyword=" + query + "&source=web_search_result_notes"
      },
      {
        name: "抖音",
        href: "https://www.douyin.com/search/" + query + "?type=general"
      }
    ];
  }

  function renderSearchLinks(keyword) {
    var row = el("div", "search-links");
    channelLinks(keyword).forEach(function (channel) {
      var link = document.createElement("a");
      link.className = "search-link";
      link.href = channel.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = channel.name;
      row.appendChild(link);
    });
    return row;
  }

  function renderWebSearch(keyword, note) {
    var panel = el("section", "web-search");
    panel.appendChild(el("h2", "", "网上接着找"));
    panel.appendChild(el("p", "search-note", note));
    panel.appendChild(el("p", "search-query", "搜索：" + keyword));
    panel.appendChild(renderSearchLinks(keyword));
    return panel;
  }

  function levelSummary(level, items) {
    var ready = [];
    var missing = [];
    items.forEach(function (item) {
      if (item.missing.length) missing.push(item.recipe.name + "（还缺" + item.missing.join("、") + "）");
      else ready.push(item.recipe.name);
    });
    var parts = [DIFFICULTY[level] + " " + items.length + " 道"];
    if (ready.length) parts.push("食材齐全：" + ready.join("、"));
    if (missing.length) parts.push(missing.join("、"));
    return parts.join("。") + "。";
  }

  function renderFeedback(found) {
    var panel = el("section", "feedback");
    panel.appendChild(el("h2", "", "可以这样做"));
    if (!found.length) {
      panel.appendChild(el("p", "feedback-lead", "本地菜谱没有对上这些食材。下面仍按你写的食材去小红书和抖音搜。"));
      return panel;
    }
    var ready = found.filter(function (item) { return item.missing.length === 0; });
    var pick = ready[0] || found[0];
    var recipe = pick.recipe;
    var lead;
    if (pick.missing.length === 0) {
      lead = "可以先做" + recipe.name + "。它属于" + DIFFICULTY[recipe.difficulty] + "，食材齐全，大约 " + recipe.minutes + " 分钟。本地一共对上 " + found.length + " 道，顺序和下面的菜谱一样，从简单到复杂。";
    } else {
      lead = "还没有一道菜食材完全齐全。最接近的是" + recipe.name + "，属于" + DIFFICULTY[recipe.difficulty] + "，还缺" + pick.missing.join("、") + "。";
    }
    panel.appendChild(el("p", "feedback-lead", lead));
    var list = el("ul", "feedback-list");
    [1, 2, 3].forEach(function (level) {
      var items = found.filter(function (item) { return item.recipe.difficulty === level; });
      if (!items.length) return;
      list.appendChild(el("li", "", levelSummary(level, items)));
    });
    panel.appendChild(list);
    return panel;
  }

  function keysOf(item) {
    return [item.name].concat(item.aliases || []).map(normalize).filter(Boolean);
  }

  function ingredientMatches(token, item) {
    var keys = keysOf(item);
    if (keys.some(function (key) { return key === token; })) return true;
    // 单字只接受完全相等的别名，避免「鸡蛋」误匹配「鸡」。
    return keys.some(function (key) {
      if (key.length < 2 || token.length < 2) return false;
      return key.indexOf(token) !== -1 || token.indexOf(key) !== -1;
    });
  }

  function mainIngredients(recipe) {
    return recipe.ingredients.filter(function (item) {
      return !item.staple;
    });
  }

  function matchRecipe(recipe, tokens) {
    var mains = mainIngredients(recipe);
    var matched = [];
    var missing = [];
    mains.forEach(function (item) {
      var hit = tokens.some(function (token) {
        return ingredientMatches(token, item);
      });
      if (hit) matched.push(item.name);
      else missing.push(item.name);
    });
    return {
      recipe: recipe,
      matched: matched,
      missing: missing,
      ratio: mains.length ? matched.length / mains.length : 0
    };
  }

  function findRecipes(tokens) {
    return (window.RECIPES || []).map(function (recipe) {
      return matchRecipe(recipe, tokens);
    }).filter(function (item) {
      if (tokens.length && !item.matched.length) return false;
      if (cuisine !== "all" && item.recipe.cuisine !== cuisine) return false;
      return true;
    }).sort(function (a, b) {
      if (a.recipe.difficulty !== b.recipe.difficulty) {
        return a.recipe.difficulty - b.recipe.difficulty;
      }
      if (a.ratio !== b.ratio) return b.ratio - a.ratio;
      return a.missing.length - b.missing.length;
    });
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderEmpty(message) {
    results.innerHTML = "";
    results.appendChild(el("div", "empty", message));
  }

  function renderDetail(recipe) {
    var detail = el("div", "detail");
    detail.appendChild(el("h4", "", "用量"));
    var list = document.createElement("ul");
    recipe.ingredients.forEach(function (item) {
      var line = item.name + " " + item.amount;
      if (item.staple) line += "（常备）";
      list.appendChild(el("li", "", line));
    });
    detail.appendChild(list);
    detail.appendChild(el("h4", "", "做法"));
    var steps = document.createElement("ol");
    recipe.steps.forEach(function (step) {
      steps.appendChild(el("li", "", step));
    });
    detail.appendChild(steps);
    var tip = el("p", "tip", "小贴士：" + recipe.tips);
    detail.appendChild(tip);
    detail.appendChild(el("h4", "", "网上看这道菜"));
    detail.appendChild(renderSearchLinks(searchKeyword([recipe.name, cuisineHint(), "做法"])));
    return detail;
  }

  function renderCard(item) {
    var recipe = item.recipe;
    var card = el("article", "card");
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "card-toggle";
    toggle.setAttribute("aria-expanded", "false");

    var top = el("div", "card-top");
    top.appendChild(el("h3", "", recipe.name));
    var meta = CUISINE[recipe.cuisine] + " · " + recipe.minutes + " 分钟";
    top.appendChild(el("span", "meta", meta));
    toggle.appendChild(top);

    if (!item.matched.length) {
      toggle.appendChild(el("p", "have", "主料：" + item.missing.join("、")));
    } else {
      var ready = item.missing.length === 0;
      toggle.appendChild(el("span", ready ? "badge" : "badge missing", ready ? "食材齐全" : "还缺 " + item.missing.length + " 样"));
      toggle.appendChild(el("p", "have", "已有：" + item.matched.join("、")));
      if (!ready) toggle.appendChild(el("p", "lack", "还缺：" + item.missing.join("、")));
    }

    var detail = renderDetail(recipe);
    toggle.addEventListener("click", function () {
      var open = card.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });

    card.appendChild(toggle);
    card.appendChild(detail);
    return card;
  }

  function render() {
    var rawTokens = rawIngredients(input.value);
    var tokens = rawTokens.map(normalize);
    results.innerHTML = "";

    if (!window.RECIPES || !window.RECIPES.length) {
      results.appendChild(renderFeedback([]));
      results.appendChild(renderWebSearch(
        searchKeyword(rawTokens.concat([cuisineHint(), "做法"])),
        "本地菜谱没有读到。搜索词就是你刚写的食材。"
      ));
      results.appendChild(el("div", "empty", "请确认 js/recipes.js 和页面在同一项目里。"));
      return;
    }
    var found = findRecipes(tokens);
    if (tokens.length) results.appendChild(renderFeedback(found));
    if (!found.length) {
      results.appendChild(renderWebSearch(
        searchKeyword(rawTokens.concat([cuisineHint(), "做法"])),
        "本地没有对应菜谱，所以搜索词用的是你写的食材。"
      ));
      results.appendChild(el("div", "empty", "也可以换成更具体的名字，比如鸡蛋、番茄、牛肉。"));
      return;
    }
    if (tokens.length) {
      var pick = found.find(function (item) { return item.missing.length === 0; }) || found[0];
      var keyword = searchKeyword([pick.recipe.name, cuisineHint(), "做法"]);
      results.appendChild(renderWebSearch(keyword, "在新窗口查看其他人的做法。"));
    }

    [1, 2, 3].forEach(function (level) {
      var groupItems = found.filter(function (item) {
        return item.recipe.difficulty === level;
      });
      if (!groupItems.length) return;
      var group = el("section", "group");
      var heading = el("h2", "");
      heading.appendChild(document.createTextNode(DIFFICULTY[level]));
      heading.appendChild(el("span", "group-count", groupItems.length + " 道"));
      group.appendChild(heading);
      var cards = el("div", "cards");
      groupItems.forEach(function (item) {
        cards.appendChild(renderCard(item));
      });
      group.appendChild(cards);
      results.appendChild(group);
    });
  }

  cuisineButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      cuisine = button.getAttribute("data-cuisine");
      cuisineButtons.forEach(function (other) {
        var active = other === button;
        other.classList.toggle("is-active", active);
        other.setAttribute("aria-pressed", active ? "true" : "false");
      });
      render();
    });
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    render();
  });

  input.addEventListener("input", render);
  render();
})();
