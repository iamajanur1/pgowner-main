import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const workspace = resolve(root, 'frontend/src/modules/operations/TenantWorkspace.tsx');
const profileDir = resolve(root, 'frontend/src/modules/profile');

function fail(message) {
    console.error(message);
    process.exit(1);
}

if (!existsSync(workspace)) fail('Run this command from the PG Manager project root.');
for (const name of ['ResidentAccount.tsx', 'ResidentProfile.tsx', 'resident-account.css']) {
    if (!existsSync(resolve(profileDir, name))) fail(`Missing profile file: ${name}`);
}

const profile = readFileSync(resolve(profileDir, 'ResidentProfile.tsx'), 'utf8');
for (const declaration of ['export type Kind', 'export type Profile', 'export const documentKinds', 'export const statusLabels', 'export function useProfile']) {
    if (!profile.includes(declaration)) fail(`Shared profile export missing: ${declaration}`);
}
const account = readFileSync(resolve(profileDir, 'ResidentAccount.tsx'), 'utf8');
if (!account.includes("import './resident-account.css'") || !account.includes('resident-account-page')) {
    fail('The redesigned account component or its stylesheet is not connected.');
}

const original = readFileSync(workspace, 'utf8');
let source = original;
const target = "case 'profile':\n                return <ResidentAccount user={user} stay={location.data} pinForm={pinForm}/>;";
// Match the exact single-line Phase 4 branch, including its original closing fragment.
const legacy = /case 'profile':\s*return\s*<><Header eyebrow="" title="My account"[^\n]*<ResidentProfile\s*\/>[^\n]*<\/>;/;
const current = /case 'profile':\s*return\s*<ResidentAccount\b[^;]*\/>;/;
if (current.test(source)) {
    console.log('The redesigned account route is already connected.');
} else if (legacy.test(source)) {
    source = source.replace(legacy, target);
    source = source.replace(/^import \{ ProfileReminder, ResidentProfile \} from '\.\.\/profile\/ResidentProfile';\r?\n/m,
        "import { ProfileReminder } from '../profile/ResidentProfile';\n");
    if (!/\bInstallApp\b/.test(source.replace(/^import .*InstallApp.*\r?\n/m, ''))) {
        source = source.replace(/^import \{ InstallApp \} from '\.\.\/pwa\/InstallApp';\r?\n/m, '');
    }
} else {
    fail('Unrecognized profile route. No workspace changes made. Merge the ResidentAccount branch manually.');
}
if (!/import\s*\{\s*ResidentAccount\s*\}\s*from\s*['"]\.\.\/profile\/ResidentAccount['"]/.test(source)) {
    source = "import { ResidentAccount } from '../profile/ResidentAccount';\n" + source;
}
if (!current.test(source)) fail('Account route validation failed. No workspace changes made.');
if (source !== original) {
    const backup = workspace + '.before-account-fix.bak';
    if (!existsSync(backup)) writeFileSync(backup, original, { flag: 'wx' });
    writeFileSync(workspace, source);
    console.log('Updated only the tenant account import and route; other workspace features preserved.');
}
console.log('Account source connected. Run bash scripts/build.sh next.');
