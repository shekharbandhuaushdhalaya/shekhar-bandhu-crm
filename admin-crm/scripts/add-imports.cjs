// Dev utility: insert import statements after the last existing import.
// Usage: node scripts/add-imports.cjs <file> "<import line>" ["<import line>" ...]
const fs = require('node:fs');

const [, , file, ...lines] = process.argv;
const source = fs.readFileSync(file, 'utf8');
const rows = source.split('\n');

let lastImport = -1;
for (let i = 0; i < rows.length; i += 1) {
  if (/^import\b/.test(rows[i]) || /^} from\b/.test(rows[i])) lastImport = i;
  if (rows[i].trim() === '' && lastImport > 0) break;
}

const missing = lines.filter(line => !source.includes(line));
rows.splice(lastImport + 1, 0, ...missing);
fs.writeFileSync(file, rows.join('\n'));
console.log(`${file}: +${missing.length} imports`);
