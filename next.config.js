/** @type {import('next').NextConfig} */
const nextConfig = {
  // A configuração de rewrites foi removida pois o servidor de API e o frontend
  // estão no mesmo processo (server.js) e na mesma porta, tornando o redirecionamento desnecessário.
};

module.exports = nextConfig;
