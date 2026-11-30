const rawOrigin = process.env.RENDER_API_ORIGIN;
if (!rawOrigin) {
  throw new Error('Set RENDER_API_ORIGIN to the HTTPS origin of your Render API in Vercel Environment Variables.');
}

let origin;
try {
  const url = new URL(rawOrigin);
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('Expected an HTTPS origin without a path, query, fragment or credentials');
  }
  origin = url.origin;
} catch {
  throw new Error('RENDER_API_ORIGIN must be an HTTPS origin such as https://your-api.onrender.com');
}

export const config = {
  framework: 'vite',
  installCommand: 'npm ci --include=dev',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [
    { source: '/api/:path*', destination: `${origin}/api/:path*` },
    { source: '/(.*)', destination: '/index.html' }
  ]
};
