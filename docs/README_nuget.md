# UFM Label Preview for Umbraco

See how a block's label will render while you're still configuring it.

This package adds a **Label preview** tab to the block type editor (Block List, Block Grid, Block RTE and Block Single)
in Umbraco 17, 18 and 19. The tab shows the Label field, a live preview rendered by Umbraco's own UFM renderer using **mock
data**, and switches to set each referenced property to **Filled**, **Empty**, **Cleared** or **Long**.

![UFM Label Preview: open a block type, open Label preview, write a label and switch mock values](https://raw.githubusercontent.com/manutdkid77/Umbraco.Community.UfmLabelPreview/main/docs/screenshots/walkthrough.gif)

![The Label preview tab: label field, rendered preview and mock value overrides](https://raw.githubusercontent.com/manutdkid77/Umbraco.Community.UfmLabelPreview/main/docs/screenshots/label-preview.png)

- Mock values have the same shape each property editor stores (rich text `{ markup }`, pickers, dates and so on).
- `$settings` and `$index` work, mirroring core.
- **Insert field** lists the block's fields with the token each one needs; click one to insert it at the cursor.
- Lookups of real content and custom UFM components from other packages are shown as placeholders and are not resolved.
- It runs only in the backoffice, makes no content lookups, sends no telemetry and doesn't change how labels are saved
  or rendered.

## Installation

```bash
dotnet add package Umbraco.Community.UfmLabelPreview
```

Restart the site, open a block type and choose the **Label preview** tab.

Supports Umbraco 17, 18 and 19 from one package with no C# code (tested on 17.8 to 17.9, 18.2 to 18.4 and 19.0).

### Development only (optional)

To keep it out of Release builds and published output:

```xml
<PackageReference Include="Umbraco.Community.UfmLabelPreview" Version="1.1.0"
                  Condition="'$(Configuration)' == 'Debug'" />
```

Umbraco Cloud and most CI pipelines build in Release, so with this condition the Label preview tab won't be there
either. If you want it on a Cloud environment, leave the condition off.
