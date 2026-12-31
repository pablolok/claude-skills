# Changelog

## [1.0.7] - 2026-12-31
- EF Core migrations come from the tool, never written by hand; a cascade in the database is invisible to the ChangeTracker, so cleanup hung on tracked rows is tested through the real caller.


## [1.0.6] - 2026-11-24
- Antigravity plugin manifest and install line removed: the plugins run in Claude Code; Gemini is used only through savvy-flow's relay tier.


## [1.0.5] - 2026-11-24
- Antigravity (Gemini) plugin manifest and install line.


## [1.0.4] - 2026-11-12
- Composite format braces: a closing brace right after a format specifier in string.Format or FormattableString.Invariant is read as part of the specifier; check generated JSON by parsing it back


## [1.0.3] - 2026-10-30
- dotnet format can crash inside Roslyn (exit 139): retry or run the whitespace and style subcommands


## [1.0.2] - 2026-10-30
- Analyzer-clean code the first time under latest-recommended (CA1822/CA1720/CA1716/CA1707); bindable settings validated at startup; xUnit v3 on the .NET 10 test platform


## [1.0.1] - 2026-10-07
- No person in it (description, title); the EF section is stated generically, 'When the project uses EF Core', without its provenance


## [1.0.0] - 2026-10-07
- First published version: the developer's live copy from ~/.claude/skills becomes a plugin here, the single source; the link to clean-code-standards made a name (a plugin holds one skill alone)

