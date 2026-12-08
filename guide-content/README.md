# Guide content

- Optional starter content, not part of the `pi-guides` runtime. Editing these repository examples does not change installed guides.
- For a new installation, copy [guides.example.json](guides.example.json) to `<agent-dir>/guides.json` and [prompts/](prompts/) to `<agent-dir>/guides/prompts/`.
- Preserve existing configuration instead of overwriting it. Each configured guide needs its own explicit enabled state and resource mappings; there are no built-in guide defaults.
- The example selects `<agent-dir>/guides/skills/mockup-first/SKILL.md`. Install that skill with its supporting files, or remove that mapping before enabling the guide. Skills are not bundled here.
- Keep managed skills outside automatically scanned skill directories. Optional Kaneo and Agentation prompts can be declared as ordinary additional guides.
- Order is the declaration order of global `steps`, followed by project-only guide names. No name has special ordering.
- See [configuration and commands](../docs/guides/README.md) and [runtime architecture](../docs/guides/architecture.md).
