// .js is deliberately used for browser assets: some hosts serve .mjs as text/plain.
// Report startup failures instead of leaving an apparently active empty page.
import('./app.js?v=1.5.11').catch(error => {
  console.error('No se pudo iniciar el visor HTML:', error);
  const status = document.getElementById('renderStatus');
  if (status) status.textContent = 'No se pudo iniciar el visor. Recarga después de actualizar el despliegue.';
  const toast = document.getElementById('toast');
  if (toast) { toast.textContent = 'Error al cargar el visualizador: ' + error.message; toast.hidden = false; }
});
