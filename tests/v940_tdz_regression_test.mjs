// Regression: v9.4.0 added an Escape-key useEffect whose dependency array
// referenced spinModalOpen/warrantyModalOpen before their const declarations,
// throwing TDZ "Cannot access 'Li' before initialization" on every load.
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const depIdx = app.indexOf('[categoriesMenuOpen, spinModalOpen, warrantyModalOpen, confirmDialog]');
const spinIdx = app.indexOf('const [spinModalOpen, setSpinModalOpen]');
const warrantyIdx = app.indexOf('const [warrantyModalOpen, setWarrantyModalOpen]');
if (depIdx === -1) throw new Error('Escape effect dependency array not found');
if (!(spinIdx > -1 && spinIdx < depIdx)) throw new Error('spinModalOpen used before declaration (TDZ)');
if (!(warrantyIdx > -1 && warrantyIdx < depIdx)) throw new Error('warrantyModalOpen used before declaration (TDZ)');
console.log('v940 TDZ regression test passed');
