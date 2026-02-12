import { NextResponse } from 'next/server';
import path from 'path';
import fsp from 'fs/promises';
import fs from 'fs';

const BASE_DIR = process.cwd();

// Função auxiliar para verificar servidores existentes
const getExistingServers = () => {
    const ignored = new Set(['.next', 'node_modules', 'public', 'src', '.git', 'app', 'logs', 'temp_uploads']);
    try {
        return fs.readdirSync(BASE_DIR, { withFileTypes: true })
            .filter(e => e.isDirectory() && !e.name.startsWith('.') && !ignored.has(e.name))
            .map(e => e.name);
    } catch { return []; }
};

export async function POST(request: Request) {
    try {
        const { serverId, currentPath, itemName } = await request.json();

        if (!serverId || !getExistingServers().includes(serverId)) {
            return NextResponse.json({ message: 'Falha ao deletar: Servidor não encontrado.' }, { status: 404 });
        }
        if (!itemName) {
            return NextResponse.json({ message: 'Falha ao deletar: Nenhum item especificado.' }, { status: 400 });
        }

        const subpath = currentPath === '.' ? '' : currentPath;
        const serverDir = path.resolve(BASE_DIR, serverId);
        const parentDir = subpath ? path.resolve(serverDir, subpath) : serverDir;
        const itemPath = path.resolve(parentDir, itemName);

        // Validação de segurança crucial para evitar path traversal
        if (!itemPath.startsWith(serverDir)) {
            return NextResponse.json({ message: 'Acesso negado. Tentativa de deletar fora do diretório do servidor.' }, { status: 403 });
        }

        // Prevenção extra para não deletar a raiz do servidor via API
        if (itemPath === serverDir) {
             return NextResponse.json({ message: 'Não é permitido deletar o diretório raiz do servidor.' }, { status: 403 });
        }

        // Deleta o arquivo ou a pasta (recursivamente)
        await fsp.rm(itemPath, { recursive: true, force: true });

        return NextResponse.json({ message: `'${itemName}' foi deletado com sucesso.` });

    } catch (error: any) {
        console.error('[API /delete-item ERRO]', error); // Log detalhado do erro no servidor
        if (error.code === 'ENOENT') {
             return NextResponse.json({ message: 'Item não encontrado no servidor.' }, { status: 404 });
        }
        return NextResponse.json({ message: `Falha ao deletar: ${error.message}` }, { status: 500 });
    }
}
