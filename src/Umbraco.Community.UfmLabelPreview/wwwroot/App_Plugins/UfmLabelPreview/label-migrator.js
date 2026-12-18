// Pure: detect AngularJS {{ }} block labels and rewrite each span to UFM; surrounding text is untouched.

import { componentForEditor, propertyToken } from "./label-toolbar.js";

const RICH_TEXT_SCHEMA = new Set(["Umbraco.RichText", "Umbraco.TinyMCE"]);
const RICH_TEXT_UI = new Set(["Umb.PropertyEditorUi.Tiptap", "Umb.PropertyEditorUi.TinyMCE"]);
const isRichText = (p) => RICH_TEXT_SCHEMA.has(p?.editorAlias) || RICH_TEXT_UI.has(p?.editorUiAlias);

const SIMPLE_ALIAS = /^[A-Za-z_]\w*$/;
const SETTINGS_DOT = /^\$settings\s*\.\s*([A-Za-z_]\w*)$/;
const LINK_NAME = /^([A-Za-z_]\w*)\s*\[\s*0\s*\]\s*(?:\.\s*name|\[\s*['"]name['"]\s*\])$/i;
const LINK_NODE_NAME = /^([A-Za-z_]\w*)\s*\[\s*0\s*\]\s*(?:\.\s*nodeName|\[\s*['"]nodeName['"]\s*\])$/i;
const LINK_URL = /^([A-Za-z_]\w*)\s*\[\s*0\s*\]\s*(?:\.\s*url|\[\s*['"]url['"]\s*\])$/i;

/** Angular filter alias → UFM filter / special handling. */
const FILTER_MAP = {
  ncRichText: { kind: "filter", alias: "stripHtml" },
  "strip-html": { kind: "filter", alias: "stripHtml" },
  stripHtml: { kind: "filter", alias: "stripHtml" },
  ncNodeName: { kind: "lookup", prefer: "umbContentName" },
  ncMediaName: { kind: "lookup", prefer: "umbContentName" },
  lowercase: { kind: "filter", alias: "lowercase" },
  uppercase: { kind: "filter", alias: "uppercase" },
  "title-case": { kind: "filter", alias: "titleCase" },
  titleCase: { kind: "filter", alias: "titleCase" },
};

/**
 * Find Angular `{{ … }}` interpolations. String literals are respected so `}}` inside quotes does not end the span.
 * @returns {Array<{ start: number, end: number, raw: string, expression: string }>}
 */
export function findAngularInterpolations(text) {
  const results = [];
  if (typeof text !== "string" || !text) return results;

  let i = 0;
  while (i < text.length - 1) {
    if (text[i] !== "{" || text[i + 1] !== "{") {
      i++;
      continue;
    }

    const start = i;
    i += 2;
    const exprStart = i;
    let quote = null;
    let end = -1;

    while (i < text.length) {
      const c = text[i];
      if (quote) {
        if (c === "\\" && i + 1 < text.length && quote !== "`") {
          i += 2;
          continue;
        }
        if (c === quote) quote = null;
        i++;
        continue;
      }
      if (c === "'" || c === '"' || c === "`") {
        quote = c;
        i++;
        continue;
      }
      if (c === "}" && text[i + 1] === "}") {
        end = i;
        break;
      }
      i++;
    }

    if (end === -1) break;

    const expression = text.slice(exprStart, end);
    if (expression.trim()) {
      results.push({ start, end: end + 2, raw: text.slice(start, end + 2), expression });
    }
    i = end + 2;
  }

  return results;
}

/** True when the label still has at least one non-empty Angular `{{ … }}` interpolation. */
export function isLegacyAngularLabel(text) {
  return findAngularInterpolations(text).length > 0;
}

/**
 * Split an Angular expression into a base and `|` filters, without treating `||` as a filter pipe.
 * @returns {{ base: string, filters: Array<{ name: string, args: string[] }>, ok: boolean }}
 */
function parsePipes(expression) {
  const filters = [];
  let base = "";
  let current = "";
  let quote = null;

  for (let i = 0; i < expression.length; i++) {
    const c = expression[i];
    if (quote) {
      current += c;
      if (c === "\\" && i + 1 < expression.length && quote !== "`") {
        current += expression[++i];
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      quote = c;
      current += c;
      continue;
    }
    if (c === "|" && expression[i + 1] === "|") {
      current += "||";
      i++;
      continue;
    }
    if (c === "|") {
      if (!base) {
        base = current;
        current = "";
      } else {
        filters.push(parseFilter(current));
        current = "";
      }
      continue;
    }
    current += c;
  }

  if (!base) base = current;
  else filters.push(parseFilter(current));

  if (filters.some((f) => !f.name)) return { base: expression.trim(), filters: [], ok: false };
  return { base: base.trim(), filters, ok: true };
}

function parseFilter(text) {
  const parts = text.split(":").map((p) => p.trim());
  const [name, ...args] = parts;
  return { name: name || "", args };
}

function mapFilter(filter) {
  if (filter.name === "truncate") {
    // Angular: truncate:wordwise:maxLength — UFM truncate takes (value, length).
    const length = filter.args.length >= 2 ? filter.args[1] : filter.args[0];
    if (length === undefined || length === "") return null;
    return { kind: "truncate", length };
  }
  return FILTER_MAP[filter.name] ?? null;
}

function propByAlias(list, alias) {
  return (list ?? []).find((p) => p?.alias === alias);
}

function withStripHtml(token) {
  return `${token.slice(0, -1)} | stripHtml}`;
}

function simpleContentToken(alias, { content = [], components = [] } = {}) {
  const prop = propByAlias(content, alias);
  const component = prop ? componentForEditor(prop.editorAlias, prop.editorUiAlias, components) : "umbValue";
  let token = propertyToken(component, alias, components);
  if (component === "umbValue" && prop && isRichText(prop)) token = withStripHtml(token);
  return token;
}

/** Light cleanup: `x == 1` / `x == '1'` → truthy `x` (common Angular true/false / checkbox pattern). */
function cleanupExpression(text) {
  // `$` is not a word char (no leading `\b`). Trailing `\b` only after bare `1`/`true` — not after quotes.
  return text.replace(/(\$[A-Za-z_][\w.$]*|[A-Za-z_][\w.$]*)\s*==\s*(?:1\b|'1'|"1"|true\b)/g, "$1");
}

function isComplexBase(base) {
  if (SETTINGS_DOT.test(base) || SIMPLE_ALIAS.test(base) || base === "$index") return false;
  return /[?&|!<>=()[\]+]|\|\||&&|===|!==|==|!=/.test(base);
}

/**
 * Convert one Angular interpolation body (no braces) to a UFM snippet.
 * @returns {{ ok: true, text: string } | { ok: false, reason: string }}
 */
export function convertAngularExpression(expression, ctx = {}) {
  const trimmed = expression.trim();
  if (!trimmed) return { ok: false, reason: "empty" };

  if (trimmed === "$index") return { ok: true, text: "${ $index+1 }" };
  if (trimmed === "$contentTypeName" || trimmed.startsWith("$layout")) {
    return { ok: false, reason: "no UFM equivalent" };
  }

  const linkName = trimmed.match(LINK_NAME) || trimmed.match(LINK_NODE_NAME);
  if (linkName) {
    const components = ctx.components ?? [];
    const hasLink = components.some((c) => (typeof c === "string" ? c : c?.alias) === "umbLink");
    return { ok: true, text: hasLink ? propertyToken("umbLink", linkName[1], components) : `{umbLink: ${linkName[1]}}` };
  }
  if (LINK_URL.test(trimmed)) return { ok: false, reason: "no built-in UFM for link URL" };

  const parsed = parsePipes(trimmed);
  if (!parsed.ok) return { ok: false, reason: "could not parse filters" };

  const { base, filters } = parsed;
  if (filters.length) return convertWithFilters(base, filters, ctx);

  const settings = base.match(SETTINGS_DOT);
  if (settings) return { ok: true, text: propertyToken("umbValue", `$settings.${settings[1]}`, ctx.components) };
  if (SIMPLE_ALIAS.test(base)) return { ok: true, text: simpleContentToken(base, ctx) };
  if (isComplexBase(base) || base.includes("$settings") || base.includes("$index")) {
    return { ok: true, text: `\${ ${cleanupExpression(base)} }` };
  }
  return { ok: false, reason: "unsupported expression" };
}

function convertWithFilters(base, filters, ctx) {
  const mapped = filters.map((f) => ({ raw: f, mapped: mapFilter(f) }));
  if (mapped.some((m) => !m.mapped)) {
    const unknown = mapped.find((m) => !m.mapped)?.raw?.name;
    return { ok: false, reason: `unknown filter "${unknown}"` };
  }

  const lookups = mapped.filter((m) => m.mapped.kind === "lookup");
  const others = mapped.filter((m) => m.mapped.kind !== "lookup");

  if (lookups.length) {
    if (lookups.length > 1 || others.length || !SIMPLE_ALIAS.test(base)) {
      return { ok: false, reason: "lookup filter needs manual review" };
    }
    const prefer = lookups[0].mapped.prefer;
    const prop = propByAlias(ctx.content, base);
    const component = prop ? componentForEditor(prop.editorAlias, prop.editorUiAlias, ctx.components) : prefer;
    const use = component === "umbValue" ? prefer : component;
    return { ok: true, text: propertyToken(use, base, ctx.components) };
  }

  const settings = base.match(SETTINGS_DOT);
  const isSettings = Boolean(settings);
  const isSimple = SIMPLE_ALIAS.test(base) || isSettings;
  if (!isSimple) return { ok: false, reason: "filters on a complex expression need manual review" };

  const aliasPath = isSettings ? `$settings.${settings[1]}` : base;
  const filterFns = [];
  let truncateLen;

  for (const { mapped: m } of others) {
    if (m.kind === "truncate") truncateLen = m.length;
    else if (m.kind === "filter") filterFns.push(m.alias);
  }

  // Plain content + only stripHtml → component form matching Insert field.
  if (!isSettings && filterFns.length === 1 && filterFns[0] === "stripHtml" && truncateLen === undefined) {
    const prop = propByAlias(ctx.content, base);
    const component = prop ? componentForEditor(prop.editorAlias, prop.editorUiAlias, ctx.components) : "umbValue";
    if (component === "umbValue") {
      return { ok: true, text: withStripHtml(propertyToken("umbValue", base, ctx.components)) };
    }
  }

  // Expression form: nest filter functions, truncate outermost.
  let inner = aliasPath;
  for (const name of filterFns) inner = `${name}(${inner})`;
  if (truncateLen !== undefined) inner = `truncate(${inner}, ${truncateLen})`;
  return { ok: true, text: `\${ ${inner} }` };
}

/**
 * Surgically replace each `{{ … }}` with UFM. Non-interpolation text is unchanged.
 * @param {string} label
 * @param {{ content?: Array<{ alias: string, editorAlias?: string, editorUiAlias?: string }>, settings?: Array|null, components?: Array<{ alias: string, marker?: string }> }} [options]
 * @returns {{ label: string, changed: boolean, notes: string[] }}
 */
export function migrateAngularLabel(label, { content = [], settings = null, components = [] } = {}) {
  const source = typeof label === "string" ? label : "";
  const spans = findAngularInterpolations(source);
  if (!spans.length) return { label: source, changed: false, notes: [] };

  const ctx = { content, settings, components };
  const notes = [];
  let out = source;

  for (let i = spans.length - 1; i >= 0; i--) {
    const span = spans[i];
    const result = convertAngularExpression(span.expression, ctx);
    if (!result.ok) {
      notes.unshift(`${span.raw} — left for manual review${result.reason ? ` (${result.reason})` : ""}.`);
      continue;
    }
    out = out.slice(0, span.start) + result.text + out.slice(span.end);
  }

  return { label: out, changed: out !== source, notes };
}
