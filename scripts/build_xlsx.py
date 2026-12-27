#!/usr/bin/env python3
"""从 data/recipes.json 生成网页用 recipes.js 和腾讯文档用菜谱.xlsx。"""

import json
import math
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data" / "recipes.json"
EXCHANGE_PATH = ROOT / "data" / "food-exchanges.json"
JS_PATH = ROOT / "js" / "recipes.js"
XLSX_PATH = ROOT / "腾讯文档" / "菜谱.xlsx"

CUISINE_LABEL = {"chinese": "中国菜", "western": "西餐"}
DIFFICULTY_LABEL = {1: "简单", 2: "中等", 3: "复杂"}
HEADERS = ["难度", "菜名", "用时", "食材", "做法", "小贴士"]
WIDTHS = [12, 18, 12, 42, 62, 36]

HEADER_FILL = PatternFill("solid", fgColor="C4522A")
HEADER_FONT = Font(name="PingFang SC", bold=True, color="FFFFFF", size=12)
BODY_FONT = Font(name="PingFang SC", size=11)
TITLE_FONT = Font(name="PingFang SC", bold=True, size=16, color="1F1A17")
NOTE_FONT = Font(name="PingFang SC", size=12, color="1F1A17")
THIN = Border(
    left=Side(style="thin", color="E4D8CC"),
    right=Side(style="thin", color="E4D8CC"),
    top=Side(style="thin", color="E4D8CC"),
    bottom=Side(style="thin", color="E4D8CC"),
)
WRAP = Alignment(wrap_text=True, vertical="top")
HEADER_ALIGN = Alignment(wrap_text=True, vertical="center", horizontal="center")


def load_recipes():
    recipes = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    if not isinstance(recipes, list) or not recipes:
        raise SystemExit("recipes.json 必须是非空数组")
    return recipes


def write_js(recipes, fixed, table):
    JS_PATH.parent.mkdir(parents=True, exist_ok=True)
    sources = {"RECIPES": recipes, "FIXED_RECIPES": fixed, "EXCHANGES": table}
    script = "".join(
        f"window.{key} = {json.dumps(value, ensure_ascii=False, indent=2)};\n"
        for key, value in sources.items()
    )
    JS_PATH.write_text(script, encoding="utf-8")


def format_ingredients(recipe):
    parts = []
    for item in recipe["ingredients"]:
        parts.append(f"{item['name']} {item['amount']}")
    return "、".join(parts)


def format_steps(recipe):
    return "\n".join(f"{index}. {step}" for index, step in enumerate(recipe["steps"], start=1))


def write_instruction_sheet(workbook, table):
    sheet = workbook.active
    sheet.title = "使用说明"
    daily = table["daily"]
    lines = [
        "食材选菜 · 食材配比",
        f"按生重或标注个数计算，每份约 {table['kcal']} 千卡。食物用量 ÷ 对照表每份用量 = 交换份。此为个人方案，不是通用减重建议。",
        *[f"{meal}：" + "，".join(f"{group} {shares} 份" for group, shares in goals.items())
          for meal, goals in table["meals"].items()],
        f"全天：水果 {daily['水果']} 份，油脂 {daily['油脂'][0]}～{daily['油脂'][1]} 份，"
        f"牛奶 {daily['milkMl']} 毫升 × {daily['milkTimes']} 次（每毫升约 1 克）。",
        "在「食材配比」中筛选餐次和组，按同组所选种数查每种用量。未选的组不计，不自动加米或油。菜内谷物和另配主食平分谷薯份数。",
        "每种份数 = 该餐本组目标份数 ÷ 所选种数。每种用量 = 每种份数 ×「交换份对照」中该食物的每份用量。个数可为小数，超过 3 种也按此计算。",
        "例如：午餐蔬菜选番茄和西兰花，平分 1.5 份，各 0.75 份。番茄用 375 克，西兰花用 187.5 克。",
        "「配餐推荐」「中国菜」「西餐」仅供参考，不按菜单计算用量。自动配比和每日记录请用浏览器打开项目里的 index.html。",
        "分享给所有人：把本文件上传到腾讯文档（docs.qq.com）后，点右上角「分享」，权限改为「获得链接的人可查看」。",
    ]
    for row, text in enumerate(lines, start=1):
        cell = sheet.cell(row=row, column=1, value=text)
        cell.alignment = Alignment(wrap_text=True, vertical="center")
        cell.font = TITLE_FONT if row == 1 else NOTE_FONT
        sheet.merge_cells(start_row=row, start_column=1, end_row=row, end_column=6)
        sheet.row_dimensions[row].height = 28 if row == 1 else 48
    for col in "ABCDEF":
        sheet.column_dimensions[col].width = 20
    sheet.page_setup.fitToPage = True
    sheet.page_setup.fitToWidth = 1
    sheet.page_setup.fitToHeight = 1
    sheet.sheet_properties.pageSetUpPr.fitToPage = True


def write_cuisine_sheet(workbook, title, recipes):
    sheet = workbook.create_sheet(title)
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = f"A1:F{len(recipes) + 1}"
    sheet.page_setup.orientation = "landscape"
    sheet.page_setup.fitToPage = True
    sheet.page_setup.fitToWidth = 1
    sheet.page_setup.fitToHeight = 0
    sheet.sheet_properties.pageSetUpPr.fitToPage = True
    sheet.page_setup.paperSize = sheet.PAPERSIZE_A4
    sheet.sheet_view.showGridLines = False
    sheet.oddHeader.left.text = title
    sheet.oddFooter.right.text = "食材选菜"

    for col, header in enumerate(HEADERS, start=1):
        cell = sheet.cell(row=1, column=col, value=header)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = HEADER_ALIGN
        cell.border = THIN
        sheet.column_dimensions[get_column_letter(col)].width = WIDTHS[col - 1]
    sheet.row_dimensions[1].height = 24

    ordered = sorted(recipes, key=lambda item: (item["difficulty"], item["name"]))
    fills = {
        1: PatternFill("solid", fgColor="F8F3EC"),
        2: PatternFill("solid", fgColor="FFF8F0"),
        3: PatternFill("solid", fgColor="FDEEE6"),
    }
    for row, recipe in enumerate(ordered, start=2):
        values = [
            DIFFICULTY_LABEL[recipe["difficulty"]],
            recipe["name"],
            f"{recipe['minutes']}分钟",
            format_ingredients(recipe),
            format_steps(recipe),
            recipe["tips"],
        ]
        for col, value in enumerate(values, start=1):
            cell = sheet.cell(row=row, column=col, value=value)
            cell.font = BODY_FONT
            cell.alignment = WRAP
            cell.border = THIN
            cell.fill = fills[recipe["difficulty"]]
        sheet.row_dimensions[row].height = 96
    sheet.auto_filter.ref = f"A1:F{len(ordered) + 1}"
    sheet.sheet_view.zoomScale = 110


def write_table(workbook, title, headers, widths, rows, height, freeze="B2"):
    sheet = workbook.create_sheet(title)
    sheet.freeze_panes = freeze
    sheet.append(headers)
    for values in rows:
        sheet.append(values)
    sheet.auto_filter.ref = sheet.dimensions
    for col, width in enumerate(widths, 1):
        sheet.column_dimensions[get_column_letter(col)].width = width
    for index, row in enumerate(sheet.rows, 1):
        sheet.row_dimensions[index].height = 32 if index == 1 else height
        color = "1C6145" if index == 1 else ("EDF6EC" if index % 2 == 0 else "FFFFFF")
        for cell in row:
            cell.fill = PatternFill("solid", fgColor=color)
            cell.font = HEADER_FONT if index == 1 else BODY_FONT
            cell.alignment = HEADER_ALIGN if index == 1 else WRAP
            cell.border = THIN
    return sheet


def valid_quantity(qty, unit):
    # JSON true 在 Python 中也是 int 的实例，但不是有效的食物用量。
    if type(qty) not in (int, float) or not math.isfinite(qty) or qty <= 0:
        return False
    return unit == "克" or (unit == "个" and float(qty).is_integer())


def index_foods(table):
    foods = {}
    for row in table["rows"]:
        if row["group"] == "谷薯" and row.get("use") not in ("另配主食", "菜内谷物"):
            raise ValueError(f"谷薯用途错误：{row['names']}")
        if row["group"] == "油脂" and row.get("use") not in ("用油", "坚果籽类"):
            raise ValueError(f"油脂用途错误：{row['names']}")
        for name in row["names"]:
            if name in foods or not valid_quantity(row["qty"], row["unit"]):
                raise ValueError(f"交换表错误：{name}")
            foods[name] = row
    rice = foods.get("大米")
    if rice and (rice["group"] != "谷薯" or rice.get("use") != "另配主食"):
        raise ValueError("大米应列为另配主食")
    return foods


def validate_legacy_portions(fixed, table, foods):
    """仅校验旧记录依赖的原配方，不用它们推算新餐次的食材用量。"""
    for recipe in fixed:
        for meal, amounts in recipe["portions"].items():
            goal = table["meals"][meal]
            totals = dict.fromkeys(goal, 0)
            for name, qty in amounts.items():
                food = foods.get(name)
                if not food or food["group"] not in goal or not valid_quantity(qty, food["unit"]):
                    raise ValueError(f"{recipe['name']} 用量错误：{name}")
                totals[food["group"]] += qty / food["qty"]
            if totals["谷薯"] > goal["谷薯"] or not math.isclose(totals["肉蛋豆"], goal["肉蛋豆"]):
                raise ValueError(f"{recipe['name']} 不符合{meal}份数")
            if totals["蔬菜"] > goal["蔬菜"] + 1e-8:
                raise ValueError(f"{recipe['name']} {meal}的蔬菜超出本餐份额")
            if totals["油脂"] > table["daily"]["油脂"][1] + 1e-8:
                raise ValueError(f"{recipe['name']} {meal}的油脂超出全天份额")


def ratio_rows(meals, foods):
    for meal, goals in meals.items():
        for name, food in foods.items():
            group = food["group"]
            if group not in goals:
                continue
            row = [meal, group, name, food["unit"]]
            for count in (1, 2, 3):
                shares = goals[group] / count
                row.extend([food["qty"] * shares, shares])
            yield row


def build_workbook(recipes, fixed, table):
    foods = index_foods(table)
    validate_legacy_portions(fixed, table, foods)
    workbook = Workbook()
    write_instruction_sheet(workbook, table)
    ratios = write_table(
        workbook, "食材配比",
        ["餐次", "组", "食物", "单位", "选1种：用量", "选1种：份数",
         "选2种：每种用量", "选2种：每种份数", "选3种：每种用量", "选3种：每种份数"],
        [10, 12, 18, 8, 16, 16, 20, 20, 20, 20], ratio_rows(table["meals"], foods), 24, freeze="D2",
    )
    for row in ratios.iter_rows(min_row=2, min_col=5):
        for cell in row:
            if not cell.value.is_integer():
                cell.number_format = "0.0##"
    write_table(
        workbook, "配餐推荐", ["菜名", "菜系", "做法（仅供参考）"], [24, 12, 82],
        ([recipe["name"], CUISINE_LABEL[recipe["cuisine"]], format_steps(recipe)]
         for recipe in fixed), 96,
    )
    write_table(
        workbook, "交换份对照", ["类别", "食物（任选一种）", "每份用量", "约千卡", "说明"],
        [14, 68, 16, 12, 32],
        ([row["group"], "、".join(row["names"]), f"{row['qty']}{row['unit']}",
          table["kcal"], " · ".join(filter(None, [row.get("use"), row.get("note")]))]
         for row in table["rows"]), 70,
    )
    for cuisine, title in (("chinese", "中国菜"), ("western", "西餐")):
        group = [item for item in recipes if item["cuisine"] == cuisine]
        write_cuisine_sheet(workbook, title, group)
    return workbook


def write_xlsx(recipes, fixed, table):
    workbook = build_workbook(recipes, fixed, table)
    XLSX_PATH.parent.mkdir(parents=True, exist_ok=True)
    workbook.save(XLSX_PATH)


def main():
    recipes = load_recipes()
    table = json.loads(EXCHANGE_PATH.read_text(encoding="utf-8"))
    if len({recipe["id"] for recipe in recipes}) != len(recipes):
        raise ValueError("菜谱编号重复")
    for recipe in recipes:
        if recipe["cuisine"] not in CUISINE_LABEL:
            raise SystemExit(f"未知菜系: {recipe['name']}")
        if recipe["difficulty"] not in DIFFICULTY_LABEL:
            raise SystemExit(f"未知难度: {recipe['name']}")
    fixed = [recipe for recipe in recipes if "portions" in recipe]
    references = [recipe for recipe in recipes if "portions" not in recipe]
    write_xlsx(references, fixed, table)
    write_js(references, fixed, table)
    print(f"已写入 {JS_PATH}")
    print(f"已写入 {XLSX_PATH}")
    print(f"{len(fixed)} 道配餐推荐，{len(references)} 道普通菜谱")


if __name__ == "__main__":
    main()
