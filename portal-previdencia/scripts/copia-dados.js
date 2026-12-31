// Consulta as fontes oficiais e grava dados-reais/inicial.json.gz. Uso: npm run copia-dados -- [codigos IBGE] (as regioes metropolitanas entram sempre)
import { inclui, coleta, incluidos, gravaCopia, carregaCopia, regioes } from '../src/municipios.js'

carregaCopia()
for (const c of [...regioes.flatMap((r) => r.municipios), ...process.argv.slice(2)]) if (!inclui(c, { coletar: false })) { console.error('Codigo IBGE nao encontrado: ' + c); process.exit(1) }
let falhas = 0
const espera = incluidos()
await Promise.all(Array.from({ length: 4 }, async () => { for (let m; (m = espera.shift());) { falhas += (await coleta(m.ibge)).length; gravaCopia() } }))
gravaCopia()
console.log(falhas ? `Copia gravada com ${falhas} consultas que falharam. Rode de novo para completar.` : 'Copia gravada.')
process.exit(0)
