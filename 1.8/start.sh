#!/bin/bash
# Script gerado pelo Painel de Controle

chmod +x ./playit-linux-amd64 > /dev/null 2>&1
echo "Iniciando o túnel playit.gg em segundo plano..."
./playit-linux-amd64 > playit.log 2>&1 &
PLAYIT_PID=$!

trap 'echo "Parando o túnel playit.gg..."; kill $PLAYIT_PID' EXIT

echo "Aguardando o túnel iniciar..."
sleep 5

echo "Iniciando o servidor Minecraft..."
nix-shell -p pkgs.jdk8 --run "java -Xms2G -Xmx4G -jar server.jar nogui"
echo "Processo do servidor Minecraft finalizado."
