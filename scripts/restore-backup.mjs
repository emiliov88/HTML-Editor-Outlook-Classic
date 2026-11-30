import {readFile} from 'node:fs/promises';
import {onlineConfig} from '../online/config.mjs';
import {createMySqlStore} from '../online/store.mjs';
import {normalizedEmail} from '../online/security.mjs';
const [file,email]=process.argv.slice(2);
if(!file||!email)throw Error('Uso: node scripts/restore-backup.mjs copia.json correo@cuenta.existente');
const config=onlineConfig();if(!config.enabled)throw Error('Configura primero MySQL y APP_ORIGIN.');
const store=await createMySqlStore(config);
try{
  const user=await store.findUser(normalizedEmail(email));if(!user?.active)throw Error('La cuenta de destino no existe o está desactivada.');
  const data=JSON.parse(await readFile(file,'utf8'));
  const result=await store.collaboration.restoreBackup(user.id,data);
  console.log(`${result.ids.length} proyectos recuperados como copias nuevas en el espacio privado de ${user.email}.`);
}finally{await store.close();}
