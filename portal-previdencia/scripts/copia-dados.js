// Consulta as fontes oficiais e grava dados-reais/inicial.json. Uso: npm run copia-dados -- 5208707 5219753
import { inclui, enfileira, incluidos, gravaCopia, carregaCopia } from '../src/municipios.js'

carregaCopia()
for (const c of process.argv.slice(2)) if (!inclui(c, { coletar: false })) { console.error('Codigo IBGE nao encontrado: ' + c); process.exit(1) }
let falhas = 0
for (const m of incluidos()) falhas += (await enfileira(m.ibge)).length
gravaCopia()
console.log(falhas ? `Copia gravada com ${falhas} consultas que falharam. Rode de novo para completar.` : 'Copia gravada.')
process.exit(0)
