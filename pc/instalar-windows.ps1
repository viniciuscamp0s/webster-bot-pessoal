# Instala o leitor do PC no Agendador de Tarefas do Windows: roda a cada minuto, escondido, enquanto você está logado.
#   powershell -ExecutionPolicy Bypass -File pc\instalar-windows.ps1
# Desligar: schtasks /Change /TN "Bot Pessoal - leitor" /DISABLE   (religar: /ENABLE; remover: /Delete /F)
$ErrorActionPreference = 'Stop'
$pc = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = (Get-Command node).Source
$vbs = Join-Path $pc 'rodar-escondido.vbs'
@"
' Roda o leitor sem abrir janela (gerado por instalar-windows.ps1)
CreateObject("WScript.Shell").Run """$node"" ""$pc\leitor.mjs""", 0, False
"@ | Set-Content -LiteralPath $vbs -Encoding ASCII
$acao = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$vbs`""
$gatilho = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName 'Bot Pessoal - leitor' -Action $acao -Trigger $gatilho -Settings $ajustes -Force | Out-Null
Write-Host 'Tarefa "Bot Pessoal - leitor" instalada: roda a cada minuto.'
