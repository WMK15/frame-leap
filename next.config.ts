import type { NextConfig } from 'next';

const solo = process.env.NEXT_PUBLIC_FRAME_LEAP_MODE === 'solo';

const config: NextConfig = {
  devIndicators: false,
  ...(solo ? { output: 'export' as const, images: { unoptimized: true } } : {}),
};

export default config;
