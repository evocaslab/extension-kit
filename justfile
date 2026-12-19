# extension-kit: one entry point for people, agents and CI. `just` lists the recipes.

set positional-arguments := true
set quiet := true

# List the recipes
[group('help')]
default:
    just --list

# The full gate: every hook on every file (the same as CI)
[group('quality')]
q-check:
    prek run --all-files

# Quick checks on the changed files while editing
[group('quality')]
q-fast:
    prek run

# Ommascan static scan, public preset; needs `ommascan` on PATH and OMMASCAN_RULES set to its rules directory
[group('quality')]
q-ommascan:
    prek run ommascan --hook-stage manual --all-files

# Types, lint and unit tests of all four packages, without the other hooks
[group('quality')]
q-ts:
    pnpm install --frozen-lockfile && pnpm typecheck && pnpm lint && pnpm test

# Tag vX.Y.Z from a gate-green, landed main; local only (pushing the tag publishes, by hand)
[group('release')]
release version:
    scripts/release.sh "{{ version }}"
