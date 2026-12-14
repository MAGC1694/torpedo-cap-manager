const basePath = process.env.PAGES_BASE_PATH ?? "";
/** @type {import('next').NextConfig} */
export default {
  output: "export",
  basePath,
  images: { unoptimized: true },
  trailingSlash: true,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};
