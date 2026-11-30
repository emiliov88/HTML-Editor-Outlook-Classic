import {onlineConfig} from '../online/config.mjs';
import {createMySqlStore} from '../online/store.mjs';
import {normalizedEmail,hashPassword} from '../online/security.mjs';
const config=onlineConfig();
if(!config.enabled)throw Error('Configura las variables DB_* y APP_ORIGIN.');
const email=normalizedEmail(process.env.ADMIN_EMAIL);
const passwordHash=await hashPassword(process.env.ADMIN_PASSWORD);
const store=await createMySqlStore(config);
try {await store.resetAdmin(email,passwordHash);console.log('Contraseña administradora actualizada y sesiones cerradas. Retira ADMIN_PASSWORD del entorno.');}
finally {await store.close();}
