import { PORTA } from './config.js'
import { criaApp } from './app.js'
import { agenda } from './pncp.js'
import { carregaCopia } from './municipios.js'

carregaCopia()

criaApp().listen(PORTA, (e) => {
  if (e) { console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} ja esta em uso. Feche o outro programa ou defina PORT.` : e); process.exit(1) }
  console.log(`Portal no ar: http://localhost:${PORTA}`)
  agenda()
})
