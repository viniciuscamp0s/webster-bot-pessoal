#!/bin/sh
# Instala o leitor do PC no cron: roda a cada minuto.   sh pc/instalar-mac-linux.sh
# Remover: crontab -e e apague a linha "bot-pessoal".
# No Linux sem interface gráfica, use AGENTE=fundo ou AGENTE=orca no pc/.env (o cron não abre janela).
set -e
PC="$(cd "$(dirname "$0")" && pwd)"
NODE="$(command -v node)"
LINHA="* * * * * cd \"$PC\" && \"$NODE\" leitor.mjs >> \"$PC/../pedidos/cron.log\" 2>&1 # bot-pessoal"
mkdir -p "$PC/../pedidos"
( crontab -l 2>/dev/null | grep -v "# bot-pessoal" ; echo "$LINHA" ) | crontab -
echo "Leitor instalado no cron (a cada minuto)."
