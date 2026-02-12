'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import io, { Socket } from 'socket.io-client';
import FileManager from './fileManager';

interface ServerVersion {
    text: string;
    value: string;
}
type Version = string | ServerVersion;

export default function Home() {
    const [socket, setSocket] = useState<Socket | null>(null);
    const [hostStatus, setHostStatus] = useState({ online: false, message: 'Offline' });
    const [serverList, setServerList] = useState<string[]>([]);
    const [selectedServer, setSelectedServer] = useState<string>('');
    const [activeServer, setActiveServer] = useState<string | null>(null);
    const [terminalOutput, setTerminalOutput] = useState('Painel aguardando conexão...');
    const [serverIp, setServerIp] = useState('parado');
    
    const [serverType, setServerType] = useState('paper');
    const [versions, setVersions] = useState<Version[]>([]);
    const [selectedVersion, setSelectedVersion] = useState('');
    const [serverName, setServerName] = useState('');
    const [isCreating, setIsCreating] = useState(false);
    const [isVersionLoading, setIsVersionLoading] = useState(false);

    const [command, setCommand] = useState('');
    const terminalRef = useRef<HTMLPreElement>(null);

    const isServerRunning = activeServer !== null;
    const isControlPanelDisabled = isServerRunning || isCreating;

    useEffect(() => {
        const newSocket = io({ 
            reconnectionAttempts: 15, 
            reconnectionDelay: 2000,
            transports: ['websocket', 'polling'] 
        });
        setSocket(newSocket);

        newSocket.on('connect', () => {
            setHostStatus({ online: true, message: 'Online' });
            newSocket.emit('get-initial-data');
        });

        newSocket.on('disconnect', () => setHostStatus({ online: false, message: 'Offline' }));
        newSocket.on('reconnect_attempt', (attempt) => setHostStatus({ online: false, message: `Reconectando (${attempt})`}));
        newSocket.on('connect_error', () => setHostStatus({ online: false, message: 'Erro de Conexão' }));

        return () => {
            newSocket.disconnect();
        };
    }, []); // <-- BUG CORRIGIDO: Array de dependências vazio para conectar apenas uma vez.

    const fetchVersionsForType = useCallback((type: string, currentSocket: Socket | null) => {
        if (!currentSocket || !currentSocket.connected) return;
        setIsVersionLoading(true);
        setVersions([]);
        setSelectedVersion('');
        currentSocket.emit('get-versions-for-type', type);
    }, []);

    useEffect(() => {
        if (socket) {
            fetchVersionsForType(serverType, socket);
        }
    }, [serverType, socket, fetchVersionsForType]);

    useEffect(() => {
        if (!socket) return;

        const listeners: { [key: string]: (...args: any[]) => void } = {
            'existing-servers': (servers: string[]) => {
                setServerList(servers);
                if (selectedServer && !servers.includes(selectedServer)) {
                    setSelectedServer('');
                }
            },
            'version-list': (data: { type: string; versions: Version[] }) => {
                if (data.type === serverType) {
                    setVersions(data.versions || []);
                    setIsVersionLoading(false);
                }
            },
            'creation-status': (data: string) => {
                setTerminalOutput(prev => prev + data);
                if(data.includes('sucesso') || data.includes('ERRO')){
                    setIsCreating(false);
                }
            },
            'terminal-output': (data: string) => {
                setTerminalOutput(prev => prev + data);
                const ipMatch = data.match(/[a-z0-9-.]*\.playit\.gg/);
                if (ipMatch) {
                    setServerIp(ipMatch[0]);
                }
            },
            'script-started': (serverName: string) => {
                setActiveServer(serverName);
                setSelectedServer(serverName); 
                setTerminalOutput('Servidor iniciando... logs aparecerão em breve.\n');
                setServerIp('Aguarde, o IP aparecerá em breve...');
            },
            'script-stopped': () => {
                setActiveServer(null);
                setTerminalOutput(prev => prev + '\n\n--- SERVIDOR PARADO. ---');
                setServerIp('parado');
            },
        };

        Object.entries(listeners).forEach(([event, handler]) => {
            socket.on(event, handler);
        });

        return () => {
            Object.keys(listeners).forEach(event => socket.off(event));
        };
    }, [socket, selectedServer, serverType]);

    useEffect(() => {
        if (terminalRef.current) {
            terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
        }
    }, [terminalOutput]);

    const handleCreateServer = (e: React.FormEvent) => {
        e.preventDefault();
        if (!serverName || !selectedVersion || !serverType) {
            alert('Por favor, preencha todos os campos para criar o servidor.');
            return;
        }
        if (isServerRunning) {
            alert('Pare o servidor em execução antes de criar um novo.');
            return;
        }
        setIsCreating(true);
        setTerminalOutput(`Iniciando criação do servidor '${serverName}' (Tipo: ${serverType}, Versão: ${selectedVersion})...\n`);
        socket?.emit('create-server', { serverName, versionName: selectedVersion, serverType });
        setServerName('');
    };

    const handleServerControl = (action: 'start' | 'stop' | 'restart') => {
        if (action === 'start' && !selectedServer) {
            alert('Selecione um servidor para iniciar.');
            return;
        }
        const event = action === 'start' ? 'start-script' : (action === 'stop' ? 'stop-script' : 'restart-script');
        const payload = action === 'start' ? { serverDir: selectedServer } : {};
        setTerminalOutput(`Enviando comando para ${action} o servidor...\n`);
        socket?.emit(event, payload);
    };

    const handleDeleteServer = async () => {
        if (!selectedServer) {
            alert('Selecione um servidor para deletar.');
            return;
        }
        if (isServerRunning) {
            alert('Pare o servidor antes de deletá-lo.');
            return;
        }
        if (confirm(`TEM CERTEZA que deseja deletar o servidor '${selectedServer}'? A ação é irreversível.`)) {
            try {
                const response = await fetch(`/api/delete/${selectedServer}`, { method: 'DELETE' });
                const data = await response.json();
                 if (!response.ok) {
                    throw new Error(data.message || 'Falha ao deletar');
                }
                alert(data.message || `Servidor '${selectedServer}' deletado.`);
            } catch (error: any) {
                alert(`Erro ao deletar servidor: ${error.message}`);
            }
        }
    };

    const handleSendCommand = () => {
        if (command.trim() && isServerRunning) {
            socket?.emit('terminal-command', command);
            setCommand('');
        }
    };

    const copyToClipboard = () => {
        if (serverIp !== 'parado' && serverIp !== 'Aguarde, o IP aparecerá em breve...') {
            navigator.clipboard.writeText(serverIp).then(() => alert('IP copiado!'));
        }
    };

  return (
    <>
      <div className="fx" aria-hidden="true"></div>
      <div className="hud" aria-hidden="true">
        <svg preserveAspectRatio="none" viewBox="0 0 1280 800"><path d="M1280 200 L1280 0 L1080 0 L1000 80 L1080 160 L1280 160" fill="rgba(255,42,58,.08)" /><path d="M0 600 L0 800 L200 800 L280 720 L200 640 L0 640" fill="rgba(255,42,58,.08)" /></svg>
      </div>
      <header className="reveal">
        <div className="container">
          <div className="topbar">
            <a href="#" className="brand"><div className="mark"></div><div><h1>Painel Gamer</h1><p>Servidor Minecraft</p></div></a>
            <div className="nav-actions">
              <div className="chip">
                <div className="dot" style={{ backgroundColor: hostStatus.online ? '#4caf50' : '#f44336' }}></div>
                <span>Status: <strong>{hostStatus.message}</strong></span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="container">
        <section className="hero reveal" style={{ animationDelay: '0.1s' }}>
            <div>
                <h2>Criar Novo Servidor</h2>
                <p>Selecione o tipo, a versão e dê um nome para sua nova instância.</p>
            </div>
            <form onSubmit={handleCreateServer} className="quick">
                <select value={serverType} onChange={e => setServerType(e.target.value)} className="select" disabled={isControlPanelDisabled}>
                    <option value="paper">Paper</option>
                    <option value="vanilla">Vanilla</option>
                    <option value="spigot">Spigot</option>
                    <option value="purpur">Purpur</option>
                    <option value="forge">Forge</option>
                    <option value="fabric">Fabric</option>
                    <option value="neoforge">NeoForge</option>
                </select>
                <select value={selectedVersion} onChange={e => setSelectedVersion(e.target.value)} className="select" disabled={isControlPanelDisabled || isVersionLoading || versions.length === 0}>
                    <option value="">{isVersionLoading ? 'Carregando...' : (versions.length > 0 ? 'Selecione uma versão' : 'Nenhuma versão')}</option>
                    {versions.map(v => (
                        typeof v === 'object' 
                        ? <option key={v.value} value={v.value}>{v.text}</option>
                        : <option key={v} value={v}>{v}</option>
                    ))}
                </select>
                <input value={serverName} onChange={e => setServerName(e.target.value)} type="text" placeholder="Nome do Servidor" required disabled={isControlPanelDisabled} />
                <button type="submit" className="btn primary" disabled={isControlPanelDisabled || !serverName || !selectedVersion}>
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    <span>{isCreating ? 'Criando...' : 'Criar'}</span>
                </button>
            </form>
        </section>

        <div className="layout">
            <aside className="rail reveal" style={{ animationDelay: '0.2s' }}>
                <div className="panel">
                    <div className="panel-header">
                        <div className="panel-title">
                             <div className="icon"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg></div>
                            <div>
                                <h3>Gerenciar Instância</h3>
                                <p>Controle o estado do servidor.</p>
                            </div>
                        </div>
                    </div>
                    <div className="panel-body">
                        <label htmlFor="serverSelector">Selecione o Servidor</label>
                        <select id="serverSelector" value={selectedServer} onChange={e => setSelectedServer(e.target.value)} className="select" disabled={isControlPanelDisabled}>
                            <option value="">{serverList.length > 0 ? 'Selecione um servidor' : 'Nenhum servidor encontrado'}</option>
                            {serverList.map(server => <option key={server} value={server}>{server}</option>)}
                        </select>
                        <div className="quick" style={{ marginTop: '10px' }}>
                            <button onClick={() => handleServerControl('start')} className="btn good" disabled={isServerRunning || !selectedServer}>{isServerRunning ? `Rodando: ${activeServer}` : '▶ Iniciar'}</button>
                            <button onClick={() => handleServerControl('stop')} className="btn danger" disabled={!isServerRunning}>■ Parar</button>
                            <button onClick={() => handleServerControl('restart')} className="btn" disabled={!isServerRunning}>↺ Reiniciar</button>
                        </div>
                         <button onClick={handleDeleteServer} className="btn danger ghost" style={{ width: '100%', marginTop: '10px' }} disabled={isServerRunning || !selectedServer}>
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                            <span>Deletar Servidor</span>
                        </button>
                    </div>
                    <div className="panel-footer">
                        <small>Endereço IP (playit.gg)</small>
                        <div className="pill">
                            <div className="left"><span className="mono truncate">{serverIp}</span></div>
                            <button onClick={copyToClipboard} className="btn small" aria-label="Copiar IP" disabled={serverIp === 'parado'}><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg></button>
                        </div>
                    </div>
                </div>
            </aside>

            <section className="panel reveal" style={{ animationDelay: '0.3s' }}>
                <div className="tabs">
                    <button className="tab active">Console</button>
                </div>
                <div className="tabpanes">
                    <div className="pane active">
                        <pre ref={terminalRef} className="console-screen" style={{ height: '400px', overflowY: 'auto' }}>{terminalOutput}</pre>
                        <div className="cmdrow">
                            <input value={command} onChange={e => setCommand(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSendCommand()} type="text" placeholder="Digite um comando..." disabled={!isServerRunning} />
                            <button onClick={handleSendCommand} className="btn primary small" disabled={!isServerRunning || !command.trim()}>
                               <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                               <span>Enviar</span>
                            </button>
                        </div>
                    </div>
                </div>
            </section>
        </div>

        <section className="reveal" style={{ animationDelay: '0.4s' }}>
            <FileManager serverId={selectedServer} />
        </section>
      </main>
    </>
  );
}
