/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/live/scene',
      // image d'un live : affichable dans la version web de l'application (cadre), caméra et micro pour la boutique
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'self' https://elengi-mall-app.vercel.app https://*.vercel.app" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Permissions-Policy', value: 'camera=(self "https://elengi-mall-app.vercel.app"), microphone=(self "https://elengi-mall-app.vercel.app"), autoplay=(self "https://elengi-mall-app.vercel.app"), geolocation=()' },
      ],
    }, {
      source: '/((?!live/scene).*)',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
      ],
    }];
  },
};
export default nextConfig;
