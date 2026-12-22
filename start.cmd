@echo off
cd /d "%~dp0"
if not exist .env node -e "require('fs').writeFileSync('.env','DB_PASSWORD='+require('crypto').randomBytes(30).toString('hex'),{flag:'wx'})"
docker compose up -d --wait db || goto failed
if not exist node_modules call npm ci || goto failed
call npm run migrate || goto failed
call npm run build || goto failed
call npm start
:failed
pause
