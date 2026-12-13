import { test } from "node:test";
import assert from "node:assert/strict";
import { scanLabel } from "../src/Umbraco.Community.UfmLabelPreview/wwwroot/App_Plugins/UfmLabelPreview/label-scanner.js";
import {
  insertSnippet,
  findTokenAt,
  caretOutside,
  componentForEditor,
  propertyToken,
  fieldItems,
  insertToken,
} from "../src/Umbraco.Community.UfmLabelPreview/wwwroot/App_Plugins/UfmLabelPreview/label-toolbar.js";

const components = [
  { alias: "umbValue", marker: "=" },
  { alias: "umbLocalize", marker: "#" },
  { alias: "umbContentName" },
  { alias: "umbLink" },
  { alias: "umbMemberName" },
];
const scan = (text) => scanLabel(text, { components, filterAliases: [] });
const at = (text, pos) => findTokenAt(scan(text), pos);

// "a [b] c" style helper: selection of `part` within `text`.
const sel = (text, part, from = 0) => {
  const start = text.indexOf(part, from);
  return { text, start, end: start + part.length };
};
const selected = (r) => r.text.slice(r.start, r.end);

test("insertSnippet replaces the selection and selects a placeholder", () => {
  const r = insertSnippet(sel("a XX b", "XX"), "${ x || 'Untitled' }", { selectFrom: 9, selectTo: 17 });
  assert.equal(r.text, "a ${ x || 'Untitled' } b");
  assert.equal(selected(r), "Untitled");
  const c = insertSnippet({ text: "ab", start: 1, end: 1 }, "{=x}");
  assert.equal(c.text, "a{=x}b");
  assert.deepEqual([c.start, c.end], [5, 5]);
});

test("findTokenAt: inside, on the braces and outside a token", () => {
  const text = "Hi {=title} there";
  assert.equal(at(text, 6).kind, "component");
  assert.equal(at(text, 6).raw, "{=title}");
  assert.equal(at(text, 3).raw, "{=title}"); // just before "{"
  assert.equal(at(text, 11).raw, "{=title}"); // just after "}"
  assert.equal(at(text, 1), null);
  assert.equal(at(text, 14), null);
});

test("findTokenAt: escaped braces and code spans aren't tokens", () => {
  assert.equal(at("\\{=title}", 4), null);
  assert.equal(at("`{=title}`", 4), null);
});

test("findTokenAt: expressions with nested braces", () => {
  const text = "${ fn({ a: 1 }) } {=b}";
  const found = at(text, 8);
  assert.equal(found.kind, "expression");
  assert.equal(found.raw, "${ fn({ a: 1 }) }");
  assert.equal(at(text, 20).kind, "component");
});

test("findTokenAt prefers the token the caret is strictly inside", () => {
  assert.equal(at("{=a}{=b}", 4).raw, "{=a}"); // boundary: first match
  assert.equal(at("{=a}{=b}", 5).raw, "{=b}");
});

test("caretOutside moves a caret inside a token to after it", () => {
  const text = "Hi {=title}!";
  const s = { text, start: 6, end: 6 };
  assert.deepEqual(caretOutside(s, at(text, 6)), { text, start: 11, end: 11 });
  const edge = { text, start: 11, end: 11 };
  assert.deepEqual(caretOutside(edge, at(text, 11)), edge);
});




test("componentForEditor maps lookup editors", () => {
  const all = [...components, { alias: "umbElementName" }, { alias: "umbFormName" }];
  assert.equal(componentForEditor("Umbraco.ContentPicker", "Umb.PropertyEditorUi.DocumentPicker", all), "umbContentName");
  assert.equal(componentForEditor("Umbraco.MultiNodeTreePicker", "Umb.PropertyEditorUi.ContentPicker", all), "umbContentName");
  assert.equal(componentForEditor("Umbraco.MemberPicker", "Umb.PropertyEditorUi.MemberPicker", all), "umbMemberName");
  assert.equal(componentForEditor("Umbraco.ElementPicker", "Umb.PropertyEditorUi.ElementPicker", all), "umbElementName");
  assert.equal(componentForEditor("Umbraco.MultiUrlPicker", "Umb.PropertyEditorUi.MultiUrlPicker", all), "umbLink");
  assert.equal(componentForEditor("UmbracoForms.FormPicker", undefined, all), "umbFormName");
  assert.equal(componentForEditor("Umbraco.TextBox", "Umb.PropertyEditorUi.TextBox", all), "umbValue");
  assert.equal(componentForEditor(undefined, "Umb.PropertyEditorUi.MemberPicker", all), "umbMemberName");
});

test("componentForEditor falls back to umbValue when the component isn't registered", () => {
  // Umbraco 17 has no umbElementName; no Forms means no umbFormName.
  assert.equal(componentForEditor("Umbraco.ElementPicker", "Umb.PropertyEditorUi.ElementPicker", components), "umbValue");
  assert.equal(componentForEditor("UmbracoForms.FormPicker", undefined, components), "umbValue");
  assert.equal(componentForEditor("Umbraco.MemberPicker", undefined, ["umbValue", "umbMemberName"]), "umbMemberName");
});

test("propertyToken: marker, no marker, $index and $settings", () => {
  assert.equal(propertyToken("umbValue", "title", components), "{=title}");
  assert.equal(propertyToken("umbContentName", "link", components), "{umbContentName: link}");
  assert.equal(propertyToken("umbValue", "title", [{ alias: "umbValue" }]), "{umbValue: title}");
  assert.equal(propertyToken("umbElementName", "el", components), "{=el}"); // not registered
  assert.equal(propertyToken("umbValue", "$index", components), "${ $index }");
  assert.equal(propertyToken("umbValue", "$settings.theme", components), "${ $settings.theme }");
});






const fields = [
  { alias: "title", name: "Title", editorAlias: "Umbraco.TextBox", editorUiAlias: "Umb.PropertyEditorUi.TextBox" },
  { alias: "author", name: "Author", editorAlias: "Umbraco.MemberPicker" },
  { alias: "page", name: "Page", editorAlias: "Umbraco.ContentPicker" },
  { alias: "el", name: "Element", editorAlias: "Umbraco.ElementPicker" },
  { alias: "bad-alias", name: "Skipped" },
];

test("fieldItems lists content, settings and $index with the right tokens", () => {
  const items = fieldItems({
    content: fields,
    settings: [{ alias: "theme", name: "Theme", editorAlias: "Umbraco.DropDown.Flexible" }],
    includeIndex: true,
    components,
  });
  assert.deepEqual(
    items.map((i) => [i.group, i.token]),
    [
      ["content", "{=title}"],
      ["content", "{umbMemberName: author}"],
      ["content", "{umbContentName: page}"],
      ["content", "{=el}"], // Umbraco 17: no umbElementName
      ["settings", "${ $settings.theme }"],
      ["index", "${ $index }"],
    ],
  );
  assert.equal(items[0].name, "Title");
  assert.equal(items[0].editor, "Umb.PropertyEditorUi.TextBox");
});

test("fieldItems uses umbElementName where it's registered", () => {
  const items = fieldItems({ content: fields, components: [...components, { alias: "umbElementName" }] });
  assert.equal(items.find((i) => i.alias === "el").token, "{umbElementName: el}");
});

test("fieldItems leaves out $index for Block Single and settings when there's no settings type", () => {
  const items = fieldItems({ content: fields.slice(0, 1), settings: null, includeIndex: false, components });
  assert.deepEqual(items.map((i) => i.alias), ["title"]);
});

test("componentForEditor matches any FormPicker editor to umbFormName", () => {
  assert.equal(componentForEditor("Some.FormPicker", undefined, ["umbFormName"]), "umbFormName");
  assert.equal(componentForEditor(undefined, "Forms.PropertyEditorUi.FormPicker", ["umbFormName"]), "umbFormName");
});
test("fieldItems: rich text strips HTML and media pickers look up the name", () => {
  const items = fieldItems({
    content: [
      { alias: "body", editorAlias: "Umbraco.RichText" },
      { alias: "image", editorAlias: "Umbraco.MediaPicker3" },
    ],
    settings: [{ alias: "intro", editorAlias: "Umbraco.RichText" }],
    includeIndex: false,
    components,
  });
  assert.deepEqual(
    items.map((i) => i.token),
    ["{=body | stripHtml}", "{umbContentName: image}", "${ stripHtml($settings.intro) }"],
  );
});
test("insertToken adds spaces only where the token would touch other text", () => {
  assert.equal(insertToken({ text: "{=title}", start: 8, end: 8 }, "{=body}").text, "{=title} {=body}");
  assert.equal(insertToken({ text: "{=title} ", start: 9, end: 9 }, "{=body}").text, "{=title} {=body}");
  assert.equal(insertToken({ text: "", start: 0, end: 0 }, "{=body}").text, "{=body}");
  const r = insertToken({ text: "a b", start: 1, end: 1 }, "{=x}");
  assert.equal(r.text, "a {=x} b");
  assert.deepEqual([r.start, r.end], [6, 6]);
  // Before existing text: a space after, caret right after the token.
  const s = insertToken({ text: "{=title}", start: 0, end: 0 }, "{=link}");
  assert.equal(s.text, "{=link} {=title}");
  assert.deepEqual([s.start, s.end], [7, 7]);
  // Between two tokens with no gap: spaces on both sides.
  assert.equal(insertToken({ text: "{=a}{=b}", start: 4, end: 4 }, "{=x}").text, "{=a} {=x} {=b}");
});

test("fieldItems shows the data type name when there is one", () => {
  const [item] = fieldItems({ content: [{ alias: "title", editorUiAlias: "Umb.PropertyEditorUi.TextBox", dataTypeName: "Textstring" }], components });
  assert.equal(item.editor, "Textstring");
});