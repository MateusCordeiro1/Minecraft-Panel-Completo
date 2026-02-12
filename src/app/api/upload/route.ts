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
        const formData = await request.formData();
        const serverId = formData.get('serverId') as string;
        const currentPath = formData.get('currentPath') as string;
        const files = formData.getAll('files') as File[];

        if (!serverId || !getExistingServers().includes(serverId)) {
            return NextResponse.json({ message: 'Upload falhou: Servidor não encontrado.' }, { status: 404 });
        }
        if (!files || files.length === 0) {
            return NextResponse.json({ message: 'Upload falhou: Nenhum arquivo foi enviado.' }, { status: 400 });
        }

        const subpath = currentPath === '.' ? '' : currentPath;
        const serverDir = path.resolve(BASE_DIR, serverId);
        const destinationDir = subpath ? path.resolve(serverDir, subpath) : serverDir;

        // Validação de segurança crucial para evitar path traversal
        if (!destinationDir.startsWith(serverDir)) {
            return NextResponse.json({ message: 'Acesso negado. Caminho de destino inválido.' }, { status: 403 });
        }

        // Garante que o diretório de destino exista
        await fsp.mkdir(destinationDir, { recursive: true });

        const uploadedFiles: string[] = [];
        for (const file of files) {
            // Sanitiza o nome do arquivo para remover caracteres que possam ser usados para path traversal
            const sanitizedFileName = path.basename(file.name);
            const filePath = path.join(destinationDir, sanitizedFileName);
            
            // Validação final para garantir que o arquivo está sendo salvo no local correto
            if (!filePath.startsWith(destinationDir)) {
                console.warn(`Tentativa de Path Traversal bloqueada para o arquivo: ${file.name}`);
                continue; // Pula este arquivo e continua com o próximo
            }

            const arrayBuffer = await file.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            await fsp.writeFile(filePath, buffer);
            uploadedFiles.push(sanitizedFileName);
        }

        if (uploadedFiles.length === 0) {
            return NextResponse.json({ message: 'Nenhum arquivo válido foi enviado.' }, { status: 400 });
        }

        return NextResponse.json({ message: `Arquivos enviados com sucesso: ${uploadedFiles.length}` });

    } catch (error: any) {
        console.error('[API /upload ERRO]', error); // Log detalhado do erro no servidor
        // Verifica se o erro é de "body disturbed", o que indica o conflito que estamos enfrentando
        if (error.message.includes('disturbed') || error.message.includes('locked')) {
             return NextResponse.json({ message: 'Falha crítica no servidor: O corpo da requisição já foi lido. Contacte o suporte.' }, { status: 500 });
        }
        return NextResponse.json({ message: `Falha no upload: ${error.message}` }, { status: 500 });
    }
}
