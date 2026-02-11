const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const next = require('next');
const { spawn, exec } = require('child_process');
const path = require('path');
const fs = require('fs');
const fsp = require('fs').promises;
const axios = require('axios');
const { rimraf } = require('rimraf');

const dev = process.env.NODE_ENV !== 'production';
const nextApp = next({ dev, dir: path.join(__dirname) });
const handle = nextApp.getRequestHandler();

const PORT = process.env.PORT || 3000;
const LOG_FILE = path.join(__dirname, 'delete_log.txt');

// Função para logar em arquivo
const logToFile = (message) => {
    const timestamp = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    fs.appendFileSync(LOG_FILE, `[${timestamp}] ${message}\n`);
};

logToFile('--- INICIANDO O SERVIDOR ---');

const playitExecutableName = 'playit-linux-amd64';
let scriptProcess = null;
let activeServerDir = null;

// --- URLs de API ---
const mojangVersionsUrl = 'https://launchermeta.mojang.com/mc/game/version_manifest.json';
const paperApiUrl = 'https://api.papermc.io/v2/projects/paper';
const purpurApiUrl = 'https://api.purpurmc.org/v2/purpur';
const spigotApiUrl = 'https://hub.spigotmc.org/versions/';
const forgePromotionsUrl = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const forgeMavenUrl = 'https://maven.minecraftforge.net/net/minecraftforge/forge/';
const neoForgeMavenUrl = 'https://maven.neoforged.net/releases/net/neoforged/neoforge/';
const neoForgeMetadataUrl = `${neoForgeMavenUrl}maven-metadata.xml`;
const spigotDownloadUrl = 'https://cdn.getbukkit.org/spigot/spigot-[version].jar';
const fabricMetaUrl = 'https://meta.fabricmc.net/v2/versions';

async function main() {
    await nextApp.prepare();

    const app = express();
    const server = http.createServer(app);
    const io = socketIo(server);

    app.use(express.json());

    // --- Funções de busca de versão ---
    async function getVanillaVersions() {
        try {
            const response = await axios.get(mojangVersionsUrl);
            return response.data.versions.map(v => v.id);
        } catch (error) {
            console.error('Error fetching Vanilla versions:', error);
            return [];
        }
    }

    async function getPaperVersions() {
        try {
            const response = await axios.get(paperApiUrl);
            return response.data.versions.reverse();
        } catch (error) {
            console.error('Error fetching Paper versions:', error);
            return [];
        }
    }

    async function getPurpurVersions() {
        try {
            const response = await axios.get(purpurApiUrl);
            return response.data.versions.reverse();
        } catch (error) {
            console.error('Error fetching Purpur versions:', error);
            return [];
        }
    }

    async function getSpigotVersions() {
        try {
            const response = await axios.get(spigotApiUrl);
            const regex = /<a href="([0-9]+\.[0-9]+(\.[0-9]+)?)\.json">/g;
            const matches = [...response.data.matchAll(regex)];
            const versions = [...new Set(matches.map(m => m[1]))];
            return versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
        } catch (error) {
            console.error('Error fetching Spigot versions:', error);
            return [];
        }
    }

    async function getForgeVersions() {
        try {
            const response = await axios.get(forgePromotionsUrl);
            const promos = response.data.promos;
            const versions = new Set();
            for (const key in promos) {
                const mcVersion = key.split('-')[0];
                const forgeBuild = promos[key];
                if (mcVersion && forgeBuild) {
                    versions.add(`${mcVersion}-${forgeBuild}`);
                }
            }
            return Array.from(versions).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
        } catch (error) {
            console.error('Error fetching Forge versions:', error);
            return [];
        }
    }

    async function getFabricVersions() {
        try {
            const response = await axios.get(`${fabricMetaUrl}/game`);
            return response.data.filter(v => v.stable).map(v => v.version);
        } catch (error) {
            console.error('Error fetching Fabric versions:', error);
            return [];
        }
    }

    async function getNeoForgeVersions() {
        try {
            const response = await axios.get(neoForgeMetadataUrl);
            const xml = response.data;
            const versionRegex = /<version>(.*?)<\/version>/g;
            const matches = [...xml.matchAll(versionRegex)];
            const versions = matches.map(m => m[1])
                .filter(v => !v.includes('snapshot'))
                .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
            
            return versions.map(version => {
                const parts = version.split('.');
                const mcVersion = `1.${parts[0]}.${parts[1]}`;
                return {
                    value: version,
                    text: `MC ${mcVersion} (${version})`
                };
            });
        } catch (error) {
            console.error('Error fetching NeoForge versions:', error);
            return [];
        }
    }

    // --- Utilitários e Dados Iniciais ---
    function getJdkPackage(mcVersion) {
        const versionStr = mcVersion.split('-')[0];
        if (!versionStr) return 'pkgs.jdk17';
        const parts = versionStr.split('.').map(Number);
        if (parts.length < 2) return 'pkgs.jdk17';
        if (parts[0] === 1 && parts[1] <= 16) return 'pkgs.jdk8';
        if (parts[0] === 1 && parts[1] >= 21) return 'pkgs.jdk21';
        if (parts[0] > 1) return 'pkgs.jdk21';
        return 'pkgs.jdk17';
    }

    const createStartScript = (startCommand, jdkPackage) => {
        const needsNixShell = startCommand.startsWith('java');
        const finalCommand = needsNixShell 
            ? `nix-shell -p ${jdkPackage} --run "${startCommand}"`
            : startCommand;

        return `#!/bin/bash
# Script gerado pelo Painel de Controle

chmod +x ./${playitExecutableName} > /dev/null 2>&1
echo "Iniciando o túnel playit.gg em segundo plano..."
./${playitExecutableName} > playit.log 2>&1 &
PLAYIT_PID=$!

trap 'echo "Parando o túnel playit.gg..."; kill $PLAYIT_PID' EXIT

echo "Aguardando o túnel iniciar..."
sleep 5

echo "Iniciando o servidor Minecraft..."
${finalCommand}
echo "Processo do servidor Minecraft finalizado."
`;
    };

    async function getExistingServers() {
        try {
            const entries = await fsp.readdir(__dirname, { withFileTypes: true });
            return entries
                .filter(dirent => dirent.isDirectory() && !['node_modules', 'public', '.git', '.next', '.idx', 'src'].includes(dirent.name) && !dirent.name.startsWith('.'))
                .map(dirent => dirent.name);
        } catch (error) {
            console.error("Error reading server directories:", error);
            return [];
        }
    }

    async function sendInitialServerList(socket) {
        try {
            socket.emit('existing-servers', await getExistingServers());
        } catch (error) {
            console.error("Error sending initial server list:", error);
        }
    }
    
    // --- Gerenciamento de Processos ---
    const stopServerProcess = (callback) => {
        if (!scriptProcess) {
            if (callback) callback();
            return;
        }
        io.emit('terminal-output', `\n--- Parando o servidor... ---\n`);
        scriptProcess.kill('SIGKILL');
        
        const cleanupCommand = `pkill -f java && pkill -f playit`;
        exec(cleanupCommand, (err, stdout, stderr) => {
            if (err) console.error("Cleanup error:", stderr);
            console.log("Cleanup finished.");
            scriptProcess = null;
            activeServerDir = null;
            io.emit('script-stopped');
            if (callback) callback();
        });
    };

    const startScriptProcess = (socket, serverDir) => {
        const fullServerDir = path.join(__dirname, serverDir);
        const scriptPath = path.join(fullServerDir, 'start.sh');

        if (!fs.existsSync(scriptPath)) {
            io.emit('terminal-output', `\n--- ERRO: O script 'start.sh' não foi encontrado em '${serverDir}'. ---\n`);
            return;
        }

        activeServerDir = serverDir;
        scriptProcess = spawn('bash', [scriptPath], { cwd: fullServerDir, stdio: 'pipe' });
        io.emit('script-started', serverDir);

        scriptProcess.stdout.on('data', (data) => io.emit('terminal-output', data.toString()));
        scriptProcess.stderr.on('data', (data) => io.emit('terminal-output', `STDERR: ${data.toString()}`));
        
        scriptProcess.on('close', (code) => {
            io.emit('script-stopped');
            io.emit('terminal-output', `\n--- Processo do servidor finalizado (código: ${code}) ---\n`);
            activeServerDir = null;
            scriptProcess = null;
        });
    };

    // --- Endpoints de API ---
    const apiRouter = express.Router();
    app.use('/api', apiRouter);

    apiRouter.delete('/delete/:serverName', async (req, res) => {
        const { serverName } = req.params;
        logToFile(`[DELETE] Recebida requisição para deletar o servidor: ${serverName}`);

        if (!serverName || serverName.includes('..') || serverName.includes('/')) {
            const errorMsg = `Nome de servidor inválido recebido: ${serverName}`;
            logToFile(`[DELETE] ERRO: ${errorMsg}`);
            console.error(`[DELETE] ${errorMsg}`);
            return res.status(400).json({ success: false, message: 'Nome de servidor inválido.' });
        }
        
        if (activeServerDir === serverName) {
            const errorMsg = `Tentativa de deletar o servidor ativo: ${serverName}`;
            logToFile(`[DELETE] AVISO: ${errorMsg}`);
            console.warn(`[DELETE] ${errorMsg}`);
            return res.status(400).json({ success: false, message: 'Pare o servidor que está em execução antes de deletá-lo.' });
        }

        const serverPath = path.join(__dirname, serverName);
        logToFile(`[DELETE] Caminho completo do servidor a ser deletado: ${serverPath}`);

        try {
            logToFile(`[DELETE] Verificando se a pasta '${serverPath}' existe.`);
            const exists = fs.existsSync(serverPath);
            if (!exists) {
                const warnMsg = `A pasta do servidor '${serverName}' não foi encontrada. Nada a fazer.`;
                logToFile(`[DELETE] AVISO: ${warnMsg}`);
                console.warn(`[DELETE] ${warnMsg}`);
                io.emit('existing-servers', await getExistingServers());
                return res.status(200).json({ success: true, message: `Servidor '${serverName}' não encontrado, removido da lista.` });
            }

            logToFile(`[DELETE] A pasta '${serverName}' existe. Tentando deletar com rimraf...`);
            await rimraf(serverPath);
            logToFile(`[DELETE] Operação rimraf concluída para '${serverName}'. Verificando se a pasta ainda existe.`);

            const stillExists = fs.existsSync(serverPath);
            if (stillExists) {
                const errorMsg = `A pasta '${serverName}' ainda existe após a tentativa de exclusão.`;
                logToFile(`[DELETE] FALHA: ${errorMsg}`);
                console.error(`[DELETE] ${errorMsg}`);
                throw new Error('A exclusão falhou, a pasta ainda está presente.');
            }

            logToFile(`[DELETE] SUCESSO: Servidor '${serverName}' deletado.`);
            console.log(`[DELETE] Servidor '${serverName}' deletado com sucesso.`);
            io.emit('existing-servers', await getExistingServers());
            res.status(200).json({ success: true, message: `Servidor '${serverName}' deletado com sucesso.` });

        } catch (error) {
            const errorMsg = `Erro catastrófico ao deletar a pasta do servidor '${serverName}'. Erro: ${error.message}`;
            logToFile(`[DELETE] ERRO FATAL: ${errorMsg}`);
            console.error(`[DELETE] ${errorMsg}`, error);
            res.status(500).json({ 
                success: false, 
                message: 'Erro interno ao tentar deletar a pasta do servidor. Verifique o delete_log.txt para detalhes.',
                error: error.message
            });
        }
    });

    // --- Handlers do Socket.IO ---
    io.on('connection', (socket) => {
        console.log('Cliente conectado via Socket.IO');
        sendInitialServerList(socket);
        
        if (scriptProcess && activeServerDir) {
            socket.emit('script-started', activeServerDir);
        }

        socket.on('get-initial-data', () => {
            sendInitialServerList(socket);
            if (scriptProcess && activeServerDir) {
                socket.emit('script-started', activeServerDir);
            }
        });

        socket.on('get-versions-for-type', async (serverType) => {
            let versions = [];
            try {
                if (serverType === 'vanilla') versions = await getVanillaVersions();
                else if (serverType === 'paper') versions = await getPaperVersions();
                else if (serverType === 'spigot') versions = await getSpigotVersions();
                else if (serverType === 'forge') versions = await getForgeVersions();
                else if (serverType === 'purpur') versions = await getPurpurVersions();
                else if (serverType === 'neoforge') versions = await getNeoForgeVersions();
                else if (serverType === 'fabric') versions = await getFabricVersions();
                socket.emit('version-list', { type: serverType, versions });
            } catch (error) {
                console.error(`Error fetching versions for ${serverType}:`, error);
                socket.emit('creation-status', `Erro ao buscar versões para ${serverType}.`);
            }
        });

        socket.on('create-server', async ({ serverName, versionName, serverType }) => {
            const serverDir = path.join(__dirname, serverName);
            try {
                socket.emit('creation-status', `Iniciando criação do servidor '${serverName}'...`);
                if (fs.existsSync(serverDir)) {
                    throw new Error(`O diretório '${serverName}' já existe.`);
                }
                socket.emit('creation-status', `Criando diretório: ${serverName}`);
                await fsp.mkdir(serverDir, { recursive: true });
    
                let startCommand;
                const jdkPackageForRunning = getJdkPackage(versionName);
                socket.emit('creation-status', `Usando pacote JDK para execução: ${jdkPackageForRunning}.`);
    
                if (['forge', 'neoforge'].includes(serverType)) {
                    const friendlyName = serverType === 'neoforge' ? 'NeoForge' : 'Forge';
                    const mavenUrl = serverType === 'neoforge' ? neoForgeMavenUrl : forgeMavenUrl;
                    const installerFilename = `${serverType}-${versionName}-installer.jar`;
                    const finalDownloadUrl = `${mavenUrl}${versionName}/${installerFilename}`;
                    const installerPath = path.join(serverDir, installerFilename);
    
                    socket.emit('creation-status', `Baixando o instalador do ${friendlyName}...`);
                    await new Promise((resolve, reject) => {
                        const curl = spawn('curl', ['-L', '-o', installerPath, finalDownloadUrl]);
                        curl.on('close', (code) => code === 0 ? resolve() : reject(new Error(`Falha no download do instalador (código: ${code}).`)));
                    });
    
                    socket.emit('creation-status', `Executando o instalador do servidor com ${jdkPackageForRunning}...`);
                    await new Promise((resolve, reject) => {
                        const installerCmd = `java -jar ${installerFilename} --installServer`;
                        const installerProcess = spawn('nix-shell', ['-p', jdkPackageForRunning, '--run', installerCmd], { cwd: serverDir });
                        installerProcess.stdout.on('data', (data) => socket.emit('creation-status', data.toString()));
                        installerProcess.stderr.on('data', (data) => socket.emit('creation-status', `STDERR: ${data.toString()}`));
                        installerProcess.on('close', (code) => code === 0 ? resolve() : reject(new Error(`O instalador falhou (código: ${code}).`)));
                    });
                    await fsp.unlink(installerPath);

                    socket.emit('creation-status', 'Procurando pelo script de inicialização run.sh...');
                    const files = await fsp.readdir(serverDir);
                    const runScript = files.find(f => f.match(/^run\.sh$/));

                    if (!runScript) {
                        throw new Error(`A instalação do ${friendlyName} falhou. O script 'run.sh' não foi encontrado.`);
                    }

                    const runScriptPath = path.join(serverDir, runScript);
                    socket.emit('creation-status', `Adicionando o nix-shell ao script ${runScript}...`);
                    let runScriptContent = await fsp.readFile(runScriptPath, 'utf-8');
                    if (!runScriptContent.includes('nix-shell')) {
                        const shebang = `#!/usr/bin/env nix-shell\n#!nix-shell -i bash -p ${jdkPackageForRunning}\n\n`;
                        if (runScriptContent.startsWith('#!')) {
                            runScriptContent = runScriptContent.substring(runScriptContent.indexOf('\n') + 1);
                        }
                        await fsp.writeFile(runScriptPath, shebang + runScriptContent);
                        socket.emit('creation-status', `Nix-shell com ${jdkPackageForRunning} foi adicionado ao ${runScript}.`);
                    }

                    socket.emit('creation-status', `Script 'run.sh' encontrado. Configurando inicialização...`);
                    await fsp.chmod(runScriptPath, '755');
                    startCommand = `./${runScript} nogui`;

                } else if (serverType === 'fabric') {
                    const installerInfo = await axios.get(`${fabricMetaUrl}/installer`);
                    const installerUrl = installerInfo.data[0].url;
                    const installerFilename = 'fabric-installer.jar';
                    const installerPath = path.join(serverDir, installerFilename);
    
                    socket.emit('creation-status', `Baixando o instalador do Fabric...`);
                     await new Promise((resolve, reject) => {
                        const curl = spawn('curl', ['-L', '-o', installerPath, installerUrl]);
                        curl.on('close', (code) => code === 0 ? resolve() : reject(new Error('Falha no download do instalador do Fabric.')));
                    });
    
                    socket.emit('creation-status', `Executando o instalador do servidor...`);
                    await new Promise((resolve, reject) => {
                        const installerCmd = `java -jar ${installerFilename} server -mcversion ${versionName} -downloadMinecraft`;
                        const installerProcess = spawn('nix-shell', ['-p', jdkPackageForRunning, '--run', installerCmd], { cwd: serverDir });
                        installerProcess.stdout.on('data', (data) => socket.emit('creation-status', data.toString()));
                        installerProcess.stderr.on('data', (data) => socket.emit('creation-status', `STDERR: ${data.toString()}`));
                        installerProcess.on('close', (code) => code === 0 ? resolve() : reject(new Error('O instalador do Fabric falhou.')));
                    });
    
                    await fsp.unlink(installerPath);
                    const serverJarName = 'fabric-server-launch.jar';
                    if (!fs.existsSync(path.join(serverDir, serverJarName))) {
                        throw new Error(`A instalação do Fabric falhou. O arquivo ${serverJarName} não foi criado.`);
                    }
                    startCommand = `java -Xms2G -Xmx4G -jar ${serverJarName} nogui`;
    
                } else { // Lógica para Paper, Purpur, Spigot, Vanilla
                    let serverJarName = 'server.jar';
                    let downloadUrl;
    
                    if (serverType === 'purpur') {
                        serverJarName = `purpur-${versionName}.jar`;
                        downloadUrl = `${purpurApiUrl}/${versionName}/latest/download`;
                    } else if (serverType === 'paper') {
                        const buildsResponse = await axios.get(`${paperApiUrl}/versions/${versionName}/builds`);
                        const latestBuild = buildsResponse.data.builds.pop();
                        if (!latestBuild) throw new Error(`Nenhuma compilação encontrada para Paper ${versionName}.`);
                        serverJarName = latestBuild.downloads.application.name;
                        downloadUrl = `${paperApiUrl}/versions/${versionName}/builds/${latestBuild.build}/downloads/${serverJarName}`;
                    } else if (serverType === 'vanilla') {
                        const response = await axios.get(mojangVersionsUrl);
                        const versionMetaUrl = response.data.versions.find(v => v.id === versionName)?.url;
                        if (!versionMetaUrl) throw new Error(`URL de metadados para Vanilla ${versionName} não encontrada.`);
                        const metaResponse = await axios.get(versionMetaUrl);
                        downloadUrl = metaResponse.data.downloads.server.url;
                    } else if (serverType === 'spigot') {
                        serverJarName = `spigot-${versionName}.jar`;
                        downloadUrl = spigotDownloadUrl.replace('[version]', versionName);
                    }
    
                    if (!downloadUrl) throw new Error('URL de download do JAR não pôde ser determinada.');
                    
                    const finalJarPath = path.join(serverDir, serverJarName);
                    socket.emit('creation-status', `Baixando ${serverJarName}...`);
                    await new Promise((resolve, reject) => {
                        const curl = spawn('curl', ['-L', '-o', finalJarPath, downloadUrl]);
                        curl.on('close', (code) => code === 0 ? resolve() : reject(new Error('Falha no download do JAR do servidor.')));
                    });
                    startCommand = `java -Xms2G -Xmx4G -jar ${serverJarName} nogui`;
                }
    
                socket.emit('creation-status', 'Aceitando o EULA...');
                await fsp.writeFile(path.join(serverDir, 'eula.txt'), 'eula=true');
    
                socket.emit('creation-status', 'Criando script de inicialização (start.sh)...');
                const startScriptContent = createStartScript(startCommand, jdkPackageForRunning);
                const startScriptPath = path.join(serverDir, 'start.sh');
                await fsp.writeFile(startScriptPath, startScriptContent);
                await fsp.chmod(startScriptPath, '755');
                
                socket.emit('creation-status', 'Copiando executável do túnel (playit.gg)...');
                const playitOriginPath = path.join(__dirname, playitExecutableName);
                if (fs.existsSync(playitOriginPath)) {
                    const playitDestPath = path.join(serverDir, playitExecutableName);
                    await fsp.copyFile(playitOriginPath, playitDestPath);
                    await fsp.chmod(playitDestPath, '755');
                } else {
                     socket.emit('creation-status', 'AVISO: O executável playit.gg não foi encontrado na raiz do projeto. O túnel não funcionará.');
                }
    
                socket.emit('creation-status', `\nServidor '${serverName}' criado com sucesso!`);
                io.emit('existing-servers', await getExistingServers());
    
            } catch (error) {
                console.error('[CREATE-SERVER] FATAL ERROR:', error);
                socket.emit('creation-status', `\nERRO FATAL: ${error.message}\nLimpando arquivos...`);
                try { await rimraf(serverDir); } catch (e) { console.error('Falha ao limpar o diretório do servidor após erro:', e); }
                io.emit('existing-servers', await getExistingServers());
            }
        });
        
        socket.on('start-script', ({ serverDir }) => {
            if (scriptProcess) {
                socket.emit('terminal-output', `\n--- Um servidor já está em execução. Pare o servidor atual antes de iniciar outro. ---\n`);
                return;
            }
            if (!serverDir) {
                socket.emit('terminal-output', `\n--- Nenhum servidor selecionado. ---\n`);
                return;
            }
            startScriptProcess(socket, serverDir);
        });

        socket.on('stop-script', () => {
            if (!scriptProcess) {
                 socket.emit('terminal-output', `\n--- Nenhum servidor em execução para parar. ---\n`);
                 return;
            }
            stopServerProcess();
        });
        
        socket.on('restart-script', () => {
            if (!scriptProcess || !activeServerDir) {
                socket.emit('terminal-output', `\n--- Nenhum servidor em execução para reiniciar. ---\n`);
                return;
            }
            const serverToRestart = activeServerDir;
            io.emit('terminal-output', `\n--- Reiniciando o servidor '${serverToRestart}'... ---\n`);
            stopServerProcess(() => {
                setTimeout(() => {
                    startScriptProcess(socket, serverToRestart);
                }, 2000);
            });
        });
        
        socket.on('terminal-command', (command) => {
            if (scriptProcess && scriptProcess.stdin) {
                scriptProcess.stdin.write(command + "\n");
            } else {
                socket.emit('terminal-output', `\n--- Nenhum servidor em execução para enviar comandos. ---\n`);
            }
        });

        socket.on('disconnect', () => console.log('Cliente desconectado do Socket.IO'));
    });
    
    app.all('*', (req, res) => {
        return handle(req, res);
    });

    server.listen(PORT, (err) => {
        if (err) {
            logToFile(`[SERVIDOR] ERRO AO INICIAR: ${err.message}`);
            throw err;
        }
        logToFile(`[SERVIDOR] Servidor unificado pronto em http://localhost:${PORT}`);
        console.log(`> Servidor unificado pronto em http://localhost:${PORT}`);
    });
}

main();
