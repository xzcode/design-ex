# Automation protocol (M12)

EX Design 0.13.0-alpha.1 implements a data-only automation workbench.
Document schema remains 11. Plans, plugin manifests, grants and previews
are not executable code and are not stored in EXDESIGN archives.

## User workflow

1. Open **File > Automation**.
2. Load the built-in example, paste a JSON plan, or import a JSON file.
3. Select **Preview & review**. The independent editor runs the plan against
   the active page. Review the rendered preview, exact change counts,
   affected object names, document rename, and removed game/prototype references.
4. Grant each requested permission for this execution. Apply publishes
   the exact reviewed snapshot as one undoable history entry. Close/cancel
   does not alter the artwork. If the page, selection, document identity or
   revision changes, a new preview is required.
5. Save or export using existing EX Design commands.

The **Copy page context** action copies bounded visible active-page metadata
and up to 512 characters of each visible text object's content to the local
clipboard. It excludes hidden objects, other pages, file paths and image
bytes. Context is not sent to any service by EX Design. Review it before
pasting it into an external AI client.

## Version 1 plan

```json
{
  "version": 1,
  "name": "Create a card",
  "commands": [
    {
      "op": "create",
      "kind": "frame",
      "as": "card",
      "props": {"name": "Card", "x": 80, "y": 80, "width": 320, "height": 180, "fill": "#17243a", "clip": true}
    },
    {
      "op": "create",
      "kind": "text",
      "as": "title",
      "parent": "$card",
      "props": {"name": "Title", "x": 20, "y": 20, "width": 280, "height": 40, "text": "Hello", "fontSize": 24, "fill": "#ffffff"}
    }
  ]
}
```

| Operation | Parameters | Required permission |
|---|---|---|
| create | kind, as (unique alias), optional parent, props | document.create |
| update | target, props | document.update |
| delete | target | document.delete |
| renameDocument | name | document.update |

Supported create kinds: frame, group, rectangle, ellipse, text, path.
Supported properties: name, x, y, width, height, fill, stroke,
strokeWidth, cornerRadius, opacity, text, fontSize, clip, pathData.
Coordinates are local to the parent; x/y update translation only.
Text, clip and path data require compatible object types.
`@page` refers to the active page; `@selection` requires one original selected
object; `$alias` refers to a previously created object in the same plan;
existing node IDs refer only to the active page. The default parent is
`@page`. Deletion may prune related prototype and game references.

Plans use 1–128 commands and at most 256 KiB of UTF-8 JSON; preview documents
have at most 10,000 nodes, at most 1,024 resulting node changes, and deletes
at most 512 nodes per subtree. The history-budget preflight conservatively
counts both snapshots and removed tile bytes. Locked/hidden objects,
components/instances, cross-page edits, arbitrary properties, image imports,
shell/JS execution, and direct file/network access are rejected. Normal
layout reflow can change sibling geometry; protected changes are rejected.
No-op plans do not create undo entries.

## Declarative plugin manifest

```json
{
  "version": 1,
  "id": "card-plugin",
  "name": "Card plugin",
  "description": "Reusable card actions",
  "permissions": ["document.create"],
  "actions": [ {"version": 1, "name": "Rectangle", "commands": [
    {"op": "create", "kind": "rectangle", "as": "r", "props": {"width": 100, "height": 60}}
  ]} ]
}
```

Import and review the manifest, explicitly install it, select its action,
then load, preview and authorize that action. Installation persists a data
manifest in local application preferences and does not grant any permission.
There are up to eight manifests and 1 MiB aggregate storage, sixteen actions
per manifest, and a 256 KiB individual manifest bound. Existing IDs must be
removed before replacement. No startup actions or third-party code run.
See [dashboard-plugin.json](../../examples/automation/dashboard-plugin.json).

## MCP connection (source checkout)

Use Node.js 22.13+ (Node 24 recommended) and configure an MCP host with the
absolute path to the repository script. For example:

```json
{
  "mcpServers": {
    "design-ex": {
      "command": "node",
      "args": ["/absolute/path/to/design-ex/scripts/design-ex-mcp.mjs"]
    }
  }
}
```

The server implements newline-delimited UTF-8 JSON-RPC over stdio, lifecycle
negotiation and tools/list/tools/call. Supported protocol revisions:
2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05. See the
[MCP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
and [lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)
specifications. No listening TCP/HTTP service, filesystem tools, credential
storage, account, runtime model provider, or external service is required.
The tools return import-ready JSON as text:

- design_ex_example: working example plan
- design_ex_prepare_plan: validate a supplied plan and return it
- design_ex_prepare_plugin: validate a supplied manifest and return it

The MCP server is a plan-preparation service, not a live desktop-control
bridge. The user transfers the returned JSON into the workbench and grants
permission there. For AI-assisted editing, copy page context if needed and
ask your AI client to prepare a version 1 plan. Do not include secrets in
context. The server is currently launched from the source checkout; desktop
installers do not bundle a Node runtime or register an MCP host automatically.

## Verification

`pnpm check`, `node scripts/check-mcp.mjs`,
`pnpm exec playwright test tests/m12-automation.spec.ts`,
and `pnpm exec playwright test -c playwright.production.config.ts`.
The independent SDK interoperability check is recorded in M12 acceptance.
