import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const routeFile = path.join(root, 'backend/routes/web.php');
const appFile = path.join(root, 'frontend/src/App.tsx');
const routeAnchor = "            Route::get('/my-invoices', 'tenantIndex');";
const routes = "\n            Route::post('/deposit-submit', 'submitDeposit');\n            Route::post('/deposit-payments/{id}/review', 'reviewDeposit')->whereNumber('id');";
const bellAnchor = '<ComplaintBell user={user}/>';
const routeSource = fs.readFileSync(routeFile, 'utf8');
const appSource = fs.readFileSync(appFile, 'utf8');
let routeNext = routeSource;
let appNext = appSource;
if (routeSource.includes("'/deposit-submit'")) {
    if (!routeSource.includes("'/deposit-payments/{id}/review'")) throw Error('Partial Step 01 routes; inspect '+routeFile);
} else {
    if (routeSource.split(routeAnchor).length !== 2) throw Error('Unexpected finance route layout: '+routeFile);
    routeNext = routeSource.replace(routeAnchor, routeAnchor + routes);
}
if (!appSource.includes('<PaymentBell/>')) {
    if (appSource.split(bellAnchor).length !== 2) throw Error('Unexpected owner header layout: '+appFile);
    appNext = "import { PaymentBell } from './modules/operations/Business';\n" + appSource.replace(bellAnchor, bellAnchor + "{user.role === 'owner' && <PaymentBell/>}");
}
if (routeNext !== routeSource) fs.writeFileSync(routeFile, routeNext);
if (appNext !== appSource) fs.writeFileSync(appFile, appNext);
console.log('Step 01 payment routes and owner notification connected. Existing modules preserved.');
