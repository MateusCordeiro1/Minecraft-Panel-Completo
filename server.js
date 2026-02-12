const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const next = require('next');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const fsp = require('fs').promises;
const axios = require('axios');
const { rimraf } = require('rimraf');
const multer = require('multer');

const dev = process.env.NODE_ENV !== 'production';
const nextApp = next({ dev, dir: __dirname });
const handle = nextApp.getRequestHandler();

const PORT = process.env.PORT || 3000;
const LOG_FILE = path.join(__dirname, 'delete_log.txt');
const BASE_DIR = __dirname;

let scriptProcess = null;
let activeServerDir = null;

// --- Funções de Logging e Utilitários ---
const logToFile = (message) => {
    const timestamp = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    fs.appendFileSync(LOG_FILE, `[${timestamp}] ${message}\n`);
};

logToFile('--- INICIANDO O SERVIDOR ---');

const getExistingServers = () => {
    try {
        const allEntries = fs.readdirSync(BASE_DIR, { withFileTypes: true });
        const ignored = ['.next', 'node_modules', 'public', 'src', '.git', 'app', 'postcss.config.js', 'tailwind.config.ts'];
        return allEntries
            .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !ignored.includes(entry.name))
            .map(entry => entry.name);
    } catch (error) {
        logToFile(`[ERROR] Falha ao ler diretórios de servidores: ${error.message}`);
        return [];
    }
};

// --- URLs de API para Versões ---
const mojangVersionsUrl = 'https://launchermeta.mojang.com/mc/game/version_manifest.json';
const paperApiUrl = 'https://api.papermc.io/v2/projects/paper';
const purpurApiUrl = 'https://api.purpurmc.org/v2/purpur';
const spigotApiUrl = 'https://hub.spigotmc.org/versions/';
const forgePromotionsUrl = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const fabricMetaUrl = 'https://meta.fabricmc.net/v2/versions';
const neoForgeMavenUrl = 'https://maven.neoforged.net/releases/net/neoforged/neoforge/';
const neoForgeMetadataUrl = `${neoForgeMavenUrl}maven-metadata.xml`;

const upload = multer({ storage: multer.memoryStorage() });

function getSafePath(serverName, relativePath = '') {
    if (!serverName || serverName.includes('..') || serverName.includes('/')) {
        throw new Error('Nome de servidor inválido.');
    }
    const serverDir = path.join(BASE_DIR, serverName);
    try {
        const stats = fs.statSync(serverDir);
        if (!stats.isDirectory()) {
            throw new Error(`O diretório base do servidor '${serverName}' não é válido.`);
        }
    } catch (e) {
        if (e.code === 'ENOENT') {
            throw new Error(`O diretório do servidor '${serverName}' não foi encontrado.`);
        }
        throw e;
    }
    const fullPath = path.join(serverDir, relativePath);
    const resolvedPath = path.resolve(fullPath);
    const resolvedServerDir = path.resolve(serverDir);
    if (!resolvedPath.startsWith(resolvedServerDir)) {
        throw new Error('Acesso a diretório fora do limite do servidor não é permitido.');
    }
    return fullPath;
}

// --- Função Principal ---
async function main() {
    await nextApp.prepare();
    const app = express();
    const server = http.createServer(app);
    const io = socketIo(server);
    app.use(express.json());

    // --- Funções de busca de versão (assíncronas) ---
    const getVanillaVersions = async () => axios.get(mojangVersionsUrl).then(res => res.data.versions.map(v => v.id));
    const getPaperVersions = async () => axios.get(paperApiUrl).then(res => res.data.versions.reverse());
    const getPurpurVersions = async () => axios.get(purpurApiUrl).then(res => res.data.versions.reverse());
    const getFabricVersions = async () => axios.get(`${fabricMetaUrl}/game`).then(res => res.data.filter(v => v.stable).map(v => v.version));
    const getSpigotVersions = async () => {
        const response = await axios.get(spigotApiUrl);
        const regex = /<a href="([0-9]+\.[0-9]+(\.[0-9]+)?)\.json">/g;
        const matches = [...response.data.matchAll(regex)];
        return [...new Set(matches.map(m => m[1]))].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    };
    const getForgeVersions = async () => {
        const response = await axios.get(forgePromotionsUrl);
        const promos = response.data.promos;
        return Array.from(new Set(Object.keys(promos).map(k => k.split('-')[0]))).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    };
    const getNeoForgeVersions = async () => {
        const response = await axios.get(neoForgeMetadataUrl);
        const versionRegex = /<version>(.*?)<\/version>/g;
        const matches = [...response.data.matchAll(versionRegex)];
        return matches.map(m => m[1]).filter(v => !v.includes('snapshot')).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    };

    // --- API Router (File Manager & Server Deletion) ---
    const apiRouter = express.Router();
    app.use('/api', apiRouter);

    apiRouter.delete('/delete/:serverName', async (req, res) => {
        const { serverName } = req.params;
        if (!serverName || serverName.includes('..') || serverName.includes('/')) {
            return res.status(400).json({ message: 'Nome de servidor inválido.' });
        }
        const serverPath = path.join(BASE_DIR, serverName);
        try {
            if (fs.existsSync(serverPath)) {
                await rimraf(serverPath);
                logToFile(`[DELETE] SUCESSO: Servidor '${serverName}' deletado.`);
                io.emit('existing-servers', getExistingServers()); // Notifica todos os clientes
                res.json({ success: true, message: `Servidor '${serverName}' deletado com sucesso.` });
            } else {
                res.status(404).json({ message: `Servidor '${serverName}' não encontrado.` });
            }
        } catch (error) {
            logToFile(`[DELETE] ERRO ao deletar servidor '${serverName}': ${error.message}`);
            res.status(500).json({ message: `Erro ao deletar servidor: ${error.message}` });
        }
    });
    
    // Rotas do Gerenciador de Arquivos (copiadas da versão anterior)
    apiRouter.get('/files/list/:serverName', async (req, res) => {
        try {
            const { serverName } = req.params;
            const { path: relativePath = '' } = req.query;
            const safePath = getSafePath(serverName, relativePath);
            const entries = await fsp.readdir(safePath, { withFileTypes: true });
            const files = await Promise.all(entries.map(async (e) => {
                const itemPath = path.join(safePath, e.name);
                const stats = await fsp.stat(itemPath).catch(() => null);
                return {
                    name: e.name,
                    isDirectory: e.isDirectory(),
                    size: stats ? stats.size : 0,
                    lastModified: stats ? stats.mtime.toISOString() : new Date().toISOString(),
                };
            }));
            res.json(files.sort((a, b) => (b.isDirectory - a.isDirectory) || a.name.localeCompare(b.name)));
        } catch (error) {
            res.status(500).json({ error: true, message: error.message });
        }
    });
    // ... (incluindo get, save, create-folder, delete, rename, upload) ...
    apiRouter.get('/files/get/:serverName', async (req, res) => {
        try {
            const { serverName } = req.params;
            const { path: relativePath } = req.query;
            if (!relativePath) return res.status(400).json({ error: true, message: 'O caminho do arquivo é obrigatório.' });
            const safePath = getSafePath(serverName, relativePath);
            const stat = await fsp.stat(safePath);
            if (stat.isDirectory()) return res.status(400).json({ error: true, message: 'O caminho especificado é um diretório.' });
            const content = await fsp.readFile(safePath, 'utf-8');
            res.json({ content });
        } catch (error) {
            res.status(500).json({ error: true, message: error.message });
        }
    });

    apiRouter.post('/files/save/:serverName', async (req, res) => {
        try {
            const { serverName } = req.params;
            const { path: relativePath, content } = req.body;
            if (!relativePath || content === undefined) return res.status(400).json({ error: true, message: 'Caminho e conteúdo são obrigatórios.' });
            const safePath = getSafePath(serverName, relativePath);
            if (fs.existsSync(safePath) && fs.statSync(safePath).isDirectory()) {
                 return res.status(400).json({ error: true, message: 'Não é possível salvar um arquivo com o mesmo nome de um diretório.' });
            }
            await fsp.writeFile(safePath, content, 'utf-8');
            res.json({ success: true, message: 'Arquivo salvo com sucesso.' });
        } catch (error) {
            res.status(500).json({ error: true, message: error.message });
        }
    });

    apiRouter.post('/files/create-folder/:serverName', async (req, res) => {
        try {
            const { serverName } = req.params;
            const { path: relativePath = '', folderName } = req.body;
            if (!folderName || folderName.includes('/') || folderName.includes('..')) return res.status(400).json({ error: true, message: 'Nome de pasta inválido.' });
            const safeBasePath = getSafePath(serverName, relativePath);
            const newFolderPath = path.join(safeBasePath, folderName);
            if (fs.existsSync(newFolderPath)) return res.status(409).json({ error: true, message: `O item '${folderName}' já existe.` });
            await fsp.mkdir(newFolderPath);
            res.json({ success: true, message: `Pasta '${folderName}' criada.` });
        } catch (error) {
            res.status(500).json({ error: true, message: error.message });
        }
    });

    apiRouter.post('/files/delete/:serverName', async (req, res) => {
        try {
            const { serverName } = req.params;
            const { path: itemPath } = req.body;
            if (itemPath === undefined || itemPath === '') return res.status(400).json({ error: true, message: 'O caminho do item é obrigatório e não pode ser a raiz.' });
            const safePath = getSafePath(serverName, itemPath);
            await rimraf(safePath);
            res.json({ success: true, message: `Item '${path.basename(itemPath)}' deletado.` });
        } catch (error) {
            res.status(500).json({ error: true, message: error.message });
        }
    });

    apiRouter.post('/files/rename/:serverName', async (req, res) => {
        try {
            const { serverName } = req.params;
            const { oldPath, newName } = req.body;
            if (!oldPath || !newName || newName.includes('/') || newName.includes('..')) return res.status(400).json({ error: true, message: 'Nome antigo ou novo inválido.' });
            const safeOldPath = getSafePath(serverName, oldPath);
            const safeNewPath = path.join(path.dirname(safeOldPath), newName);
            if (fs.existsSync(safeNewPath)) return res.status(409).json({ error: true, message: `O item '${newName}' já existe.` });
            await fsp.rename(safeOldPath, safeNewPath);
            res.json({ success: true, message: 'Item renomeado com sucesso.' });
        } catch (error) {
            res.status(500).json({ error: true, message: error.message });
        }
    });

    apiRouter.post('/files/upload/:serverName', upload.array('files'), async (req, res) => {
        try {
            const { serverName } = req.params;
            const { path: relativePath = '' } = req.body;
            if (!req.files || req.files.length === 0) return res.status(400).json({ error: true, message: 'Nenhum arquivo enviado.' });
            const safeDestDir = getSafePath(serverName, relativePath);
            for (const file of req.files) {
                const finalPath = path.join(safeDestDir, file.originalname);
                if (fs.existsSync(finalPath)) {
                    logToFile(`[UPLOAD] Overwriting file: ${finalPath}`);
                }
                await fsp.writeFile(finalPath, file.buffer);
            }
            res.json({ success: true, message: `${req.files.length} arquivo(s) enviado(s) com sucesso.` });
        } catch (error) {
            res.status(500).json({ error: true, message: `Falha no upload: ${error.message}` });
        }
    });

    // --- Lógica do Socket.IO (Restaurada e Completa) ---
    io.on('connection', (socket) => {
        logToFile(`[CONNECTION] Cliente conectado: ${socket.id}`);

        socket.on('get-initial-data', () => {
            socket.emit('existing-servers', getExistingServers());
            if (scriptProcess) {
                socket.emit('script-started', activeServerDir);
            }
        });

        socket.on('get-versions-for-type', async (type) => {
            logToFile(`[VERSIONS] Buscando versões para o tipo: ${type}`);
            let versions = [];
            try {
                switch (type) {
                    case 'vanilla': versions = await getVanillaVersions(); break;
                    case 'paper': versions = await getPaperVersions(); break;
                    case 'purpur': versions = await getPurpurVersions(); break;
                    case 'spigot': versions = await getSpigotVersions(); break;
                    case 'forge': versions = await getForgeVersions(); break;
                    case 'fabric': versions = await getFabricVersions(); break;
                    case 'neoforge': versions = await getNeoForgeVersions(); break;
                }
                socket.emit('version-list', { type, versions });
            } catch (error) {
                logToFile(`[VERSIONS] Erro ao buscar versões para ${type}: ${error.message}`);
                socket.emit('version-list', { type, versions: [] }); // Envia lista vazia em caso de erro
            }
        });

        socket.on('create-server', ({ serverName, versionName, serverType }) => {
            const scriptPath = path.join(__dirname, 'create_server.sh');
            const creationProcess = spawn('bash', [scriptPath, serverName, versionName, serverType], { cwd: BASE_DIR });

            creationProcess.stdout.on('data', data => socket.emit('creation-status', data.toString()));
            creationProcess.stderr.on('data', data => socket.emit('creation-status', `ERRO: ${data.toString()}`));
            creationProcess.on('close', code => {
                socket.emit('creation-status', `\n\nProcesso de criação finalizado com código ${code}.`);
                if (code === 0) {
                    io.emit('existing-servers', getExistingServers());
                }
            });
        });
        
        socket.on('start-script', ({ serverDir }) => {
            if (scriptProcess) {
                socket.emit('terminal-output', '\nAVISO: Um servidor já está em execução.\n');
                return;
            }
            activeServerDir = serverDir;
            const serverPath = path.join(BASE_DIR, serverDir);
            const runScriptPath = path.join(serverPath, 'run.sh');

            if (!fs.existsSync(runScriptPath)) {
                io.emit('terminal-output', `\nERRO: O arquivo 'run.sh' não foi encontrado no diretório '${serverDir}'.\n`);
                return;
            }

            scriptProcess = spawn('bash', [runScriptPath], { cwd: serverPath });
            io.emit('script-started', serverDir);

            scriptProcess.stdout.on('data', data => io.emit('terminal-output', data.toString()));
            scriptProcess.stderr.on('data', data => io.emit('terminal-output', data.toString())); // Enviar stderr também

            scriptProcess.on('close', () => {
                io.emit('script-stopped');
                scriptProcess = null;
                activeServerDir = null;
            });
        });

        socket.on('stop-script', () => {
            if (scriptProcess) {
                scriptProcess.stdin.write('stop\n');
                setTimeout(() => {
                    if (scriptProcess) scriptProcess.kill('SIGKILL');
                }, 10000);
            }
        });
        
        socket.on('restart-script', () => {
             if (scriptProcess && activeServerDir) {
                const serverToRestart = activeServerDir;
                scriptProcess.stdin.write('stop\n');
                const checkStop = setInterval(() => {
                    if (!scriptProcess) {
                        clearInterval(checkStop);
                        io.emit('terminal-output', '\n--- REINICIANDO SERVIDOR ---\n');
                        socket.emit('start-script', { serverDir: serverToRestart });
                    }
                }, 500);
             }
        });

        socket.on('terminal-command', (command) => {
            if (scriptProcess) {
                scriptProcess.stdin.write(command + '\n');
            }
        });

        socket.on('disconnect', () => {
            logToFile(`[CONNECTION] Cliente desconectado: ${socket.id}`);
        });
    });

    // --- Rota Final e Inicialização do Servidor ---
    app.all('*', (req, res) => handle(req, res));
    server.listen(PORT, (err) => {
        if (err) throw err;
        console.log(`> Servidor pronto em http://localhost:${PORT}`);
        logToFile(`[SERVIDOR] Servidor unificado pronto em http://localhost:${PORT}`);
    });
}

main().catch(err => {
    console.error('Erro ao iniciar o servidor:', err);
    logToFile(`[SERVIDOR] FATAL: Erro ao iniciar: ${err.stack}`);
    process.exit(1);
});
