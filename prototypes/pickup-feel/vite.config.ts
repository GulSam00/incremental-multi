import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 휴대폰에 링크 하나로 전달하려고 스크립트와 스타일을 HTML 한 파일에 담는다.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
