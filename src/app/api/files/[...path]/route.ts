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

// --- GET Handler: List files and folders ---
export async function GET(request: Request, { params }: { params: { path: string[] } }) {
    const pathSegments = params.path || [];
    const [serverId, ...subpathParts] = pathSegments;
    const subpath = subpathParts.join('/') || '';

    if (!serverId || !getExistingServers().includes(serverId)) {
        return NextResponse.json({ message: 'Servidor não encontrado.' }, { status: 404 });
    }

    const serverDir = path.resolve(BASE_DIR, serverId);
    const requestedPath = subpath ? path.resolve(serverDir, subpath) : serverDir;

    if (!requestedPath.startsWith(serverDir)) {
        return NextResponse.json({ message: 'Acesso negado.' }, { status: 403 });
    }

    try {
        const dirents = await fsp.readdir(requestedPath, { withFileTypes: true });
        const files = await Promise.all(
            dirents.map(async (dirent) => {
                try {
                    const filePath = path.join(requestedPath, dirent.name);
                    const stats = await fsp.stat(filePath);
                    return {
                        name: dirent.name,
                        isDirectory: dirent.isDirectory(),
                        size: stats.size,
                        lastModified: stats.mtime.toISOString(),
                    };
                } catch {
                    return { // Return partial info if stats fail
                        name: dirent.name,
                        isDirectory: dirent.isDirectory(),
                        size: 0,
                        lastModified: new Date(0).toISOString(),
                    };
                }
            })
        );

        files.sort((a, b) => {
            if (a.isDirectory && !b.isDirectory) return -1;
            if (!a.isDirectory && b.isDirectory) return 1;
            return a.name.localeCompare(b.name);
        });

        return NextResponse.json(files);
    } catch (error: any) {
        if (error.code === 'ENOENT') {
            return NextResponse.json({ message: 'Caminho não encontrado.' }, { status: 404 });
        }
        console.error('File List API Error:', error);
        return NextResponse.json({ message: `Falha ao carregar arquivos: ${error.message}` }, { status: 500 });
    }
}

// A lógica de POST (criação de pasta) foi movida para /api/create-folder/route.ts para evitar conflitos.
