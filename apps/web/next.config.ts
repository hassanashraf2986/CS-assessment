import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // A small server for Docker, with only the files it needs.
  output: 'standalone',
  poweredByHeader: false,
  // The Next.js page cache stays off on purpose. Pages here show patient data.
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
