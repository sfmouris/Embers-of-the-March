import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@embers/engine', '@embers/content', '@embers/rules-5e'],
  reactStrictMode: true,
  devIndicators: false,
};

export default config;
