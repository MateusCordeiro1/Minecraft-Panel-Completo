'use client';

// This component is now primarily for layout.
// All dynamic logic is handled by /script.js which is loaded below.

export default function Home() {
  return (
    <>
      {/* Load Socket.IO first, then our custom script. The 'defer' attribute ensures this order. */}
      <script src="https://cdnjs.cloudflare.com/ajax/libs/socket.io/4.7.5/socket.io.js" defer></script>
      <script src="/script.js" defer></script>

      {/* Efeitos visuais de fundo */}
      <div className="fx" aria-hidden="true"></div>
      <div className="hud" aria-hidden="true">
        <svg preserveAspectRatio="none" viewBox="0 0 1280 800">
          <path d="M1280 200 L1280 0 L1080 0 L1000 80 L1080 160 L1280 160" fill="rgba(255,42,58,.08)" />
          <path d="M0 600 L0 800 L200 800 L280 720 L200 640 L0 640" fill="rgba(255,42,58,.08)" />
        </svg>
      </div>

      {/* Cabeçalho */}
      <header className="reveal">
        <div className="container">
          <div className="topbar">
            <a href="#" className="brand">
              <div className="mark"></div>
              <div>
                <h1>Painel Gamer</h1>
                <p>Servidor Minecraft</p>
              </div>
            </a>
            <div className="nav-actions">
              <div className="chip">
                <div className="dot"></div>
                <span>Status do Host: <strong>Online</strong></span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="container">
        {/* Seção de Criação de Servidor */}
        <section className="hero reveal" style={{ animationDelay: '0.1s' }}>
            <div>
                <h2>Criar Novo Servidor</h2>
                <p>Selecione o tipo, a versão e dê um nome para sua nova instância.</p>
            </div>
            <form id="createServerForm" className="quick">
                <select id="serverTypeSelector" className="select" defaultValue="paper">
                    <option value="paper">Paper</option>
                    <option value="vanilla">Vanilla</option>
                    <option value="spigot">Spigot</option>
                    <option value="purpur">Purpur</option>
                    <option value="forge">Forge</option>
                    <option value="fabric">Fabric</option>
                    <option value="neoforge">NeoForge</option>
                </select>
                <select id="versionSelector" className="select" disabled>
                    <option value="">Carregando...</option>
                </select>
                <input id="serverNameInput" type="text" placeholder="Nome do Servidor" required />
                <button type="submit" className="btn primary">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    <span>Criar</span>
                </button>
            </form>
        </section>

        <div className="layout">
            {/* Coluna Esquerda */}
            <aside className="rail reveal" style={{ animationDelay: '0.2s' }}>
                {/* Status e Controles */}
                <div className="panel">
                    <div className="panel-header">
                        <div className="panel-title">
                            <div className="icon">
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                            </div>
                            <div>
                                <h3>Gerenciar Instância</h3>
                                <p>Controle o estado do servidor.</p>
                            </div>
                        </div>
                    </div>
                    <div className="panel-body">
                        <label htmlFor="serverSelector">Selecione o Servidor</label>
                        <select id="serverSelector" className="select">
                            <option value="">Nenhum servidor encontrado</option>
                        </select>
                        <div className="quick" style={{ marginTop: '10px' }}>
                            <button id="startButton" className="btn good">▶ Iniciar</button>
                            <button id="stopButton" className="btn danger" disabled>■ Parar</button>
                            <button id="restartButton" className="btn" disabled>↺ Reiniciar</button>
                        </div>
                         <button id="deleteServerBtn" className="btn danger ghost" style={{ width: '100%', marginTop: '10px' }} disabled>
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                            <span>Deletar Servidor</span>
                        </button>
                    </div>
                    <div className="panel-footer">
                        <small>Endereço IP (playit.gg)</small>
                        <div className="pill">
                            <div className="left">
                                <span id="serverIp" className="mono truncate">parado</span>
                            </div>
                            <button id="copyIpButton" className="btn small" aria-label="Copiar IP">
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                            </button>
                        </div>
                    </div>
                </div>
            </aside>

            {/* Conteúdo Principal */}
            <section className="panel reveal" style={{ animationDelay: '0.3s' }}>
                <div className="tabs">
                    <button className="tab active">Console</button>
                </div>
                <div className="tabpanes">
                    <div className="pane active" id="console-pane">
                        <pre id="terminal" className="console-screen" style={{ height: '400px', overflowY: 'auto' }}>O status da criação aparecerá aqui</pre>
                        <div className="cmdrow">
                            <input id="commandInput" type="text" placeholder="Digite um comando... (ex: /say Olá)" disabled />
                            <button id="sendCommandBtn" className="btn primary small" disabled>
                               <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                               <span>Enviar</span>
                            </button>
                        </div>
                    </div>
                </div>
            </section>
        </div>
      </main>
    </>
  );
}
