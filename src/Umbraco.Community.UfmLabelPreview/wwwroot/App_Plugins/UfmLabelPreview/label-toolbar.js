// Pure: the Insert field menu's fields and the text edit that inserts one; no imports so it runs under node --test.

// A selection is { text, start, end }; every helper returns a new one with the caret/selection to restore.

const IDENTIFIER = /^[A-Za-z_][\w]*$/;

const clamp = (n, min, max) => Math.min(Math.max(n, min), max);

function normalize({ text = "", start = 0, end = start } = {}) {
  const s = clamp(Math.min(start, end), 0, text.length);
  const e = clamp(Math.max(start, end), 0, text.length);
  return { text, start: s, end: e };
}

/** Replaces the selection with `snippet`, then selects `snippet.slice(selectFrom, selectTo)` or puts the caret after it. */
export function insertSnippet(sel, snippet, { selectFrom, selectTo } = {}) {
  const { text, start, end } = normalize(sel);
  const next = text.slice(0, start) + snippet + text.slice(end);
  if (Number.isInteger(selectFrom)) {
    const to = Number.isInteger(selectTo) ? selectTo : selectFrom;
    return { text: next, start: start + selectFrom, end: start + to };
  }
  return { text: next, start: start + snippet.length, end: start + snippet.length };
}

/**
 * The component token or `${ }` expression at `pos`, from a `scanLabel` result (so escapes and code spans match the scanner).
 * A caret just before `{` or just after `}` counts as on the token.
 * @returns {{ kind: "component" | "expression", start: number, end: number, raw: string, token: object } | null}
 */
export function findTokenAt(scan, pos) {
  const ranges = [
    ...(scan?.componentTokens ?? []).map((t) => ({ kind: "component", start: t.index, end: t.index + t.raw.length, raw: t.raw, token: t })),
    ...(scan?.expressions ?? []).map((t) => ({ kind: "expression", start: t.index, end: t.index + t.raw.length, raw: t.raw, token: t })),
  ];
  return ranges.find((r) => r.start < pos && pos < r.end) ?? ranges.find((r) => r.start <= pos && pos <= r.end) ?? null;
}

/** Inserts a field's token at the selection, with spaces so it doesn't touch the text on either side; the caret ends after the token. */
export function insertToken(sel, token) {
  const s = normalize(sel);
  const touches = (c) => c !== undefined && !/\s/.test(c);
  const lead = touches(s.text[s.start - 1]) ? " " : "";
  const trail = touches(s.text[s.end]) ? " " : "";
  const after = lead.length + token.length;
  return insertSnippet(s, lead + token + trail, { selectFrom: after, selectTo: after });
}

/** Strictly inside a token, inserting would break it, so move the caret to just after the token. */
export function caretOutside(sel, found) {
  const s = normalize(sel);
  if (!found || s.start !== s.end || !(found.start < s.start && s.start < found.end)) return s;
  return { ...s, start: found.end, end: found.end };
}

// Editors whose label component looks the value up by key (see core's packages/ufm/components).
const LOOKUP_BY_SCHEMA = {
  "Umbraco.ContentPicker": "umbContentName",
  "Umbraco.MultiNodeTreePicker": "umbContentName",
  "Umbraco.MemberPicker": "umbMemberName",
  "Umbraco.ElementPicker": "umbElementName",
  "Umbraco.MultiUrlPicker": "umbLink",
  "Umbraco.MediaPicker3": "umbContentName", // umbContentName also looks up media names
  "UmbracoForms.FormPicker": "umbFormName", // not verified: no test site has Umbraco Forms
};
const LOOKUP_BY_UI = {
  "Umb.PropertyEditorUi.DocumentPicker": "umbContentName",
  "Umb.PropertyEditorUi.ContentPicker": "umbContentName",
  "Umb.PropertyEditorUi.MemberPicker": "umbMemberName",
  "Umb.PropertyEditorUi.ElementPicker": "umbElementName",
  "Umb.PropertyEditorUi.MultiUrlPicker": "umbLink",
  "Umb.PropertyEditorUi.MediaPicker": "umbContentName",
};

const componentAliases = (components) => new Set((components ?? []).map((c) => (typeof c === "string" ? c : c?.alias)).filter(Boolean));

/** The component that renders a property of this editor, or `umbValue` when it has none or it isn't registered. */
export function componentForEditor(editorAlias, editorUiAlias, availableComponents) {
  // Forms' picker aliases aren't in the docs, so match any "FormPicker" editor.
  const forms = /FormPicker/i.test(`${editorAlias ?? ""} ${editorUiAlias ?? ""}`) ? "umbFormName" : undefined;
  const lookup = LOOKUP_BY_SCHEMA[editorAlias] ?? LOOKUP_BY_UI[editorUiAlias] ?? forms;
  return lookup && componentAliases(availableComponents).has(lookup) ? lookup : "umbValue";
}

/** The token to insert for a property: `{=alias}`, `{umbContentName: alias}`, `${ $settings.alias }` or `${ $index }`. */
export function propertyToken(componentAlias, propertyAlias, components) {
  if (propertyAlias === "$index") return "${ $index }";
  if (propertyAlias.startsWith("$settings.")) return `\${ ${propertyAlias} }`; // $settings only resolves inside ${ }
  const registered = (components ?? []).filter((c) => c && typeof c === "object");
  const component = registered.find((c) => c.alias === componentAlias) ? componentAlias : "umbValue";
  const marker = registered.find((c) => c.alias === component)?.marker;
  return marker ? `{${marker}${propertyAlias}}` : `{${component}: ${propertyAlias}}`;
}

const IDENT = (p) => IDENTIFIER.test(p?.alias ?? "");

// umbValue renders nothing for rich text, so its token strips the HTML.
const RICH_TEXT_SCHEMA = new Set(["Umbraco.RichText", "Umbraco.TinyMCE"]);
const RICH_TEXT_UI = new Set(["Umb.PropertyEditorUi.Tiptap", "Umb.PropertyEditorUi.TinyMCE"]);
const isRichText = (p) => RICH_TEXT_SCHEMA.has(p.editorAlias) || RICH_TEXT_UI.has(p.editorUiAlias);

const withStripHtml = (token, strip) => (strip ? `${token.slice(0, -1)} | stripHtml}` : token);

/**
 * The block's fields for the Insert field menu, each with the token that renders it.
 * @param {{ content?: Array<{ alias: string, name?: string, editorAlias?: string, editorUiAlias?: string }>, settings?: Array<{ alias: string, name?: string, editorAlias?: string, editorUiAlias?: string }> | null, includeIndex?: boolean, components?: Array<{ alias: string, marker?: string }> }} args
 * @returns {Array<{ group: "content" | "settings" | "index", alias: string, name: string, editor: string, token: string }>}
 */
export function fieldItems({ content = [], settings = null, includeIndex = true, components = [] } = {}) {
  const item = (group, p, alias, component) => ({
    group,
    alias,
    name: p.name || p.alias,
    editor: p.dataTypeName || p.editorUiAlias || p.editorAlias || "",
    token: withStripHtml(propertyToken(component, alias, components), group === "content" && component === "umbValue" && isRichText(p)),
  });
  return [
    ...content.filter(IDENT).map((p) => item("content", p, p.alias, componentForEditor(p.editorAlias, p.editorUiAlias, components))),
    ...(settings ?? []).filter(IDENT).map((p) => {
      const field = item("settings", p, `$settings.${p.alias}`, "umbValue");
      return isRichText(p) ? { ...field, token: `\${ stripHtml($settings.${p.alias}) }` } : field;
    }),
    ...(includeIndex ? [{ group: "index", alias: "$index", name: "Block index", editor: "", token: propertyToken("umbValue", "$index", components) }] : []),
  ];
}