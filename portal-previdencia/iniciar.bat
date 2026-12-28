@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Instale o Node.js 22 ou mais novo: https://nodejs.org & pause & exit /b 1)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" || (echo Atualize o Node.js para a versao 22.13 ou mais nova: https://nodejs.org & pause & exit /b 1)
if not exist node_modules (call npm ci || (pause & exit /b 1))
if not exist dados\portal.db call npm run demo
start "" http://localhost:3000
call npm start
pause
