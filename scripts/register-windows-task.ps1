# Optional Local Windows Automation (runs twice daily at 09:00 AM and 09:00 PM)
# Run this script once in PowerShell if you want local Windows Task Scheduler automation
# in addition to (or before) deploying to GitHub Actions.

$ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$TaskName = "WebQACrawlerTwiceDaily"

$Action = New-ScheduledTaskAction `
  -Execute "cmd.exe" `
  -Argument "/c cd /d `"$ProjectDir`" && npm run crawl >> `"$ProjectDir\data\scheduler.log`" 2>&1"

$TriggerMorning = New-ScheduledTaskTrigger -Daily -At 9:00AM
$TriggerEvening = New-ScheduledTaskTrigger -Daily -At 9:00PM

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger @($TriggerMorning, $TriggerEvening) `
  -Description "Runs WebQA Playwright Crawler twice daily and emails report" `
  -Force

Write-Host "Registered Windows Scheduled Task '$TaskName' for 09:00 AM and 09:00 PM daily."
