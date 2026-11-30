import { onlineConfig } from '../online/config.mjs';
import { createMySqlStore } from '../online/store.mjs';
const config=onlineConfig();
if(!config.enabled)throw Error('Configura las variables DB_* y APP_ORIGIN.');
const store=await createMySqlStore(config);
try {await store.migrate();console.log('Tablas de usuarios, proyectos y versiones preparadas.');}
finally {await store.close();}
