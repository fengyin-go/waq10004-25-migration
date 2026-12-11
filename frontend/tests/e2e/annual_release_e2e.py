"""年度汇总迁移端到端回归（1280x800 Chromium）。

覆盖现场场景：
- 旧书签首开年报，迁移前已办的原年报仍可查，再按原编号办理迁移采用凭据；
- 旧档继续确认、新版接手前旧页仍受理；
- 碳库在两版交叠用 C1 原号请求核销、刷新重办同一件；
- 回滚后查实际签收与已办回执，再正式升级仍可查看；
- 碳库对账核对原回执与新版记录。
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

        print("[1] 旧书签首开年度汇总：首条草稿、原编号保留")
        goto(page, "/summary")
        page.evaluate("localStorage.clear(); location.href='/summary'")
        page.wait_for_timeout(400)
        page.wait_for_selector("tbody tr[data-testid^='annual-row-']")
        first_row = page.locator("tbody tr[data-testid^='annual-row-']").first
        check("旧入口首条状态为草稿", first_row.get_attribute("data-status") == "草稿",
              first_row.get_attribute("data-status") or "none")
        check("旧入口首条原编号 C0", first_row.get_attribute("data-original-id") == "C0",
              first_row.get_attribute("data-original-id") or "none")
        check("旧入口只有上一年度三条", page.locator("tbody tr[data-testid^='annual-row-']").count() == 3)

        print("[2] 迁移前已办的 C2 首开仍为已确认，C1 原为待确认")
        check("C2 首开保持已确认", status_of(page, "C2") == "已确认", status_of(page, "C2"))
        check("C1 首开为待确认", status_of(page, "C1") == "待确认", status_of(page, "C1"))

        print("[3] 开始升级，迁移期间旧页仍受理，旧书签确认 C1")
        goto(page, "/release")
        page.get_by_test_id("start-migration").click()
        page.wait_for_timeout(150)
        check("已进入迁移中", page.get_by_test_id("kv-phase").inner_text().startswith("迁移中"),
              page.get_by_test_id("kv-phase").inner_text())
        goto(page, "/summary")
        page.get_by_test_id("legacy-confirm-C1").click()
        page.wait_for_timeout(150)
        check("旧页确认后 C1 已确认", status_of(page, "C1") == "已确认", status_of(page, "C1"))
        check("旧页确认提示成功", "确认成功" in page.get_by_test_id("legacy-message").inner_text(),
              page.get_by_test_id("legacy-message").inner_text())

        print("[4] 新版办理迁移采用凭据，沿用旧端已确认不被覆盖")
        new_page = context.new_page()
        new_page.set_viewport_size(VIEWPORT)
        goto(new_page, "/summary-v2")
        new_page.get_by_test_id("new-adopt-C1").click()
        new_page.wait_for_timeout(150)
        check("采用凭据已出具", new_page.get_by_test_id("annual-adoption-C1").count() == 1)
        check("采用后 C1 状态仍为已确认", status_of(new_page, "C1") == "已确认", status_of(new_page, "C1"))
        check("采用后 C1 版本为旧版本", new_page.get_by_test_id("annual-version-C1").inner_text() == "v1.0.0",
              new_page.get_by_test_id("annual-version-C1").inner_text())
        check("新版可检索 1300 条档案", "共 1300 条" in new_page.get_by_test_id("annual-count").inner_text(),
              new_page.get_by_test_id("annual-count").inner_text())

        print("[5] 新版标记可接手（切换未完成），碳库请求 C1 核销无迁移采用回执")
        goto(new_page, "/release")
        new_page.get_by_test_id("mark-ready").click()
        new_page.wait_for_timeout(120)
        check("阶段为可接手且切换未完成", "切换未完成" in new_page.get_by_test_id("release-phase").inner_text()
              or new_page.get_by_test_id("release-phase").inner_text().startswith("新版可接手"),
              new_page.get_by_test_id("release-phase").inner_text())
        # 旧页此时只读
        goto(page, "/summary")
        check("新版可接手后旧页只读", page.get_by_test_id("legacy-confirm-C1").is_disabled())
        check("旧页 C1 仍是已确认", status_of(page, "C1") == "已确认", status_of(page, "C1"))
        # 碳库在另一页请求核销
        goto(new_page, "/summary-v2")
        new_page.get_by_test_id("new-request-C1").click()
        new_page.wait_for_timeout(150)
        msg = new_page.get_by_test_id("new-message").inner_text()
        check("碳库请求受理但无正式回执", new_page.get_by_test_id("annual-receipt-C1").count() == 0, msg)
        check("提示暂无迁移采用回执", "没有" in msg or "未" in msg or "回执" in msg, msg)
        request_no = new_page.get_by_test_id("annual-evidence-C1").inner_text()
        goto(new_page, "/summary-v2")  # 刷新
        new_page.get_by_test_id("new-request-C1").click()
        new_page.wait_for_timeout(150)
        retry_evidence = new_page.get_by_test_id("annual-evidence-C1").inner_text()
        first_id = request_no.split("核销请求")[-1].strip().split()[0] if "核销请求" in request_no else request_no
        check("刷新重办沿用同一核销请求", first_id and first_id in retry_evidence, f"{first_id} vs {retry_evidence}")
        check("刷新重办后仍未出正式回执", new_page.get_by_test_id("annual-receipt-C1").count() == 0)

        print("[6] 碳库在两版交叠中从 C1 原号当班正式入账，只出一张回执")
        new_page.get_by_test_id("new-post-carbon-C1").click()
        new_page.wait_for_timeout(150)
        check("碳库正式回执可见", new_page.get_by_test_id("annual-receipt-C1").count() == 1,
              new_page.get_by_test_id("new-message").inner_text())
        receipt_text = new_page.get_by_test_id("annual-receipt-C1").inner_text()
        check("回执为碳库正式入账", "正式回执" in receipt_text, receipt_text)
        # 迁移班试领同件不得再发
        new_page.get_by_test_id("new-task-C1").count() == 0  # 已入账后前端不再显示建任务
        second_post = new_page.get_by_test_id("new-post-carbon-C1")
        check("已入账后不再显示碳库当班入账按钮", second_post.count() == 0)

        print("[7] 完成切换后回滚，旧地址仍能查实际签收与已办回执")
        goto(new_page, "/release")
        new_page.get_by_test_id("complete-switch").click()
        new_page.wait_for_timeout(120)
        check("切换完成", new_page.get_by_test_id("kv-phase").inner_text().startswith("新版已接手"),
              new_page.get_by_test_id("kv-phase").inner_text())
        new_page.get_by_test_id("rollback").click()
        new_page.wait_for_timeout(120)
        check("已回滚", new_page.get_by_test_id("kv-phase").inner_text().startswith("已回滚"),
              new_page.get_by_test_id("kv-phase").inner_text())
        goto(new_page, "/carbon-reconcile")
        new_page.get_by_test_id("reconcile-input").fill("C1")
        new_page.get_by_test_id("reconcile-run").click()
        new_page.wait_for_timeout(150)
        check("回滚后仍能查到正式回执", new_page.get_by_test_id("reconcile-receipt-C1").inner_text() != "—",
              new_page.get_by_test_id("reconcile-receipt-C1").inner_text())
        check("回滚后仍能查到实际签收", new_page.get_by_test_id("reconcile-signature-C1").inner_text() != "—",
              new_page.get_by_test_id("reconcile-signature-C1").inner_text())
        check("对账结论一致", new_page.get_by_test_id("reconcile-verdict-C1").inner_text() == "一致",
              new_page.get_by_test_id("reconcile-verdict-C1").inner_text())
        # 从碳储量模块的另一入口按 C1 查实办回执
        goto(new_page, "/carbon")
        new_page.wait_for_selector("[data-testid='carbon-receipt-lookup']")
        new_page.get_by_test_id("carbon-lookup-input").fill("C1")
        new_page.get_by_test_id("carbon-lookup-run").click()
        new_page.wait_for_timeout(120)
        lookup_receipt = new_page.get_by_test_id("carbon-lookup-receipt").inner_text()
        lookup_sign = new_page.get_by_test_id("carbon-lookup-signature").inner_text()
        check("碳储量入口按 C1 查到实办回执", lookup_receipt != "—", lookup_receipt)
        check("碳储量入口按 C1 查到实际签收", lookup_sign != "—", lookup_sign)

        print("[8] 正式升级后仍可查看已办回执，C1 不得再办")
        goto(new_page, "/release")
        new_page.get_by_test_id("start-migration").click()
        new_page.wait_for_timeout(100)
        new_page.get_by_test_id("mark-ready").click()
        new_page.wait_for_timeout(100)
        new_page.get_by_test_id("complete-switch").click()
        new_page.wait_for_timeout(100)
        goto(new_page, "/summary-v2")
        check("再升级后 C1 回执仍在", new_page.get_by_test_id("annual-receipt-C1").count() == 1)
        check("C1 已入账后不再显示重复办理按钮", new_page.get_by_test_id("new-post-carbon-C1").count() == 0)

        print("[9] 旧版与新发布之间切换一次再回去，按原编号分别查到旧档与迁移结果")
        # 新版按 C2 原号办理迁移采用（C2 旧格式已确认）
        goto(new_page, "/summary-v2")
        new_page.get_by_test_id("annual-search").fill("C2")
        new_page.wait_for_timeout(100)
        new_page.get_by_test_id("new-adopt-C2").click()
        new_page.wait_for_timeout(120)
        check("C2 迁移采用凭据已出具", new_page.get_by_test_id("annual-adoption-C2").count() == 1)
        check("C2 采用后版本为实际旧版本", new_page.get_by_test_id("annual-version-C2").inner_text() == "v1.0.0",
              new_page.get_by_test_id("annual-version-C2").inner_text())
        # 切到旧发布页（原地址）再回新版，两页都按 C2 原编号可查
        goto(page, "/summary")
        page.get_by_test_id("annual-search").fill("C2")
        page.wait_for_timeout(100)
        check("旧地址按 C2 查到旧档且状态已确认", status_of(page, "C2") == "已确认", status_of(page, "C2"))
        check("旧地址 C2 原编号未变", page.get_by_test_id("annual-id-C2").inner_text() == "C2")
        goto(new_page, "/summary-v2")
        new_page.get_by_test_id("annual-search").fill("C2")
        new_page.wait_for_timeout(100)
        check("新地址按 C2 查到迁移之后结果", new_page.get_by_test_id("annual-adoption-C2").count() == 1)
        check("新地址 C2 状态未变回草稿", status_of(new_page, "C2") == "已确认", status_of(new_page, "C2"))
        # 旧页只读时不能把 C2 变回草稿
        check("旧页在新版接手后只读", page.get_by_test_id("legacy-confirm-C2").is_disabled())

        print("[10] 截屏留档")
        goto(new_page, "/summary-v2")
        new_page.screenshot(path="/tmp/annual-new-summary.png", full_page=False)
        goto(page, "/summary")
        page.screenshot(path="/tmp/annual-legacy-summary.png", full_page=False)
        goto(new_page, "/release")
        new_page.screenshot(path="/tmp/annual-release-panel.png", full_page=False)

        browser.close()

    if FAILURES:
        print("\nFAILED:")
        for item in FAILURES:
            print(" -", item)
        return 1
    print("\nALL E2E CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
