// Forwards /api/* from the Angular dev server to League-Backend, so the browser never
// needs CORS and the Riot API key stays on the backend.
// The target matches the backend's "https" launch profile (Properties/launchSettings.json).
export default {
  '/api': {
    target: 'https://localhost:7012',
    secure: false, // accept the ASP.NET dev certificate
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ''),
  },
};
