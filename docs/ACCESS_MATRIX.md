# Access matrix: every permission and who has it by default

Generated from `server/utils/permissions.js` by `node scripts/generate-access-matrix.cjs`, the same
file the server reads. A "yes" is the default for a newly created account of that role;
an administrator can grant or revoke any permission per account through RBAC, and the effective
set is what the API enforces. Editing this file by hand fails `docs:check`; change the catalogue
instead and run `node scripts/generate-access-matrix.cjs --write`.

- Roles with defaults: `admin` (everything, plus the wildcard), `manager`, `agent`, `mr`.
- Any other role gets no permissions by default, which means no screen and no endpoint.
- Resources: 31. Permissions: 122.

| Permission | admin | manager | agent | mr |
|---|---|---|---|---|
| `product:view` | yes | yes | yes | yes |
| `product:create` | yes | yes |  |  |
| `product:edit` | yes | yes |  |  |
| `product:delete` | yes |  |  |  |
| `product:viewPricing` | yes | yes |  |  |
| `product:editPricing` | yes | yes |  |  |
| `inventory:view` | yes | yes | yes |  |
| `inventory:create` | yes | yes |  |  |
| `inventory:edit` | yes | yes |  |  |
| `inventory:delete` | yes |  |  |  |
| `inventory:viewValue` | yes | yes |  |  |
| `vendor:view` | yes | yes |  |  |
| `vendor:create` | yes | yes |  |  |
| `vendor:edit` | yes | yes |  |  |
| `vendor:delete` | yes |  |  |  |
| `vendor:approve` | yes | yes |  |  |
| `customer:view` | yes | yes | yes | yes |
| `customer:create` | yes | yes | yes |  |
| `customer:edit` | yes | yes | yes |  |
| `customer:delete` | yes |  |  |  |
| `invoice:view` | yes | yes | yes |  |
| `invoice:create` | yes | yes | yes |  |
| `invoice:edit` | yes | yes |  |  |
| `invoice:delete` | yes |  |  |  |
| `invoice:finalize` | yes | yes |  |  |
| `order:view` | yes | yes | yes | yes |
| `order:create` | yes | yes | yes | yes |
| `order:edit` | yes | yes | yes |  |
| `order:approve` | yes | yes |  |  |
| `order:cancel` | yes | yes |  |  |
| `order:fulfill` | yes | yes | yes |  |
| `salesreturn:view` | yes | yes | yes |  |
| `salesreturn:create` | yes | yes | yes |  |
| `salesreturn:post` | yes | yes |  |  |
| `salesreturn:reverse` | yes | yes |  |  |
| `challan:view` | yes | yes | yes |  |
| `challan:create` | yes | yes |  |  |
| `challan:edit` | yes | yes |  |  |
| `challan:delete` | yes |  |  |  |
| `challan:finalize` | yes | yes |  |  |
| `quotation:view` | yes | yes | yes |  |
| `quotation:create` | yes | yes | yes |  |
| `quotation:edit` | yes | yes |  |  |
| `quotation:delete` | yes |  |  |  |
| `report:view` | yes | yes |  |  |
| `user:view` | yes |  |  |  |
| `user:create` | yes |  |  |  |
| `user:edit` | yes |  |  |  |
| `user:delete` | yes |  |  |  |
| `settings:edit` | yes |  |  |  |
| `audit:view` | yes |  |  |  |
| `analytics:query` | yes | yes |  |  |
| `payment:view` | yes | yes | yes |  |
| `payment:create` | yes | yes | yes |  |
| `payment:approve` | yes |  |  |  |
| `dispatch:view` | yes | yes | yes |  |
| `dispatch:create` | yes | yes |  |  |
| `dispatch:edit` | yes | yes |  |  |
| `dispatch:delete` | yes |  |  |  |
| `manufacturing:view` | yes | yes | yes |  |
| `manufacturing:create` | yes | yes |  |  |
| `manufacturing:edit` | yes | yes |  |  |
| `manufacturing:delete` | yes |  |  |  |
| `manufacturing:complete` | yes |  |  |  |
| `manufacturing:verify` | yes |  |  |  |
| `manufacturing:release` | yes |  |  |  |
| `manufacturing:correctReleased` | yes |  |  |  |
| `manufacturing:qcApprove` | yes |  |  |  |
| `manufacturing:approveBmr` | yes |  |  |  |
| `manufacturing:audit` | yes |  |  |  |
| `quality:view` | yes | yes | yes |  |
| `quality:create` | yes | yes |  |  |
| `quality:approve` | yes | yes |  |  |
| `consent:view` | yes | yes |  | yes |
| `consent:manage` | yes | yes |  | yes |
| `privacy:view` | yes | yes |  |  |
| `privacy:manage` | yes |  |  |  |
| `sms:view` | yes | yes |  |  |
| `sms:manage` | yes | yes |  |  |
| `sms:approve` | yes |  |  |  |
| `task:view` | yes | yes | yes |  |
| `task:create` | yes | yes | yes |  |
| `task:edit` | yes | yes |  |  |
| `task:delete` | yes |  |  |  |
| `contact:view` | yes | yes | yes | yes |
| `contact:create` | yes | yes | yes |  |
| `contact:edit` | yes | yes | yes |  |
| `contact:delete` | yes |  |  |  |
| `mr:view` | yes | yes |  | yes |
| `mr:create` | yes | yes |  | yes |
| `mr:edit` | yes | yes |  |  |
| `mr:delete` | yes |  |  |  |
| `mr:attendance` | yes | yes | yes | yes |
| `mr:visits` | yes | yes | yes | yes |
| `mr:expenses` | yes | yes | yes | yes |
| `mr:approveExpenses` | yes | yes |  |  |
| `mr:approveDoctors` | yes | yes |  |  |
| `mr:manageHierarchy` | yes | yes |  |  |
| `mr:transferTerritory` | yes | yes |  |  |
| `campaign:view` | yes |  |  |  |
| `campaign:create` | yes |  |  |  |
| `campaign:edit` | yes |  |  |  |
| `campaign:delete` | yes |  |  |  |
| `campaign:publish` | yes |  |  |  |
| `campaign:analytics` | yes |  |  |  |
| `rbac:manage` | yes |  |  |  |
| `stockmovement:view` | yes | yes | yes |  |
| `stockmovement:create` | yes | yes |  |  |
| `stockmovement:edit` | yes | yes |  |  |
| `stockmovement:delete` | yes |  |  |  |
| `pricing:view` | yes |  |  |  |
| `pricing:edit` | yes |  |  |  |
| `pricing:delete` | yes |  |  |  |
| `commission:view` | yes |  |  |  |
| `commission:manage` | yes |  |  |  |
| `commission:approve` | yes |  |  |  |
| `decision:view` | yes | yes |  |  |
| `decision:approve` | yes | yes |  |  |
| `decision:manage` | yes |  |  |  |
| `accounting:view` | yes | yes |  |  |
| `accounting:post` | yes | yes |  |  |
| `accounting:manage` | yes | yes |  |  |
