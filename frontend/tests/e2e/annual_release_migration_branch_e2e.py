"""迁移班具名复核分支回归（与碳库当班分支互补）。

场景：固定碳库经办人点原号确认后重开。
- 迁移班在切换未完成时只能从具名复核任务补齐，查不到当班已入账；
- 切换完成后再从具名复核任务出账，出具正式回执；
- 碳库试领同件不得再发。
"""

from __future__ import annotations

import os
import sys

from playwright.sync_api import sync_playwright, Page

BASE = os.environ.get("APP_BASE_URL", "http://127.0.0.1:5173")
VIEWPORT = {"width": 1280, "height": 800}
FAILURES: list[str] = []


def check(label: str, condition: bool, detail: str = "") -> None:
    if condition:
        print(f"  PASS {label}")
    else:
        print(f"  FAIL {label} {detail}")
        FAILURES.append(f"{label} {detail}")


def goto(page: Page, path: str) -> None:
    page.goto(f"{BASE}{path}")
    page.wait_for_load_state("networkidle")


def status_of(page: Page, original_id: str) -> str:
    return page.get_by_test_id(f"annual-row-{original_id}").get_attribute("data-status") or ""


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH") or None,
        )
        context = browser.new_context(viewport=VIEWPORT)
        page = context.new_page()
        goto(page, "/summary")
        page.evaluate("localStorage.clear()")
        goto(page, "/summary")

        print("[1] 迁移中旧页确认 C1，再开始新版可接手")
        goto(page, "/release")
        page.get_by_test_id("start-migration").click()
        page.wait_for_timeout(100)
        goto(page, "/summary")
        page.get_by_test_id("legacy-confirm-C1").click()
        page.wait_for_timeout(100)
        check("旧页确认 C1", status_of(page, "C1") == "已确认", status_of(page, "C1"))
        goto(page, "/release")
        page.get_by_test_id("mark-ready").click()
        page.wait_for_timeout(100)

        print("[2] 迁移班核对纸质原签收并建具名复核任务，切换未完成不能出账")
        goto(page, "/summary-v2")
        page.get_by_test_id("annual-search").fill("C1")
        page.wait_for_timeout(120)
        page.get_by_test_id("new-signature-C1").click()
        page.wait_for_timeout(120)
        check("签收已核对", "QS-C1" in page.get_by_test_id("annual-evidence-C1").inner_text(),
              page.get_by_test_id("annual-evidence-C1").inner_text())
        page.get_by_test_id("new-task-C1").click()
        page.wait_for_timeout(120)
        task_text = page.get_by_test_id("annual-evidence-C1").inner_text()
        check("已建具名复核任务", "复核 FH-C1" in task_text, task_text)
        page.get_by_test_id("new-post-task-C1").click()
        page.wait_for_timeout(120)
        check("切换未完成时复核任务不能出账", page.get_by_test_id("annual-receipt-C1").count() == 0)
        check("提示延后至切换就绪", "延后" in page.get_by_test_id("new-message").inner_text(),
              page.get_by_test_id("new-message").inner_text())
        check("未取到当班已入账", page.get_by_test_id("annual-receipt-C1").count() == 0)

        print("[3] 完成切换后从具名复核任务出账，仅一张回执")
        goto(page, "/release")
        page.get_by_test_id("complete-switch").click()
        page.wait_for_timeout(120)
        goto(page, "/summary-v2")
        page.get_by_test_id("annual-search").fill("C1")
        page.wait_for_timeout(120)
        page.get_by_test_id("new-post-task-C1").click()
        page.wait_for_timeout(120)
        receipt_count = page.get_by_test_id("annual-receipt-C1").count()
        check("复核任务出账出具正式回执", receipt_count == 1, str(receipt_count))
        receipt = page.get_by_test_id("annual-receipt-C1").inner_text()
        print("  回执：", receipt)
        check("碳库试领同件不得再发", page.get_by_test_id("new-post-carbon-C1").count() == 0)
        # 从碳库入口按 C1 查，只能看到同一张回执，不能再发
        goto(page, "/carbon")
        page.get_by_test_id("carbon-lookup-input").fill("C1")
        page.get_by_test_id("carbon-lookup-run").click()
        page.wait_for_timeout(120)
        check("碳库入口查到同一张正式回执", page.get_by_test_id("carbon-lookup-receipt").inner_text() != "—",
              page.get_by_test_id("carbon-lookup-receipt").inner_text())
        check("碳库入口不可重发", page.get_by_test_id("carbon-lookup-post").is_disabled())

        print("[4] 回滚后仍能从旧地址查到这张已办回执与签收")
        goto(page, "/release")
        page.get_by_test_id("rollback").click()
        page.wait_for_timeout(120)
        goto(page, "/carbon-reconcile")
        page.get_by_test_id("reconcile-input").fill("C1")
        page.get_by_test_id("reconcile-run").click()
        page.wait_for_timeout(120)
        check("回滚后回执仍可查", page.get_by_test_id("reconcile-receipt-C1").inner_text() != "—",
              page.get_by_test_id("reconcile-receipt-C1").inner_text())
        check("回滚后签收仍可查", page.get_by_test_id("reconcile-signature-C1").inner_text() != "—",
              page.get_by_test_id("reconcile-signature-C1").inner_text())

        browser.close()

    if FAILURES:
        print("\nFAILED:")
        for item in FAILURES:
            print(" -", item)
        return 1
    print("\nMIGRATION-BRANCH CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
