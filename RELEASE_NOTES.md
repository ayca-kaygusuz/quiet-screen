# Quiet Screen v0.8.1

Movies and shows with matching franchise names now join an existing saved bundle,
including bundles created through franchise connection lookup. This fixes new
installments appearing separately because saved bundles use stable IDs.

- The fix applies across media formats and recalculates existing library groups.
- Deliberate standalone choices and separately created same-name bundles remain intact.
- Differently named spin-offs can still be bundled through connection lookup or manually.

Validation includes 81 shared tests, with regressions for mixed movie/show bundles,
reversed library order, ambiguous bundle names and explicit standalone choices.
