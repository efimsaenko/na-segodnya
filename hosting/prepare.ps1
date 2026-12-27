$ErrorActionPreference='Stop'
Push-Location "$PSScriptRoot/.."
try {
if(!(Test-Path .site-work/.openai/hosting.json)){
 New-Item -ItemType Directory -Force .site-work/.openai | Out-Null
 '{}' | Set-Content .site-work/.openai/hosting.json
}
Copy-Item -Path icon.svg,ranks.jpg,apple-touch-icon.png,app.css,app.js,index.html,demo.mjs,notebooks.mjs,projects.mjs,hosting/build.mjs,hosting/worker.mjs,hosting/google.mjs,hosting/routine.mjs,hosting/folders.mjs,hosting/pages.mjs,hosting/tasks.mjs -Destination .site-work
Set-Location .site-work
$manifest=Get-Content .openai/hosting.json -Raw | ConvertFrom-Json
$manifest | Add-Member -NotePropertyName r2 -NotePropertyValue BUCKET -Force
$manifest | ConvertTo-Json | Set-Content .openai/hosting.json -Encoding utf8NoBOM
'dist/' | Set-Content .gitignore -Encoding utf8NoBOM
node build.mjs
node --check dist/server/index.js

} finally { Pop-Location }

