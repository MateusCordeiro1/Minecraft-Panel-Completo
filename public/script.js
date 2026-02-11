document.addEventListener('DOMContentLoaded', () => {
    // --- Socket.IO Setup ---
    const socket = io({ 
        reconnectionAttempts: 15,
        reconnectionDelay: 2000,
        reconnectionDelayMax: 10000,
        timeout: 20000,
        transports: ['websocket', 'polling']
    });

    // --- Seletores de Elementos ---
    const startButton = document.getElementById('startButton');
    const stopButton = document.getElementById('stopButton');
    const restartButton = document.getElementById('restartButton');
    const deleteServerBtn = document.getElementById('deleteServerBtn');
    const terminal = document.getElementById('terminal');
    const serverSelector = document.getElementById('serverSelector');
    const serverTypeSelector = document.getElementById('serverTypeSelector');
    const versionSelector = document.getElementById('versionSelector');
    const serverNameInput = document.getElementById('serverNameInput');
    const createServerForm = document.getElementById('createServerForm');
    const serverIpElement = document.getElementById('serverIp');
    const copyIpButton = document.getElementById('copyIpButton');
    const commandInput = document.getElementById('commandInput');
    const sendCommandBtn = document.getElementById('sendCommandBtn');
    const hostStatusDot = document.querySelector('.chip .dot');
    const hostStatusText = document.querySelector('.chip span');

    // --- Variáveis de Estado ---
    let serverRunning = false;
    let activeServerName = null;
    let versionFetchTimeout;

    // --- Funções Principais ---
    const updateButtonStates = (isRunning, serverName) => {
        serverRunning = isRunning;
        activeServerName = isRunning ? serverName : null;

        startButton.disabled = isRunning;
        stopButton.disabled = !isRunning;
        restartButton.disabled = !isRunning;
        deleteServerBtn.disabled = isRunning || !serverSelector.value;
        serverSelector.disabled = isRunning;
        commandInput.disabled = !isRunning;
        sendCommandBtn.disabled = !isRunning;
        createServerForm.querySelector('button').disabled = isRunning;

        if (isRunning) {
            startButton.textContent = `Rodando: ${serverName}`;
            serverIpElement.textContent = 'Aguarde, o IP aparecerá em breve...';
        } else {
            startButton.textContent = '▶ Iniciar';
            serverIpElement.textContent = 'parado';
        }
    };

    const getSelectedServer = () => serverSelector.value;

    const sendCommand = () => {
        const command = commandInput.value.trim();
        if (command && serverRunning) {
            socket.emit('terminal-command', command);
            commandInput.value = '';
        }
    };

    const clearTerminal = (text = 'O status da criação aparecerá aqui') => {
        terminal.textContent = text;
    };

    const fetchVersionsForType = (serverType) => {
        clearTimeout(versionFetchTimeout);
        versionSelector.innerHTML = '<option value="">Carregando...</option>';
        versionSelector.disabled = true;

        versionFetchTimeout = setTimeout(() => {
            if (versionSelector.disabled) {
                versionSelector.innerHTML = '<option value="">Falha ao buscar. Tente de novo.</option>';
            }
        }, 10000); // Timeout de 10 segundos

        console.log(`[Socket] Pedindo versões para o tipo: ${serverType}`);
        socket.emit('get-versions-for-type', serverType);
    };
    
    const requestInitialData = () => {
        console.log('[Socket] Pedindo dados iniciais do servidor...');
        socket.emit('get-initial-data');
        fetchVersionsForType(serverTypeSelector.value);
    };

    // --- Listeners de Eventos da UI ---
    serverTypeSelector.addEventListener('change', (e) => {
        fetchVersionsForType(e.target.value);
    });

    createServerForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const serverName = serverNameInput.value.trim();
        const versionName = versionSelector.value;
        const serverType = serverTypeSelector.value;

        if (!serverName || !versionName || !serverType) {
            alert('Por favor, selecione um tipo, uma versão e digite um nome para o servidor.');
            return;
        }
        if (serverRunning) {
            alert('Pare o servidor atual antes de criar um novo.');
            return;
        }
        terminal.textContent = `Iniciando criação do servidor '${serverName}' (Tipo: ${serverType}, Versão: ${versionName})...`;
        socket.emit('create-server', { serverName, versionName, serverType });
        serverNameInput.value = '';
    });

    startButton.addEventListener('click', () => {
        const serverDir = getSelectedServer();
        if (!serverDir) {
            alert("Por favor, selecione um servidor para iniciar!");
            return;
        }
        if (serverRunning) return;
        clearTerminal(`Enviando comando para iniciar o servidor '${serverDir}'...`);
        socket.emit('start-script', { serverDir });
    });

    stopButton.addEventListener('click', () => socket.emit('stop-script'));
    restartButton.addEventListener('click', () => socket.emit('restart-script'));

    deleteServerBtn.addEventListener('click', async () => {
        const serverName = getSelectedServer();
        if (!serverName) {
            alert('Por favor, selecione um servidor para deletar.');
            return;
        }
        if (serverRunning) {
            alert('Você não pode deletar um servidor que está em execução. Pare-o primeiro.');
            return;
        }
        if (confirm(`Você tem CERTEZA que quer deletar o servidor '${serverName}'? Esta ação é irreversível.`)) {
            try {
                const response = await fetch(`/api/delete/${serverName}`, { method: 'DELETE' });
    
                if (!response.ok) {
                    let errorMessage = `Erro HTTP ${response.status}: ${response.statusText}`;
                    try {
                        const errorResult = await response.json();
                        errorMessage += `\nDetalhes: ${errorResult.message || 'Nenhum detalhe adicional.'}`;
                    } catch (e) {
                        try {
                            const textError = await response.text();
                            errorMessage += `\nResposta do servidor: ${textError}`;
                        } catch (textE){
                             errorMessage += '\nNão foi possível ler a resposta do servidor.';
                        }
                    }
                    alert(`Falha ao deletar o servidor.\n${errorMessage}`);
                    console.error('Error deleting server:', errorMessage);
                    return;
                }
    
                const result = await response.json();
    
                if (result.success) {
                    alert(`Servidor '${serverName}' deletado com sucesso.`);
                    clearTerminal(`O servidor '${serverName}' foi deletado.`);
                    serverSelector.innerHTML = '';
                    socket.emit('get-initial-data');
                } else {
                    alert(`Falha ao deletar o servidor: ${result.message || 'Erro desconhecido.'}`);
                }
    
            } catch (error) {
                console.error('Error deleting server (catch geral):', error);
                alert(`Ocorreu um erro de comunicação ao tentar deletar o servidor.\nVerifique o console (F12) para mais detalhes.`);
            }
        }
    });

    copyIpButton.addEventListener('click', () => {
        const ip = serverIpElement.textContent;
        if (ip && ip !== 'parado' && ip !== 'Aguarde, o IP aparecerá em breve...') {
            navigator.clipboard.writeText(ip)
                .then(() => alert(`IP "${ip}" copiado!`))
                .catch(err => console.error('Falha ao copiar o IP:', err));
        }
    });

    sendCommandBtn.addEventListener('click', sendCommand);
    commandInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendCommand(); });

    // --- Handlers do Socket.IO ---
    socket.on('connect', () => {
        console.log(`[Socket] Conectado ao backend com ID: ${socket.id}`);
        hostStatusDot.style.backgroundColor = '#4caf50'; // Verde
        hostStatusText.innerHTML = 'Status do Host: <strong>Online</strong>';
        requestInitialData(); // Pede os dados assim que conecta
    });

    socket.on('disconnect', (reason) => {
        console.warn(`[Socket] Desconectado: ${reason}`);
        terminal.textContent += `\n\n--- [AVISO] DESCONECTADO DO PAINEL. TENTANDO RECONECTAR... ---`;
        hostStatusDot.style.backgroundColor = '#f44336'; // Vermelho
        hostStatusText.innerHTML = 'Status do Host: <strong>Offline</strong>';
        updateButtonStates(false, null);
    });

    socket.on('reconnect_attempt', (attempt) => {
        console.log(`[Socket] Tentativa de reconexão #${attempt}`);
        hostStatusText.innerHTML = 'Status do Host: <strong>Reconectando...</strong>';
    });
    
    socket.on('connect_error', (error) => {
        console.error(`[Socket] Erro de conexão: ${error.message}`);
        hostStatusDot.style.backgroundColor = '#f44336';
        hostStatusText.innerHTML = 'Status do Host: <strong>Erro</strong>';
    });

    socket.on('version-list', (data) => {
        clearTimeout(versionFetchTimeout);
        const { versions, type } = data;
        console.log(`[Socket] Lista de versões recebida para '${type}'.`);

        if (type !== serverTypeSelector.value) return;

        versionSelector.innerHTML = ''; 
        if (versions && versions.length > 0) {
            versionSelector.appendChild(new Option('Selecione uma versão', ''));
            versions.forEach(v => {
                const option = (typeof v === 'object') ? new Option(v.text, v.value) : new Option(v, v);
                versionSelector.appendChild(option);
            });
        } else {
            versionSelector.appendChild(new Option('Nenhuma versão encontrada', ''));
        }
        versionSelector.disabled = false;
    });

    socket.on('existing-servers', (servers) => {
        const currentServer = getSelectedServer();
        serverSelector.innerHTML = '';
        serverSelector.appendChild(new Option('Selecione um servidor', ''));
        servers.forEach(s => serverSelector.appendChild(new Option(s, s)));
        
        if (servers.includes(currentServer)) {
            serverSelector.value = currentServer;
        }
        deleteServerBtn.disabled = serverRunning || !serverSelector.value;
    });

    socket.on('creation-status', (data) => {
        if (terminal.textContent.startsWith('O status da criação aparecerá aqui') || terminal.textContent.startsWith('Iniciando criação do servidor')) {
            terminal.textContent = '';
        }
        terminal.textContent += `${data}`;
        terminal.scrollTop = terminal.scrollHeight;
    });

    socket.on('terminal-output', (data) => {
        const playitUrlMatch = data.match(/(https?:\/\/[-a-zA-Z0-9.]*\.playit\.gg)/);
        if (playitUrlMatch) {
            const url = new URL(playitUrlMatch[0]);
            serverIpElement.textContent = url.hostname;
        }
        if (terminal.textContent.startsWith('O status da criação aparecerá aqui') || terminal.textContent.startsWith('Enviando comando para')) {
            terminal.textContent = '';
        }
        terminal.textContent += data;
        terminal.scrollTop = terminal.scrollHeight;
    });

    socket.on('script-started', (serverName) => {
        updateButtonStates(true, serverName);
        serverSelector.value = serverName;
        terminal.textContent = 'Servidor iniciando... logs aparecerão em breve.\n';
    });

    socket.on('script-stopped', () => {
        updateButtonStates(false, null);
        terminal.textContent += `\n\n--- SERVIDOR PARADO. ---`;
    });

    // --- Estado Inicial da UI ---
    updateButtonStates(false, null);
    clearTerminal();
});
