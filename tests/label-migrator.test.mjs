import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isLegacyAngularLabel,
  findAngularInterpolations,
  convertAngularExpression,
  migrateAngularLabel,
} from "../src/Umbraco.Community.UfmLabelPreview/wwwroot/App_Plugins/UfmLabelPreview/label-migrator.js";

const components = [
  { alias: "umbValue", marker: "=" },
  { alias: "umbContentName" },
  { alias: "umbLink" },
  { alias: "umbMemberName" },
];

const migrate = (label, extra = {}) => migrateAngularLabel(label, { components, ...extra });

test("isLegacyAngularLabel detects {{ }} and ignores UFM", () => {
  assert.equal(isLegacyAngularLabel("{{title}}"), true);
  assert.equal(isLegacyAngularLabel("Hi {{ title }} there"), true);
  assert.equal(isLegacyAngularLabel("{=title}"), false);
  assert.equal(isLegacyAngularLabel("${ title }"), false);
  assert.equal(isLegacyAngularLabel("{umbContentName: picker}"), false);
  assert.equal(isLegacyAngularLabel(""), false);
  assert.equal(isLegacyAngularLabel("{{}}"), false);
});

test("findAngularInterpolations respects string literals", () => {
  const spans = findAngularInterpolations(`{{ x ? '}}' : y }}`);
  assert.equal(spans.length, 1);
  assert.equal(spans[0].expression.trim(), `x ? '}}' : y`);
});

test("simple property becomes {=alias}", () => {
  assert.equal(convertAngularExpression("title", { components }).text, "{=title}");
  assert.equal(migrate("{{ title }}").label, "{=title}");
});

test("rich text plain alias gets stripHtml when schema says so", () => {
  const content = [{ alias: "body", editorAlias: "Umbraco.RichText" }];
  assert.equal(migrate("{{ body }}", { content }).label, "{=body | stripHtml}");
});

test("$settings and $index", () => {
  assert.equal(migrate("{{ $settings.theme }}").label, "${ $settings.theme }");
  assert.equal(migrate("{{$index}}").label, "${ $index+1 }");
});

test("ncRichText and truncate", () => {
  assert.equal(migrate("{{ body | ncRichText }}").label, "{=body | stripHtml}");
  assert.equal(migrate("{{ body | ncRichText | truncate:true:150 }}").label, "${ truncate(stripHtml(body), 150) }");
});

test("ncNodeName becomes umbContentName", () => {
  assert.equal(migrate("{{ picker | ncNodeName }}").label, "{umbContentName: picker}");
});

test("Link[0].name becomes umbLink; url left for review", () => {
  assert.equal(migrate(`{{ Link[0]["name"] }}`).label, "{umbLink: Link}");
  const url = migrate(`{{ Link[0]["url"] }}`);
  assert.equal(url.label, `{{ Link[0]["url"] }}`);
  assert.equal(url.changed, false);
  assert.match(url.notes[0], /manual review/);
});

test("ternary and == '1' cleanup wrap in ${ }", () => {
  const r = migrate("{{ $settings.hideThisModule == '1' ? 'hidden' : '' }}");
  assert.equal(r.label, "${ $settings.hideThisModule ? 'hidden' : '' }");
});

test("unknown filter left unchanged with a note; others still convert", () => {
  const r = migrate("A {{title}} B {{ body | myCustom }} C");
  assert.equal(r.label, "A {=title} B {{ body | myCustom }} C");
  assert.equal(r.changed, true);
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /myCustom/);
});

test("preserves surrounding text, emoji and unicode (regression fixture)", () => {
  const input =
    "Two {{$index}} -{{$index}} -Column Module With Image / Video On Right Side - {{title}} {{ $settings.hideThisModule == '1' ? ' - 🚫 𝗛𝗶𝗱𝗱𝗲𝗻' : '' }}";
  const { label, changed, notes } = migrate(input);

  assert.equal(changed, true);
  assert.equal(notes.length, 0);
  assert.equal(
    label,
    "Two ${ $index+1 } -${ $index+1 } -Column Module With Image / Video On Right Side - {=title} ${ $settings.hideThisModule ? ' - 🚫 𝗛𝗶𝗱𝗱𝗲𝗻' : '' }",
  );

  // Fixed segments must survive byte-for-byte around the converted spans.
  assert.ok(label.startsWith("Two "));
  assert.ok(label.includes(" -"));
  assert.ok(label.includes(" -Column Module With Image / Video On Right Side - "));
  assert.ok(label.includes("🚫"));
  assert.ok(label.includes("𝗛𝗶𝗱𝗱𝗲𝗻"));
});

test("picker schema picks umbContentName for a plain alias", () => {
  const content = [{ alias: "picker", editorAlias: "Umbraco.MultiNodeTreePicker" }];
  assert.equal(migrate("{{ picker }}", { content }).label, "{umbContentName: picker}");
});

test("$contentTypeName is left for manual review", () => {
  const r = migrate("{{ $contentTypeName }}");
  assert.equal(r.changed, false);
  assert.match(r.notes[0], /manual review/);
});
