import { startServer } from './app.js';

const port = Number(process.env.PORT) || 3000;
const app = await startServer({ port, host: process.env.HOST || undefined, ...(process.env.DB_FILE ? { dbFile: process.env.DB_FILE } : {}) }).catch(e => {
  console.error(e.code === 'EADDRINUSE' ? `포트 ${port}이(가) 사용 중입니다. PORT 환경 변수로 바꿔 실행하세요.` : e);
  process.exit(1);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.close().then(() => process.exit(0)));
