import { NextResponse } from 'next/server';
import path from 'path';
import fsp from 'fs/promises';
import fs from 'fs';

const BASE_DIR = process.cwd();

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
        const { serverId, currentPath, folderName } = await request.json();

        if (!serverId || !getExistingServers().includes(serverId)) {
            return NextResponse.json({ message: 'Servidor não encontrado.' }, { status: 404 });
        }
        if (!folderName || !/^[a-zA-Z0-9_.-]+$/.test(folderName)) {
            return NextResponse.json({ message: 'Nome de pasta inválido. Apenas letras, números, pontos, underscores e hifens são permitidos.' }, { status: 400 });
        }

        const subpath = currentPath === '.' ? '' : currentPath;
        const serverDir = path.resolve(BASE_DIR, serverId);
        const currentDirPath = subpath ? path.resolve(serverDir, subpath) : serverDir;
        const newFolderPath = path.join(currentDirPath, folderName);

        if (!currentDirPath.startsWith(serverDir)) {
            return NextResponse.json({ message: 'Acesso negado. Tentativa de atravessar diretórios.' }, { status: 403 });
        }

        await fsp.mkdir(newFolderPath);
        return NextResponse.json({ message: `Pasta '${folderName}' criada com sucesso.` });

    } catch (error: any) {
        if (error.code === 'EEXIST') {
            return NextResponse.json({ message: 'Uma pasta com este nome já existe no local.' }, { status: 409 });
        }
        if (error instanceof SyntaxError) {
             return NextResponse.json({ message: 'Corpo da requisição inválido. Esperado um JSON.' }, { status: 400 });
        }
        console.error('[API /create-folder Error]', error); // Log para depuração no servidor
        return NextResponse.json({ message: error.message || 'Uma falha inesperada ocorreu no servidor.' }, { status: 500 });
    }
}
