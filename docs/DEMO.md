# Ten minutes from clone to a populated screen

One command builds a firm worth looking at: twelve AYUSH products with batches, eight
chemists across Maharashtra, six months of invoices and the receipts against them. The
dashboard then has a trend instead of a single point, and the stock table has rows.

## 1. Database

A local MongoDB is enough; the reset guard refuses a non-loopback host on purpose.

```bash
cd server
cp .env.example .env       # set MONGODB_URI=mongodb://127.0.0.1:27017/sb_crm_dev and JWT_SECRET
npm install
MONGODB_URI=mongodb://127.0.0.1:27017/sb_crm_dev npm run reset:dev   # types the database name twice
BOOTSTRAP_ADMIN_EMAIL=owner@example.com \
BOOTSTRAP_ADMIN_PASSWORD='a-twelve-character-password' \
  npm run bootstrap:admin
npm run seed:demo          # six months of data
npm run dev                # http://localhost:5000
```

The bootstrap user is created with `mustChangePassword`, so the first login changes it. The
seed does not create a user: it fills the firm the bootstrap user already belongs to.

## 2. Client

```bash
cd admin-crm
npm install
EXPO_PUBLIC_API_URL=http://localhost:5000 npm run web   # http://localhost:8081
```

## 3. The five screens worth opening

| Screen | Why it is worth the minute |
|---|---|
| Dashboard | Revenue and collections for the period, the receivables the seed left open, and the revenue trend |
| Sales → new invoice | The money path: customer, batch, rate, GST, and the totals `Money` renders |
| Inventory → stock | The banded table, the drift column and the batch detail |
| Purchase → receive goods | The batch/expiry capture that feeds the stock screen |
| Reports → day book | One zebra, banded groups, printed layout |

## 4. What the seed builds

| Rows | Count | Marked by |
|---|---|---|
| Products | 12 | SKU `DEMO-001` onwards |
| Batches | 24, two per product | `batchNo` `DEMO-B001` onwards |
| Customers | 8, one in Mumbai so IGST appears | email `@demo.example` |
| Invoices | roughly 53 over six months | `invoiceNo` `DEMO-0001` onwards |
| Receipts | one per paid or part-paid invoice | allocation to a `DEMO-` invoice |
| Vendors | 2, GST-registered | name `Sahyadri Herb Suppliers` onwards |
| Raw materials | 4, including one packaging item | SKU `DEMO-RM-001` onwards |
| Manufacturing unit | 1, with its production-house warehouse | code `DEMO-MFG` |

Every fifth invoice is left unpaid and every fifth is part-paid, so the receivables screens
have something to chase. Two runs with the same date produce the same money: the random
source is seeded.

```bash
npm run seed:demo                      # six months
npm run seed:demo -- --months 12       # a year
npm run seed:demo -- --force           # replace an existing demo dataset
npm run seed:demo -- --reset           # remove it
```

The seed refuses to run twice, so a copy of `.env` pointing at a populated database cannot
silently double the dashboard. `--reset` removes exactly the marked documents and leaves a
real customer who happens to be called "Ravi Traders" where they are.

The invoices it writes are finalized, and the customer balances are the ones those invoices and
their receipts imply, applied through the same function the posting services use — so Sales
revenue, Collections and Receivables on the dashboard all read a real number. Without that the
demo showed 53 invoices beside `₹0` of revenue, which is how the gap was found.

The buying masters exist so the purchase screens can be filled in: without a vendor, a raw
material and a unit, the purchase form's three pickers are empty. A bill you record there lands
in that unit's production house, which is where the batch stock and the finished goods live.

What the seed does not do: it writes no ledger entries, no challans, no purchase orders and no
purchase bills, so the accounting screens stay quiet until you post something through the app
yourself. The invoices are the sales history, not a closed set of books.

## 5. Resetting

`npm run seed:demo -- --reset` removes the demo rows and nothing else. `npm run reset:dev`
empties the development database and refuses production outright. A `delete-seed-data.js`
script exists for removing load-test data specifically.
