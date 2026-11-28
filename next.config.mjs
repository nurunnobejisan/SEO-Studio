/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      // A page-level redirect() renders a 200 shell first and redirects in the
      // browser. A config redirect returns a real 308 from the server.
      { source: "/daily-session", destination: "/", permanent: true },
    ];
  },
};
export default nextConfig;
