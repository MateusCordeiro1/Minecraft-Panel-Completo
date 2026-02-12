'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import io, { Socket } from 'socket.io-client';
import FileManager from './fileManager';

interface ServerVersion { text: string; value: string; }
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
    const [versions, setVersions] = useState<any[]>([]);
    const [selectedVersion, setSelectedVersion] = useState('');
    const [serverName, setServerName] = useState('');
    const [isCreating, setIsCreating] = useState(false);
    const [isVersionLoading, setIsVersionLoading] = useState(false);
    const [command, setCommand] = useState('');
    const terminalRef = useRef<HTMLPreElement>(null);

    const isServerRunning = activeServer !== null;
    const isControlPanelDisabled = isServerRunning || isCreating;

    useEffect(() => {
        const newSocket = io({ reconnectionAttempts: 15, reconnectionDelay: 2000, transports: ['websocket'] });
        setSocket(newSocket);
        newSocket.on('connect', () => { newSocket.emit('get-initial-data'); setHostStatus({ online: true, message: 'Online' }); });
        newSocket.on('disconnect', () => setHostStatus({ online: false, message: 'Offline' }));
        newSocket.on('reconnect_attempt', (attempt) => setHostStatus({ online: false, message: `Reconectando (${attempt})`}));
        return () => { newSocket.disconnect(); };
    }, []);

    const fetchVersionsForType = useCallback((type: string) => {
        if (!socket || !socket.connected) return;
        setIsVersionLoading(true);
        setVersions([]);
        setSelectedVersion('');
        socket.emit('get-versions-for-type', type);
    }, [socket]);

    useEffect(() => { fetchVersionsForType(serverType); }, [serverType, fetchVersionsForType]);

    useEffect(() => {
        if (!socket) return;
        const listeners = {
            'existing-servers': (data: { servers: string[], running: string[] }) => {
                setServerList(data.servers || []);
                setActiveServer(data.running?.length > 0 ? data.running[0] : null);
                if (selectedServer && !data.servers?.includes(selectedServer)) setSelectedServer('');
            },
            'version-list': (data: { type: string; versions: any[] }) => {
                if (data.type === serverType) { setVersions(data.versions || []); setIsVersionLoading(false); }
            },
            'console-output': (data: { serverName: string, output: string }) => {
                 if (data.serverName === selectedServer) {
                    setTerminalOutput(prev => prev + data.output);
                    const ipMatch = data.output.match(/[a-z0-9-.]*\.playit\.gg/);
                    if (ipMatch) setServerIp(ipMatch[0]);
                }
            },
            'server-starting': (data: { serverName: string }) => {
                setActiveServer(data.serverName);
                if(data.serverName === selectedServer){
                    setTerminalOutput('Servidor iniciando...\n'); 
                    setServerIp('Aguardando IP...');
                }
            },
            'server-stopped': (data: { serverName: string }) => {
                if (activeServer === data.serverName) {
                    setActiveServer(null);
                    if(data.serverName === selectedServer) {
                        setTerminalOutput(prev => prev + '\n--- SERVIDOR PARADO. ---\n'); 
                        setServerIp('parado');
                    }
                }
            },
            'creation-status': (data: string) => {
                setTerminalOutput(prev => prev + data);
                if (data.includes('sucesso') || data.includes('ERRO')) setIsCreating(false);
            }
        };

        Object.entries(listeners).forEach(([event, handler]) => socket.on(event, handler));
        return () => { Object.entries(listeners).forEach(([event, handler]) => socket.off(event, handler as any)); };
    }, [socket, serverType, activeServer, selectedServer]);

    useEffect(() => { if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight; }, [terminalOutput]);
    useEffect(() => { setTerminalOutput(selectedServer ? `Aguardando logs para ${selectedServer}...\n` : 'Selecione um servidor para ver os logs.\n'); }, [selectedServer]);

    const handleCreateServer = (e: React.FormEvent) => {
        e.preventDefault();
        if (!serverName || !selectedVersion) return alert('Preencha todos os campos.');
        if (isServerRunning) return alert('Pare o servidor em execução antes de criar um novo.');
        setIsCreating(true);
        setTerminalOutput(`Iniciando criação do servidor '${serverName}' (Tipo: ${serverType}, Versão: ${selectedVersion})...\n`);
        socket?.emit('create-server', { serverName, versionName: selectedVersion, serverType });
        setServerName('');
    };

    const handleServerControl = (action: 'start' | 'stop' | 'restart') => {
        if (!selectedServer) return alert('Selecione um servidor.');
        if (action === 'restart') {
            if (!isServerRunning) return alert('O servidor precisa estar rodando para reiniciar.');
            socket?.emit('send-command', { serverName: activeServer, command: 'stop' });
        } else {
            const event = action === 'start' ? 'start-server' : 'stop-server';
            socket?.emit(event, { serverName: selectedServer });
        }
    };

    const handleDeleteServer = async () => {
        if (!selectedServer || isControlPanelDisabled) return;
        if (confirm(`TEM CERTEZA que deseja deletar o servidor '${selectedServer}'?`)) {
            try {
                const res = await fetch(`/api/servers/${selectedServer}`, { method: 'DELETE' });
                const data = await res.json();
                if (!res.ok) throw new Error(data.message || 'Falha ao deletar');
                alert(data.message);
            } catch (error: any) { alert(`Erro: ${error.message}`); }
        }
    };

    const handleSendCommand = () => {
        if (command.trim() && activeServer) {
            socket?.emit('send-command', { serverName: activeServer, command });
            setCommand('');
        }
    };

    const copyToClipboard = () => {
        if (serverIp !== 'parado' && !serverIp.includes('Aguarde')) {
            navigator.clipboard.writeText(serverIp).then(() => alert('IP copiado!'));
        }
    };

  return (
    <>
      <header>
        <div className="container">
            <div className="topbar">
                <a href="#" className="brand"><h1>Painel</h1></a>
                <div className="nav-actions"><div className="chip"><span>Status: <strong>{hostStatus.message}</strong></span></div></div>
            </div>
        </div>
      </header>

      <main className="container">
        <section className="hero">
            <h2>Criar Servidor</h2>
            <form onSubmit={handleCreateServer} className="quick">
                <select value={serverType} onChange={e => setServerType(e.target.value)} className="select" disabled={isControlPanelDisabled}>
                    <option value="paper">Paper</option>
                    <option value="vanilla">Vanilla</option>
                    <option value="purpur">Purpur</option>
                    <option value="fabric">Fabric</option>
                    <option value="spigot">Spigot</option>
                    <option value="forge">Forge</option>
                    <option value="neoforge">NeoForge</option>
                </select>
                <select value={selectedVersion} onChange={e => setSelectedVersion(e.target.value)} className="select" disabled={isControlPanelDisabled || isVersionLoading || versions.length === 0}>
                    <option value="">{isVersionLoading ? 'Carregando...' : (versions.length > 0 ? 'Selecione uma versão' : 'Nenhuma versão disponível')}</option>
                    {versions.map(v => <option key={v} value={v}>{v}</option>)}
                </select>
                <input value={serverName} onChange={e => setServerName(e.target.value)} type="text" placeholder="Nome do Servidor" required disabled={isControlPanelDisabled} />
                <button type="submit" className="btn primary" disabled={isControlPanelDisabled || !serverName || !selectedVersion}>{isCreating ? 'Criando...' : 'Criar'}</button>
            </form>
        </section>

        <div className="layout">
            <aside className="rail">
                <div className="panel">
                    <div className="panel-header"><h3>Gerenciar Instância</h3></div>
                    <div className="panel-body">
                        <label htmlFor="serverSelector">Selecione o Servidor</label>
                        <select id="serverSelector" value={selectedServer} onChange={e => setSelectedServer(e.target.value)} className="select" disabled={isControlPanelDisabled}>
                            <option value="">{serverList.length > 0 ? 'Selecione um servidor' : 'Nenhum servidor'}</option>
                            {serverList.map(server => <option key={server} value={server}>{server}</option>)}
                        </select>
                        <div className="quick" style={{ marginTop: '10px' }}>
                            <button onClick={() => handleServerControl('start')} className="btn good" disabled={isControlPanelDisabled || !selectedServer || isServerRunning}>{isServerRunning ? `Rodando: ${activeServer}` : '▶ Iniciar'}</button>
                            <button onClick={() => handleServerControl('stop')} className="btn danger" disabled={!isServerRunning}>■ Parar</button>
                            <button onClick={() => handleServerControl('restart')} className="btn" disabled={!isServerRunning}>↺ Reiniciar</button>
                        </div>
                         <button onClick={handleDeleteServer} className="btn danger" style={{ width: '100%', marginTop: '10px', background: 'transparent', border: '1px solid var(--bad)' }} disabled={isControlPanelDisabled || !selectedServer}><span>Deletar Servidor</span></button>
                    </div>
                    <div className="panel-footer">
                        <small>Endereço IP</small>
                        <div className="pill">
                            <span className="mono truncate">{serverIp}</span>
                            <button onClick={copyToClipboard} className="btn small" disabled={serverIp === 'parado' || serverIp.includes('Aguardando')}>Copiar</button>
                        </div>
                    </div>
                </div>
            </aside>

            <section className="panel">
                <div className="tabs"><button className="tab active">Console</button></div>
                <div className="tabpanes">
                    <div className="pane active">
                        <pre ref={terminalRef} className="console-screen">{terminalOutput}</pre>
                        <div className="cmdrow">
                            <input value={command} onChange={e => setCommand(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSendCommand()} type="text" placeholder="Digite um comando..." disabled={!isServerRunning} />
                            <button onClick={handleSendCommand} className="btn primary small" disabled={!isServerRunning || !command.trim()}>Enviar</button>
                        </div>
                    </div>
                </div>
            </section>
        </div>

        <section style={{marginTop: '16px'}}>
            <FileManager serverId={selectedServer} />
        </section>
      </main>
    </>
  );
}
