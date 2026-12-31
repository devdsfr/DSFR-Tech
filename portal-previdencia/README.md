# Portal de previdência

Site, CMS, portal da transparência e painel Pró-Gestão para fundos de previdência municipais (RPPS). Um só sistema atende vários fundos, com marca, usuários e dados separados.

## Abrir no computador

Precisa do Node.js 22.13 ou mais novo. No Windows, dê dois cliques em `iniciar.bat`. Ou, no terminal:

    npm ci
    npm run demo
    npm start

Abra http://localhost:3000. Os acessos de demonstração ficam em `dados/acesso-demo.txt`, com senha gerada no seu computador.

## Perfis do painel

| Perfil | Acesso |
|---|---|
| Administrador | Tudo, mais usuários, dados do fundo e histórico |
| Comunicação | Notícias, páginas, documentos, pagamentos, conselhos e reuniões |
| Financeiro | Receitas, despesas, contratos, folha, documentos e pagamentos |
| Controle interno | Pró-Gestão, documentos, conselhos e reuniões |
| Ouvidoria | Mensagens recebidas |

## Cadastrar um fundo real

    npm run novo-fundo -- --slug=meufundo --sigla=MEUPREV --nome="Fundo de Previdência de ..." --municipio="..." --uf=GO --email=admin@exemplo.gov.br

A senha aparece uma vez. As páginas iniciais entram como rascunho: revise os textos com o fundo. Use `--dominio=` para o endereço próprio.

Em produção, comece com um banco vazio, sem rodar `npm run demo`.

## Contratos do PNCP

Preencha o CNPJ em "Dados do fundo". O sistema consulta o PNCP ao ligar e a cada 6 horas, e traz os contratos publicados no ano atual e no anterior. Se o PNCP falhar, os dados já recebidos ficam no site e a consulta se repete em 15 minutos. O CPF de fornecedor pessoa física não é guardado.

## Dados reais por município

A página inicial (`/`) mostra dados reais de municípios, sem nada fictício. Cada bloco traz a fonte, a hora da consulta e o link da consulta oficial:

- Tesouro Nacional (SICONFI): receitas e despesas previdenciárias, no Anexo 4 do RREO
- Ministério da Previdência (CADPREV): certificado de regularidade, carteira de investimentos, alíquotas, leis e órgãos
- PNCP: contratos dos órgãos do município

Qualquer município pode ser adicionado na página. `dados-reais/inicial.json.gz` guarda uma cópia dos dados oficiais, com a hora de cada consulta, para o site não abrir vazio depois de reiniciar. Para refazê-la: `npm run copia-dados`.

## Painéis e cálculos

`src/calculo.js` tem todos os indicadores, com testes. `src/graficos.js` desenha os gráficos em SVG no servidor. `src/reais.js` tem as telas: visão geral, financeiro, investimentos, contratos, comparar, regiões, relatório, fontes e glossário. `/saude/coletas` mostra falhas e duração das consultas das últimas 24 horas.

Fora desta versão: assistente de IA, alertas por e-mail, rentabilidade e meta atuarial (sem fonte pública que permita comparar) e concentração por instituição financeira.

## Colocar no ar

- Hospedagem com disco permanente: banco e arquivos ficam em `dados/` (ou em `DADOS_DIR`).
- HTTPS obrigatório. Atrás de um proxy, defina `PROXY=1`.
- `PORT` muda a porta. `/saude` responde se o servidor está de pé.
- Faça cópia diária da pasta `dados`, com o servidor parado ou com `sqlite3 portal.db ".backup copia.db"`.

### Demonstração no Render

O `render.yaml`, na raiz do repositório, publica esta pasta no plano gratuito. Nele não há disco permanente: os dados de exemplo são recriados a cada início e o que for cadastrado se perde. A senha dos usuários de exemplo é a variável `DEMO_SENHA`, na aba Environment do serviço. Para um fundo real, use um plano com disco, defina `DADOS_DIR` no disco e troque o comando de início para `npm start`.

## Ainda não tem

- Envio de e-mail (a resposta da ouvidoria é consultada por protocolo e chave)
- Recuperação de senha por e-mail e verificação em duas etapas
- Integração com o sistema contábil (a entrada é manual ou por CSV)
- Tradução em Libras (VLibras)
- Auditoria formal de acessibilidade (eMAG/WCAG) e teste de invasão

## Regras do Pró-Gestão

Ficam em `src/progestao.js`, com base no Manual versão 4.2 (setembro de 2026). O painel é uma autoavaliação: o nível de cada ação é informado pelo fundo, conforme o Manual.

## Testes

    npm test
