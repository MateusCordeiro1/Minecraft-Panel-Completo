'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';

// --- Ícones como componentes React para melhor controle e consistência ---
const FolderIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>;
const FileIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="13 2 13 9 20 9"></polyline></svg>;
const SaveIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>;
const EditIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>;
const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>;
const UploadIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>;
const NewFolderIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path><line x1="12" y1="11" x2="12" y2="17"></line><line x1="9" y1="14" x2="15" y2="14"></line></svg>;

interface FileItem {
  name: string;
  isDirectory: boolean;
  size: number;
  lastModified: string;
}

interface FileManagerProps {
  serverId: string | null;
}

const FileManager: React.FC<FileManagerProps> = ({ serverId }) => {
  const [currentPath, setCurrentPath] = useState('.');
  const [fileList, setFileList] = useState<FileItem[]>([]);
  const [editingFile, setEditingFile] = useState<FileItem | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<'create-folder' | 'rename' | 'delete' | null>(null);
  const [modalTarget, setModalTarget] = useState<FileItem | null>(null);
  const [newName, setNewName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleError = (message: string) => {
    setError(message);
    setTimeout(() => setError(null), 5000); // Auto-hide error after 5s
  };

  const fetchFiles = useCallback(async () => {
    if (!serverId) {
      setFileList([]);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/files/list/${serverId}?path=${encodeURIComponent(currentPath)}`);
      if (!response.ok) throw new Error('Network response was not ok');
      const data = await response.json();
      if (data.error) throw new Error(data.message);
      setFileList(data);
    } catch (err: any) {
      handleError(`Falha ao carregar arquivos: ${err.message}`);
      setFileList([]);
    } finally {
      setIsLoading(false);
    }
  }, [serverId, currentPath]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  useEffect(() => {
    if (serverId) {
        setCurrentPath('.'); // Reset path when serverId changes
    }
  }, [serverId]);

  const handleFileClick = (item: FileItem) => {
    if (item.isDirectory) {
      setCurrentPath(currentPath === '.' ? item.name : `${currentPath}/${item.name}`);
    } else {
      setEditingFile(item);
      setFileContent('Carregando...');
      fetch(`/api/files/get/${serverId}?path=${encodeURIComponent(currentPath === '.' ? item.name : `${currentPath}/${item.name}`)}`)
        .then(res => res.json())
        .then(data => {
            if(data.error) throw new Error(data.message);
            setFileContent(data.content);
        })
        .catch(err => handleError(`Falha ao ler arquivo: ${err.message}`));
    }
  };

  const handleSaveFile = async () => {
    if (!editingFile || !serverId) return;
    const filePath = currentPath === '.' ? editingFile.name : `${currentPath}/${editingFile.name}`;
    try {
        const response = await fetch(`/api/files/save/${serverId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: filePath, content: fileContent }),
        });
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.message || 'Erro desconhecido');
        alert('Arquivo salvo com sucesso!');
        setEditingFile(null);
    } catch (err: any) {
        handleError(`Falha ao salvar arquivo: ${err.message}`);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!serverId || !event.target.files) return;
    const files = event.target.files;
    const formData = new FormData();
    formData.append('path', currentPath);
    for (let i = 0; i < files.length; i++) {
        formData.append('files', files[i]);
    }

    try {
        const response = await fetch(`/api/files/upload/${serverId}`, { method: 'POST', body: formData });
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.message);
        alert(data.message);
        fetchFiles(); // Refresh file list
    } catch (err: any) {
        handleError(`Falha no upload: ${err.message}`);
    } finally {
        if(fileInputRef.current) fileInputRef.current.value = ''; // Reset input
    }
  };
  
  const handleCreateFolder = async () => {
    if (!serverId || !newName.trim()) return;
    try {
        const response = await fetch(`/api/files/create-folder/${serverId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: currentPath, folderName: newName.trim() }),
        });
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.message);
        closeModal();
        fetchFiles();
    } catch (err: any) {
        handleError(`Falha ao criar pasta: ${err.message}`);
    }
  };

  const handleDelete = async () => {
    if (!serverId || !modalTarget) return;
    const itemPath = currentPath === '.' ? modalTarget.name : `${currentPath}/${modalTarget.name}`;
     try {
        const response = await fetch(`/api/files/delete/${serverId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: itemPath }),
        });
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.message);
        closeModal();
        fetchFiles();
    } catch (err: any) {
        handleError(`Falha ao deletar: ${err.message}`);
    }
  };
  
  const handleRename = async () => {
    if (!serverId || !modalTarget || !newName.trim()) return;
    const oldPath = currentPath === '.' ? modalTarget.name : `${currentPath}/${modalTarget.name}`;
    try {
        const response = await fetch(`/api/files/rename/${serverId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ oldPath, newName: newName.trim() }),
        });
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.message);
        closeModal();
        fetchFiles();
    } catch (err: any) {
        handleError(`Falha ao renomear: ${err.message}`);
    }
  };

  const openModal = (type: 'create-folder' | 'rename' | 'delete', target: FileItem | null = null) => {
    setModal(type);
    setModalTarget(target);
    if (type === 'rename' && target) {
        setNewName(target.name);
    }
  };

  const closeModal = () => {
    setModal(null);
    setModalTarget(null);
    setNewName('');
  };

  const renderModal = () => {
    if (!modal) return null;

    const modalActions: {[key: string]: {title: string, action: () => void, inputLabel?: string, buttonText: string, danger?: boolean}} = {
        'create-folder': { title: 'Criar Nova Pasta', action: handleCreateFolder, inputLabel: 'Nome da Pasta', buttonText: 'Criar' },
        'rename': { title: `Renomear '${modalTarget?.name}'`, action: handleRename, inputLabel: 'Novo Nome', buttonText: 'Renomear' },
        'delete': { title: `Deletar '${modalTarget?.name}'`, action: handleDelete, buttonText: 'Deletar', danger: true }
    };
    const currentModal = modalActions[modal];

    return (
        <div className="modal-backdrop">
            <div className="modal-content">
                <h3>{currentModal.title}</h3>
                {currentModal.inputLabel && (
                    <input 
                        type="text" 
                        value={newName} 
                        onChange={e => setNewName(e.target.value)} 
                        placeholder={currentModal.inputLabel}
                        className="input-dark" 
                        autoFocus
                        onKeyDown={e => e.key === 'Enter' && currentModal.action()}
                    />
                )}
                {modal === 'delete' && <p>Você tem certeza? Esta ação é irreversível e deletará o conteúdo de pastas recursivamente.</p>}
                <div className="modal-actions">
                    <button onClick={closeModal} className="btn">Cancelar</button>
                    <button onClick={currentModal.action} className={`btn ${currentModal.danger ? 'danger' : 'primary'}`}>{currentModal.buttonText}</button>
                </div>
            </div>
        </div>
    );
  };

  if (editingFile) {
    return (
      <div className="panel">
        <div className="panel-header">
          <h3>Editando: {editingFile.name}</h3>
          <div className="quick">
            <button onClick={() => setEditingFile(null)} className="btn">Voltar</button>
            <button onClick={handleSaveFile} className="btn primary"><SaveIcon /> Salvar</button>
          </div>
        </div>
        {error && <div className="error-chip">{error}</div>}
        <textarea 
            className="editor-textarea"
            value={fileContent}
            onChange={e => setFileContent(e.target.value)}
            disabled={fileContent === 'Carregando...'}
        />
      </div>
    );
  }

  return (
    <div className="panel">
      {renderModal()}
      <div className="panel-header">
          <div className="panel-title">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
              <div>
                  <h3>Gerenciador de Arquivos</h3>
                  <p className="path-display">{`/${serverId}${currentPath.substring(1)}`}</p>
              </div>
          </div>
           <div className="quick">
                <input type="file" multiple ref={fileInputRef} onChange={handleFileUpload} style={{ display: 'none' }} disabled={!serverId} />
                <button className="btn" onClick={() => fileInputRef.current?.click()} disabled={!serverId}><UploadIcon /> Upload</button>
                <button className="btn" onClick={() => openModal('create-folder')} disabled={!serverId}><NewFolderIcon/> Nova Pasta</button>
            </div>
      </div>
      {error && <div className="error-chip">{error}</div>}
      <div className="file-list">
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Tamanho</th>
              <th>Modificado em</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {currentPath !== '.' && (
                <tr className="clickable" onClick={() => setCurrentPath(currentPath.substring(0, currentPath.lastIndexOf('/')) || '.')}>
                    <td><div className="file-item-name">..</div></td><td></td><td></td><td></td>
                </tr>
            )}
            {isLoading ? (
              <tr><td colSpan={4}>Carregando...</td></tr>
            ) : fileList.length === 0 && !error ? (
              <tr><td colSpan={4}>Pasta vazia.</td></tr>
            ) : (fileList.map(item => (
              <tr key={item.name} >
                <td onClick={() => handleFileClick(item)} className="clickable">
                  <div className="file-item-name">
                     {item.isDirectory ? <FolderIcon /> : <FileIcon />} 
                     <span>{item.name}</span>
                  </div>
                </td>
                <td>{item.isDirectory ? '' : `${(item.size / 1024).toFixed(2)} KB`}</td>
                <td>{new Date(item.lastModified).toLocaleString()}</td>
                <td>
                   <div className="quick" style={{justifyContent: 'flex-end'}}>
                        <button className="btn small ghost" onClick={() => openModal('rename', item)}><EditIcon/></button>
                        <button className="btn small ghost danger" onClick={() => openModal('delete', item)}><DeleteIcon/></button>
                   </div>
                </td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default FileManager;
