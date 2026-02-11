/** @type {import('next').NextConfig} */
const nextConfig = {
  // Configuração para permitir que o frontend (porta 3000) se comunique com o backend (porta 3001)
  // sem erros de CORS (Cross-Origin Resource Sharing) no ambiente de desenvolvimento.
  async rewrites() {
    return [
      {
        // Redireciona todas as chamadas do Socket.IO
        source: '/socket.io/:path*',
        destination: 'http://localhost:3001/socket.io/:path*',
      },
       {
        // Redireciona as chamadas de API (como a de deletar o servidor)
        source: '/api/:path*',
        destination: 'http://localhost:3001/:path*',
      },
    ];
  },
};

module.exports = nextConfig;
