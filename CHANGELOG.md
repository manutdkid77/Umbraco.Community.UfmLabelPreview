# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Migrate to UFM** button on the Label preview tab when the block label still uses AngularJS
  `{{ … }}` syntax (Umbraco 13 and earlier). It rewrites only those interpolations to UFM, leaves all
  surrounding text alone, saves through the normal Label field, and notes anything that needs a manual
  look. The button hides once the label no longer contains `{{ }}`.

## [1.1.0]

### Added

- **Insert field** button in the Label field on the Label preview tab. It lists the block's content properties, its
  `$settings` properties and `$index` (not on Block Single), each with the token that renders it, and links to the
  Umbraco docs. Click a field to insert its token at the cursor, or at the end if you haven't clicked in the field;
  spaces are added where it would touch other text, and Ctrl+Z undoes it. The copy icon copies the token instead.
- Each field gets the right token for its editor: `{=title}` for plain values, `{=body | stripHtml}` for rich text
  (`umbValue` renders nothing for it), `{umbContentName: alias}` for content, media and tree pickers,
  `{umbMemberName: alias}` for member pickers, `{umbLink: alias}` for URL pickers, `{umbElementName: alias}` for
  element pickers (Umbraco 18+) and `{umbFormName: alias}` for form pickers when Umbraco Forms is installed.
  `$settings` values are inserted as `${ $settings.alias }`.

### Changed

- The Label preview tab's first box is now titled **Block appearance**, like the Settings tab, instead of repeating
  "Label".
- Mock values rows show the data type name (for example "Textstring") instead of the property editor UI alias.
- Mock values layout: the Filled / Empty / Cleared / Long buttons no longer overlap the value box, and every row is
  vertically centred.

### Fixed

- A label with an unclosed `$settings["` key followed by many backslashes, such as `${ $settings["\a\a\a\a }`, no
  longer freezes the Label preview tab.

### Known

- No mock for the Umbraco Forms form picker yet; a Forms picker property is still shown as unsupported. The
  `umbFormName` token is offered for any editor whose alias contains "FormPicker", and hasn't been checked against a
  site with Forms installed.

## [1.0.0]

First release. One package supports Umbraco 17, 18 and 19.

### Added

- **Label preview** tab on Block List, Block Grid, Block RTE and Block Single block type workspaces: the block's
  Label field, a live UFM preview rendered with mock data, and notes for anything that can't be previewed.
- Mock values panel: switch each referenced property (including `$settings.*`) between Filled, Empty, Cleared (text
  editors only) and Long, edit sample values, set `$index`, and inspect the mock object.
- Mock for the Element Picker editor (`Umbraco.ElementPicker`, Umbraco 18+); `umbElementName` stays a placeholder.
- `umbFormName` (Umbraco Forms) is shown as a placeholder instead of a custom-component note.
- Note when a label uses a deprecated kebab-case filter (`strip-html`, `title-case`, `word-limit`), either as a
  component filter (still works until Umbraco 20) or inside `${ }` (not a filter there).
- NuGet dependency range `[17.0.0, 20.0.0)`.
