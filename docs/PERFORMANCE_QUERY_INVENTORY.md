# Performance query inventory

This file is generated from server/scripts/performance-query-inventory.js.

The first exact-head baseline run is pending. The script reports every detected await Model.find call, whether the chain has limit(), lean() and select(), and whether the call occurs inside a detected loop body. The generated table will be committed after the first branch CI run.

The inventory is a static source scan, not a runtime trace. Any query hidden behind a helper or stored in a query-builder variable requires manual review.
