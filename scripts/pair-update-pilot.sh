#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)";cd "$ROOT"
[[ -f releases/pwa-demo/.env && ! -L releases/pwa-demo ]] || { echo 'Private demo is missing.' >&2; exit 1; }
read -r -p 'Active pilot business code: ' PG_PILOT_CODE
read -r -s -p 'Installation token (hidden): ' PG_PILOT_TOKEN; echo
read -r -p 'Central API URL [http://localhost:8002/api/central/installations]: ' PG_PILOT_URL
PG_PILOT_URL="${PG_PILOT_URL:-http://localhost:8002/api/central/installations}"
export PG_PILOT_CODE PG_PILOT_TOKEN PG_PILOT_URL
node --input-type=module - <<'JS'
import fs from 'node:fs';
const file='releases/pwa-demo/.env';let text=fs.readFileSync(file,'utf8');
const get=k=>text.match(new RegExp(`^${k}=(.*)$`,'m'))?.[1].trim().replace(/^['"]|['"]$/g,'');
if(get('PG_DEPLOYMENT_MODE')!=='demo'||get('APP_ENV')!=='local'||get('PG_PUBLIC_DEMO')!=='false'||get('PG_DEMO_ENABLED')!=='false')throw Error('Only an initialized private local demo can be paired.');
const code=process.env.PG_PILOT_CODE,token=process.env.PG_PILOT_TOKEN,url=new URL(process.env.PG_PILOT_URL);
if(!/^PG-[A-Z0-9]{10}$/.test(code)||!/^[a-f0-9]{64}$/.test(token)||url.protocol!=='http:'||!['localhost','127.0.0.1'].includes(url.hostname)||url.pathname!=='/api/central/installations'||url.username||url.password||url.search||url.hash)throw Error('Invalid local pilot pairing.');
const values={PG_CLIENT_ID:code,PG_INSTALLATION_TOKEN:token,PG_CENTRAL_API_URL:url.toString(),PG_UPDATES_PILOT:'true'};
for(const [k,v] of Object.entries(values)){text=text.replace(new RegExp(`^${k}=.*(?:\\r?\\n|$)`,'gm'),'');text+=`\n${k}=${v}\n`;}
const tmp=file+'.pilot-tmp';fs.writeFileSync(tmp,text,{mode:0o600,flag:'wx'});fs.renameSync(tmp,file);
JS
unset PG_PILOT_TOKEN PG_PILOT_CODE PG_PILOT_URL
(cd releases/pwa-demo && php artisan config:clear)
echo 'Local pilot paired. No credentials printed.'
