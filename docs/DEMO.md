# Ten minutes from clone to a populated screen

The honest version: there is no demo dataset script yet (tracked as P-21 in
`docs/PROFESSIONALISATION.md`), so this path creates one product, one customer and one
invoice by hand. It is the shortest route to a screen worth looking at.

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
npm run dev                # http://localhost:5000
```

The bootstrap user is created with `mustChangePassword`, so the first login changes it.

## 2. Client

```bash
cd admin-crm
npm install
EXPO_PUBLIC_API_URL=http://localhost:5000 npm run web   # http://localhost:8081
```

## 3. The five screens worth opening

| Screen | Why it is worth the minute |
|---|---|
| Dashboard | The one profit figure, the revenue trend and the two lists that explain it |
| Sales → new invoice | The money path: customer, batch, rate, GST, and the totals `Money` renders |
| Inventory → stock | The banded table, the drift column and the batch detail |
| Purchase → receive goods | The batch/expiry capture that feeds the stock screen |
| Reports → day book | One zebra, banded groups, printed layout |

## 4. What "seeded" looks like once P-21 lands

`npm run seed:demo` will produce a firm, twelve products with batches, eight customers, six
months of invoices and a payment run, so the dashboard has a trend instead of one data point.
Until then, the first invoice you create is the seed.

## 5. Resetting

`npm run reset:dev` empties the development database and refuses production outright. A
`delete-seed-data.js` script exists for removing load-test data specifically.
