/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ['exceljs', 'pptxgenjs', 'xlsx', 'unpdf'],
  },
};

export default nextConfig;
