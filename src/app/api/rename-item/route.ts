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
        const { serverId, currentPath, oldName, newName } = await request.json();

        if (!serverId || !getExistingServers().includes(serverId)) {
            return NextResponse.json({ message: 'Falha ao renomear: Servidor não encontrado.' }, { status: 404 });
        }
        if (!oldName || !newName || !newName.trim()) {
            return NextResponse.json({ message: 'Falha ao renomear: Nome antigo ou novo nome inválido.' }, { status: 400 });
        }
        if (newName.includes('/') || newName.includes('\\')) {
            return NextResponse.json({ message: 'Nome inválido. Nomes não podem conter barras.'}, { status: 400 });
        }

        const subpath = currentPath === '.' ? '' : currentPath;
        const serverDir = path.resolve(BASE_DIR, serverId);
        const parentDir = subpath ? path.resolve(serverDir, subpath) : serverDir;

        const oldPath = path.resolve(parentDir, oldName);
        const newPath = path.resolve(parentDir, newName.trim());

        // Validação de segurança para evitar path traversal
        if (!oldPath.startsWith(serverDir) || !newPath.startsWith(serverDir)) {
            return NextResponse.json({ message: 'Acesso negado. Caminho inválido.' }, { status: 403 });
        }

        // Verifica se o item original ainda existe
        try {
            await fsp.access(oldPath);
        } catch (e) {
            return NextResponse.json({ message: `Erro: O item '${oldName}' não existe mais.` }, { status: 404 });
        }

        // Verifica se já existe um item com o novo nome
        if (oldName !== newName.trim()) {
            try {
                await fsp.access(newPath);
                return NextResponse.json({ message: `Erro: Um item com o nome '${newName}' já existe.` }, { status: 409 }); // 409 Conflict
            } catch (e) {
                // Erro esperado, significa que o caminho está livre para renomear
            }
        }

        // Executa a ação de renomear
        await fsp.rename(oldPath, newPath);

        return NextResponse.json({ message: `'${oldName}' foi renomeado para '${newName}'.` });

    } catch (error: any) {
        console.error('[API /rename-item ERRO]', error);
        return NextResponse.json({ message: `Falha ao renomear: ${error.message}` }, { status: 500 });
    }
}
