param(
  [string]$Message = "햄도쿠 기능 업그레이드 및 자동 반영"
)

$ErrorActionPreference = "Stop"
$git = "C:\Program Files\Git\cmd\git.exe"

# 1. patch 버전 및 webBuild 자동 증가
node -e "
  const fs = require('fs');
  const p = 'www/version.json';
  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  const parts = String(data.version || '1.0.0').split('.').map(Number);
  parts[2] = (parts[2] || 0) + 1;
  data.version = parts.join('.');
  data.webBuild = Number(data.webBuild || 1) + 1;
  data.releasedAt = new Date().toISOString();
  data.changelog = process.argv[1];
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
  console.log('Updated version to v' + data.version + ' (webBuild ' + data.webBuild + ')');
" "$Message"

# 2. Git 커밋 & GitHub main 브랜치 푸시 -> GitHub Actions가 자동으로 웹 OTA 배포 & 새 APK 릴리즈 생성!
& $git add -A
& $git commit -m "upgrade: $Message"
& $git push origin main

Write-Host ""
Write-Host "✅ GitHub 업로드 완료! 잠시 후 GitHub Pages OTA 및 새 APK 릴리즈가 자동 배포되어 설치된 앱에 자동 반영됩니다." -ForegroundColor Green
