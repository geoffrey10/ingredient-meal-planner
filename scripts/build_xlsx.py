#!/usr/bin/env python3
"""从 data/recipes.json 生成网页用 recipes.js 和腾讯文档用菜谱.xlsx。"""

import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data" / "recipes.json"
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


def write_js(recipes):
    JS_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(recipes, ensure_ascii=False, indent=2)
    JS_PATH.write_text(f"window.RECIPES = {payload};\n", encoding="utf-8")


def format_ingredients(recipe):
    parts = []
    for item in recipe["ingredients"]:
        parts.append(f"{item['name']} {item['amount']}")
    return "、".join(parts)


def format_steps(recipe):
    return "\n".join(f"{index}. {step}" for index, step in enumerate(recipe["steps"], start=1))


def write_instruction_sheet(workbook):
    sheet = workbook.active
    sheet.title = "使用说明"
    lines = [
        "食材选菜",
        "这是一份可以导入腾讯文档的静态菜谱表，中国菜和西餐各一张表，每张表都按简单、中等、复杂排列。",
        "想输入家里现有的食材、自动匹配能做的菜，请打开同一项目里的 index.html。下载后用浏览器打开即可，不需要安装。",
        "在「中国菜」或「西餐」表中，可以用筛选只看某一个难度。食材和做法已经写在单元格里，点开就能看。",
        "分享给所有人：把本文件上传到腾讯文档（docs.qq.com）后，点右上角「分享」，权限改为「获得链接的人可查看」。",
        "菜谱供家庭烹饪参考，调味可以按自己的口味增减。盐、油、生抽这类常备调料写在食材里，网页匹配时不会把它们算成「还缺」。",
    ]
    for row, text in enumerate(lines, start=1):
        cell = sheet.cell(row=row, column=1, value=text)
        cell.alignment = Alignment(wrap_text=True, vertical="center")
        cell.font = TITLE_FONT if row == 1 else NOTE_FONT
        sheet.merge_cells(start_row=row, start_column=1, end_row=row, end_column=6)
        sheet.row_dimensions[row].height = 28 if row == 1 else 48
    sheet.column_dimensions["A"].width = 28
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


def write_xlsx(recipes):
    XLSX_PATH.parent.mkdir(parents=True, exist_ok=True)
    workbook = Workbook()
    write_instruction_sheet(workbook)
    for cuisine, title in (("chinese", "中国菜"), ("western", "西餐")):
        group = [item for item in recipes if item["cuisine"] == cuisine]
        write_cuisine_sheet(workbook, title, group)
    workbook.save(XLSX_PATH)


def main():
    recipes = load_recipes()
    for recipe in recipes:
        if recipe["cuisine"] not in CUISINE_LABEL:
            raise SystemExit(f"未知菜系: {recipe['name']}")
        if recipe["difficulty"] not in DIFFICULTY_LABEL:
            raise SystemExit(f"未知难度: {recipe['name']}")
    write_js(recipes)
    write_xlsx(recipes)
    print(f"已写入 {JS_PATH}")
    print(f"已写入 {XLSX_PATH}")
    print(f"共 {len(recipes)} 道菜")


if __name__ == "__main__":
    main()
