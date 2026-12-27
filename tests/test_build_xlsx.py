import json
import unittest

from scripts import build_xlsx


class WorkbookTests(unittest.TestCase):
    def setUp(self):
        self.table = json.loads(build_xlsx.EXCHANGE_PATH.read_text(encoding="utf-8"))

    def test_food_ratios_without_recipes(self):
        workbook = build_xlsx.build_workbook([], [], self.table)
        self.assertNotIn("一人份配餐", workbook.sheetnames)
        sheet = workbook["食材配比"]
        headers, *rows = sheet.values
        self.assertEqual(headers, (
            "餐次", "组", "食物", "单位", "选1种：用量", "选1种：份数",
            "选2种：每种用量", "选2种：每种份数", "选3种：每种用量", "选3种：每种份数",
        ))
        foods = {(meal, group, name): values for meal, group, name, *values in rows}
        expected = {
            (meal, row["group"], name)
            for meal, goals in self.table["meals"].items()
            for row in self.table["rows"] if row["group"] in goals
            for name in row["names"]
        }
        self.assertEqual(set(foods), expected)
        self.assertEqual(len(rows), len(expected))
        for meal in self.table["meals"]:
            groups = dict.fromkeys(row[1] for row in rows if row[0] == meal)
            self.assertEqual(list(groups), ["谷薯", "肉蛋豆", "蔬菜", "油脂"])
        self.assertEqual(foods["午餐", "蔬菜", "番茄"], ["克", 750, 1.5, 375, 0.75, 250, 0.5])
        self.assertEqual(foods["午餐", "蔬菜", "西兰花"][3:5], [187.5, 0.75])
        self.assertEqual(foods["午餐", "谷薯", "大米"][3:5], [37.5, 1.5])
        self.assertEqual(foods["午餐", "谷薯", "土豆"][3:5], [150, 1.5])
        self.assertEqual(foods["晚餐", "肉蛋豆", "鸡蛋"], ["个", 1.5, 1.5, 0.75, 0.75, 0.5, 0.5])
        self.assertEqual(foods["早餐", "油脂", "植物油"][1:5], [10, 1, 5, 0.5])
        self.assertAlmostEqual(foods["早餐", "油脂", "核桃"][-1], 1 / 3)

        notes = "\n".join(row[0] for row in workbook["使用说明"].values)
        for text in ("番茄", "西兰花", "各 0.75 份", "未选", "另配主食", "菜内谷物", "不自动"):
            self.assertIn(text, notes)
        self.assertNotIn("其他谷薯", notes)

    def test_menu_is_reference_only(self):
        recipes = build_xlsx.load_recipes()
        fixed = [r for r in recipes if "portions" in r]
        references = [r for r in recipes if "portions" not in r]
        workbook = build_xlsx.build_workbook(references, fixed, self.table)
        headers, *rows = workbook["配餐推荐"].values
        self.assertEqual(headers, ("菜名", "菜系", "做法（仅供参考）"))
        self.assertEqual(len(rows), 36)
        self.assertCountEqual(
            rows, [(r["name"], build_xlsx.CUISINE_LABEL[r["cuisine"]], build_xlsx.format_steps(r))
                   for r in fixed],
        )
        for cuisine, title in build_xlsx.CUISINE_LABEL.items():
            self.assertCountEqual(
                [row[1] for row in list(workbook[title].values)[1:]],
                [r["name"] for r in references if r["cuisine"] == cuisine],
            )

    def breakfast(self, **amounts):
        recipe = {
            "name": "测试配方", "cuisine": "chinese", "steps": ["测试"],
            "portions": {"早餐": amounts},
        }
        build_xlsx.build_workbook([], [recipe], self.table)

    def test_invalid_quantity(self):
        for value in (True, False, None, "1", 1.5):
            with self.subTest(quantity=value), self.assertRaises(ValueError):
                self.breakfast(鸡蛋=value)

    def test_grain_roles(self):
        self.table["rows"][0]["use"] = "油脂"
        with self.assertRaisesRegex(ValueError, "谷薯"):
            self.breakfast(鸡蛋=1)
        self.table["rows"][0]["use"] = "菜内谷物"
        with self.assertRaisesRegex(ValueError, "大米"):
            self.breakfast(鸡蛋=1)

    def test_legacy_limits_across_ingredients(self):
        self.breakfast(鸡蛋=1, 番茄=500, 菠菜=250, 植物油=20, 香油=10)
        with self.assertRaisesRegex(ValueError, "蔬菜"):
            self.breakfast(鸡蛋=1, 番茄=500, 菠菜=251)
        with self.assertRaisesRegex(ValueError, "油脂"):
            self.breakfast(鸡蛋=1, 植物油=20, 香油=11)
        with self.assertRaisesRegex(ValueError, "份数"):
            self.breakfast(鸡蛋=2)
        with self.assertRaisesRegex(ValueError, "份数"):
            self.breakfast(鸡蛋=1, 土豆=201)
