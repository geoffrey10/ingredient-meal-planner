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

  function parseIngredients(text) {
    var seen = {};
    return text.split(/[,，、;；\s\n]+/).map(normalize).filter(function (token) {
      if (!token || seen[token]) return false;
      seen[token] = true;
      return true;
    });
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
      if (!item.matched.length) return false;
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

    var ready = item.missing.length === 0;
    toggle.appendChild(el("span", ready ? "badge" : "badge missing", ready ? "食材齐全" : "还缺 " + item.missing.length + " 样"));
    toggle.appendChild(el("p", "have", "已有：" + item.matched.join("、")));
    if (!ready) {
      toggle.appendChild(el("p", "lack", "还缺：" + item.missing.join("、")));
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
    var tokens = parseIngredients(input.value);
    if (!tokens.length) {
      renderEmpty("先写上家里有的食材，再看能做什么。");
      return;
    }
    if (!window.RECIPES || !window.RECIPES.length) {
      renderEmpty("没有读到菜谱。请确认 js/recipes.js 和页面在同一项目里。");
      return;
    }
    var found = findRecipes(tokens);
    if (!found.length) {
      renderEmpty("这几样食材还对不上菜谱。试试换成更具体的名字，比如鸡蛋、番茄、牛肉。");
      return;
    }

    results.innerHTML = "";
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
