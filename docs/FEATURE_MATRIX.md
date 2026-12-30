# Feature matrix: every screen, what it moves, who it is for

55 top-level routes under `admin-crm/app` (76 page files once detail screens are counted; a group
with detail pages — `/mr/doctors/[id]`, `/factory/batch/[id]`, `/verify/*` — is one row here). The
middle column says what the screen can move: a
journal posting, a stock quantity, a document, master data, or nothing. The right column is the
screen-level guard, where the screen has one; the API enforces the same permission again, so a
screen without a guard is still closed to a role that lacks the endpoint permission.

| Screen | Moves | Screen guard |
|---|---|---|
| `/` | read | — |
| `/accounting` | read | — |
| `/accounts` | read | `payment:view`, `report:view` |
| `/ageing` | read | — |
| `/ai-analytics` | read | `report:view` |
| `/approval-centre` | decision | `decision:approve` |
| `/audit` | read | — |
| `/automation` | settings | `decision:manage` |
| `/campaigns` | posts (flag) | — |
| `/compliance` | read | — |
| `/contacts` | master data | `contact:create`, `contact:delete`, `contact:edit` |
| `/credit-notes` | posts | — |
| `/doctors` | master data | — |
| `/factory` | posts (flag) | `manufacturing:view` |
| `/feedback` | document | — |
| `/general-expenses` | posts | — |
| `/grn` | posts | — |
| `/gst-returns` | read | — |
| `/incoming-qc` | quality | — |
| `/inventories` | moves stock | — |
| `/inventory-reconciliation` | read | `inventory:edit` |
| `/inventorydispatch` | moves stock | — |
| `/invoices` | posts | — |
| `/leads` | master data | `contact:create` |
| `/licences` | read | — |
| `/login` | — | — |
| `/manufacturing` | posts (flag) | — |
| `/medicalreps` | master data | — |
| `/mr` | work | `mr:attendance`, `mr:view`, `mr:visits` |
| `/mr-my-day` | work | — |
| `/orders` | — | — |
| `/pack-serialisation` | document | `manufacturing:release` |
| `/parties` | master data | — |
| `/payments` | posts | — |
| `/pipeline` | master data | — |
| `/pricing` | master data | `product:editPricing` |
| `/privacy` | master data | `privacy:view`, `privacy:manage` |
| `/products` | master data | `product:create`, `product:viewPricing` |
| `/profile` | settings | — |
| `/purchase-orders` | document | `vendor:view` |
| `/purchase-requisitions` | document | `vendor:create`, `vendor:edit`, `vendor:view` |
| `/queries` | work | `contact:create`, `contact:edit` |
| `/quotations` | document | `quotation:create` |
| `/rbac` | settings | — |
| `/recurring-invoices` | document | — |
| `/reports` | read | — |
| `/sales-intelligence` | read | — |
| `/sales-returns` | posts | `quality:approve`, `salesreturn:create`, `salesreturn:post`, `salesreturn:reverse` |
| `/sales-workspace` | document | — |
| `/salescrm` | work | — |
| `/sample-conversions` | document | — |
| `/stockmovements` | moves stock | — |
| `/stocktakes` | posts (flag) | — |
| `/tasks` | work | — |
| `/verify` | read | — |
