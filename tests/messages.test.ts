import assert from "node:assert/strict";
import { test } from "node:test";

import { localeForLanguage, messages, translate, type MessageKey } from "../src/messages.ts";

test("language codes map to bundled locales", () => {
  assert.equal(localeForLanguage("zh"), "zh");
  assert.equal(localeForLanguage("zh-CN"), "zh");
  assert.equal(localeForLanguage("zh-TW"), "zh");
  assert.equal(localeForLanguage("en"), "en");
  assert.equal(localeForLanguage("en-GB"), "en");
  assert.equal(localeForLanguage("ja"), "en");
  assert.equal(localeForLanguage(""), "en");
});

test("en and zh dictionaries have the same keys", () => {
  assert.deepEqual(Object.keys(messages.en).sort(), Object.keys(messages.zh).sort());
});

test("translations are non-empty and keep placeholders", () => {
  const placeholders = (text: string) =>
    [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  for (const key of Object.keys(messages.en) as MessageKey[]) {
    assert.ok(messages.en[key].trim().length > 0, `empty en translation: ${key}`);
    assert.ok(messages.zh[key].trim().length > 0, `empty zh translation: ${key}`);
    assert.deepEqual(
      placeholders(messages.zh[key]),
      placeholders(messages.en[key]),
      `placeholder mismatch: ${key}`,
    );
  }
});

test("translate selects the locale and interpolates parameters", () => {
  assert.equal(translate("en", "ribbon.open"), "Open in Morz");
  assert.equal(translate("zh", "ribbon.open"), "在 Morz 中打开");
  assert.equal(
    translate("en", "menu.exportAgain", { format: "PDF" }),
    "Export again with Morz (PDF)",
  );
  assert.equal(
    translate("zh", "menu.exportAgain", { format: "PDF" }),
    "用 Morz 再次导出（PDF）",
  );
  assert.equal(
    translate("en", "notice.notMarkdown", { name: "a.canvas" }),
    "Open in Morz: “a.canvas” is not a Markdown note.",
  );
  assert.equal(
    translate("zh", "notice.notMarkdown", { name: "a.canvas" }),
    "Open in Morz：“a.canvas”不是 Markdown 笔记。",
  );
  assert.equal(
    translate("en", "menu.exportAgain", {}),
    "Export again with Morz ({format})",
  );
});
