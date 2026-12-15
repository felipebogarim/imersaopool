# Auditoria de cálculos Newline × Imersão Comercial

## A. Indicadores e regras

| Indicador | Fórmula e universo | Dados ausentes e precisão |
| --- | --- | --- |
| Realizado Newline | Soma assinada dos itens oficiais do representante nas competências selecionadas, com cliente resolvido e família classificada na visão por família. Devoluções preservam o sinal. | Centavos inteiros validados, sem reconstrução por farol. A visão por família pode excluir parcelas do total da origem. |
| Atingimento geral, por cliente ou família | Soma do realizado com meta elegível ÷ soma das metas correspondentes × 100. | Meta ausente ou não positiva deixa a célula fora da razão. Venda oficial da célula permanece disponível no relatório financeiro autorizado. O percentual é arredondado na apresentação. |
| Média de atingimento dos clientes | Soma dos atingimentos válidos ÷ quantidade de clientes avaliados. | Exclusão dos clientes sem índice. É uma média estatística, disponível separadamente do atingimento financeiro. |
| Índice ponderado do farol | Soma do peso da meta × coeficiente da faixa ÷ soma dos pesos elegíveis. | Células sem faixa ficam fora. Em visões sigilosas, os pesos são relativos. |
| Equilíbrio do portfólio | Média dos coeficientes válidos com pesos iguais na métrica de equilíbrio de Performance. | Ausência de coeficiente deixa o cliente ou família fora do universo da respectiva visualização. |
| Participação por família, categoria e farol | No BI de carteira, contribuição ao índice ponderado ÷ índice total. Na distribuição por contagem, quantidade da faixa ÷ quantidade avaliada. | Denominador zero deixa a participação indefinida. As participações de categorias de um mesmo universo somam 100% antes do arredondamento quando há denominador válido. |
| Faixas de farol | Realizado conhecido igual a zero com meta válida: sem compra. Faixas positivas até 50%, 70% e 90% com limite superior exclusivo. Ótimo até 100%, excelente acima de 100%. | A faixa usa o índice antes da formatação. Meta ausente, vínculo pendente e recorte bloqueado não entram como desempenho zero. As faixas em código foram preservadas. |
| Ranking, melhores e piores famílias | Ordem dos índices válidos do recorte, com os mesmos numeradores e denominadores do indicador exibido. | Ausentes ficam fora do ranking de atingimento. O ranking por oportunidades pode usar cobertura da carteira. |
| Média mensal e evolução | Soma oficial ÷ número de competências consideradas no recorte. Variação comparável usa (atual − anterior) ÷ anterior, com períodos equivalentes. | A média Newline deriva do total exato. Competência futura não entra como zero. Carências de evidência de fechamento e elegibilidade limitam a classificação semestral. |
| Diferença e excedente | Máximo entre zero e meta elegível − realizado, e máximo entre zero e realizado − meta elegível, respectivamente. | Ambos ficam indisponíveis sem meta válida. Usa o mesmo recorte do atingimento e arredonda na apresentação. |
| Concentração de carteira e Black/Gold/Silver | A participação auditada no BI é a fração do índice atribuída ao grupo. A concentração financeira requer venda conciliada do grupo ÷ venda conciliada total no mesmo universo. | Participação analítica e concentração financeira são grandezas distintas. A implantação dessa distinção nas telas legadas permanece pendente. |
| Sem compra, sem meta e vínculos | Compra ausente com dado válido, meta ausente e resolução de identidade pendente são tratados separadamente. | Uma pendência de vínculo exclui o resultado atribuído daquela identidade. A venda permanece rastreável nos diagnósticos financeiros. |
| Projeções e simulações | Cenário baseado nas premissas da ferramenta, em área separada da leitura de faturamento. | As simulações de metas Newline usam somente o realizado disponível como base. Os cálculos legados de projeção financeira foram retirados da classificação Newline. |

## B. Inconsistências confirmadas

- BI Metas podia recompor valor de um período Newline pela média arredondada ou pela meta e percentual de snapshot. Isso perdia centavos e podia misturar fontes.
- Exportação filtrava vendas sem meta e tratava percentuais canônicos extremos como valores suspeitos de planilha.
- Retorno incompleto do RPC e falhas registradas de conciliação podiam deixar de chegar aos consumidores do período. O período sem versão operacional podia ter a fonte confundida com Excel.
- As simulações herdavam extrapolações legadas da média de compras. A classificação por média anual projetada não comprova a categoria financeira semestral Newline.
- Referências históricas e fluxos legados de BI Clientes, Brain, Portal e alertas ainda requerem revisão nos respectivos pontos de consumo. Em BI Clientes há uso de pontos médios de farol. O fluxo corrigido não usa esse dado como realizado.

## C. Correções entregues

- `newline-valores`, `newline-performance` e `performance-newline-periodo` validam e somam valores oficiais em centavos, preservam devoluções e separam valor atribuído, numerador elegível, falta e excedente.
- `performance-newline-dados`, `newline-integridade-periodo` e `performance-newline.functions` validam respostas da origem, a fonte e o recorte. Falha financeira registrada para a competência e o representante bloqueia a nova leitura operacional; os snapshots válidos continuam armazenados. Quando não há uma versão válida consultável, o motor informa indisponibilidade.
- `performance-newline-metas`, `performance-metas-bi`, `MetasPainel` e `use-metas-newline` usam o valor Newline por período e separam indisponibilidade de zero.
- O painel, o adaptador e a exportação usam famílias e competências do motor. A aba **Faturamento Newline** inclui as vendas atribuídas a famílias sem meta quando há permissão financeira. Exportações e relatórios de indicadores usam o universo elegível. No contrato sem permissão monetária, montantes ficam indisponíveis e os índices usam pesos relativos.

## D. Classificação

Os pisos em código coincidem com a referência fornecida: Black R$ 20.000/mês, Gold R$ 6.000/mês, Silver R$ 3.000/mês; equivalentes a R$ 120.000, R$ 36.000 e R$ 18.000 em seis meses. Os testes cobrem os limites. A categoria oficial permanece exibida e intacta. A categoria financeira semestral segue pendente de comprovação dos fechamentos por competência, do início de elegibilidade por cliente e da comparação com parâmetros efetivamente cadastrados. Preencher meses vazios com zero ou usar a primeira venda como entrada na carteira produziria um denominador sem evidência.

## E. Metas e Basso

A precedência existente entre planilha-base e meta de gestão permanece intacta. A leitura prévia preservou 322 valores importados, e o acesso às tabelas oficiais foi negado. Falta executar de forma autorizada, no SQL Editor, `/home/poolflux/.local/state/poolflux/basso-metas-2026-12-12/recuperar-metas-gestor-basso.sql`. Atribuir origem ao gestor exige o registro com `origem` ou `origem_anterior` igual a `gestor`, associado ao ciclo, à família e ao identificador do cliente.

## F. Consistência entre módulos

Performance por período, Metas e BI Metas, Visão Imersão 2 integrada ao período e exportações do painel compartilham o realizado oficial onde chamam o motor Newline. O BI Metas pode escolher um denominador de gestão próprio do painel. Comparações entre telas exigem a mesma referência de meta, período e população. Relatórios executivos históricos, Portal, BI Clientes legado, Brain e alertas não foram convertidos integralmente. Snapshots históricos existentes permanecem armazenados. Os testes do contrato de sigilo do motor cobrem os novos caminhos, sem certificação de permissões de todos os módulos legados.

## G. Validação

Conferência em leitura da agregação oficial existente de janeiro a outubro de 2026, com soma independente em centavos. ROVA (rep. 4623, códigos 4832, 5026, 6001 e 6003): R$ 197.123,22 por família classificada. Com a referência histórica de R$ 41.000/mês por dez meses, a razão é 48,08% na apresentação. A meta atual de R$ 31.000/mês não entra nesse cálculo. Norberto: R$ 5.067.023,00 no agregado, R$ 4.950.364,28 em famílias classificadas. Basso: R$ 4.910.800,21 no agregado, R$ 4.783.829,01 em famílias classificadas. Esses valores são anteriores ao filtro de metas elegíveis e não validam, por si, os percentuais de 46,40% e 53,11%.

A regressão geral passou com 869 testes e 10 ignorados, incluindo os 147 testes direcionados. A cobertura incluiu decimais, devoluções, períodos, resolução de clientes, faixas, situação sem meta, consistência dos relatórios e sigilo. O build passou. O typecheck via compilador nativo registrou TS2322 já presente em `admin.backup.tsx:494`. A conferência real foi somente leitura; o teste integrado de código usou fixtures, sem validação homologada em navegador.

## H. Pendências efetivas

- Os 287 itens em 21 recortes, R$ 509.388,33, continuam intactos. O bloqueio reconhece divergências persistidas em execuções com escopo identificável. O histórico externo de divergências precisa estar relacionado ao controle persistente para cobrir competências sem marcador; ausência de erro registrado não comprova fechamento. O código usa até 100 execuções de acompanhamento e não confere a integridade linha a linha na origem fiscal.
- Faltam as decisões ou evidências oficiais de vigência de metas do gestor, os marcos de elegibilidade da carteira e o fechamento dos meses para liberar classificação financeira semestral e validar os percentuais por carteira.
- Os consumidores legados citados em F ainda exigem adoção do mesmo contrato. Permanecem pendentes a comparação de segurança e os testes de navegação e exportação em homologação autorizada.

## I. Publicação

Branch isolado `auditoria-calculos-newline`, com base em `b47c1fa4`. O pacote de correções não adiciona migration e usa o RPC e as tabelas existentes. O SQL de atualização protegida já separado em `supabase/sql-pendente/20261212_newline_atualizacao_protegida.sql` é uma dependência anterior do ambiente, com aplicação fora desta auditoria. A publicação manual deve aguardar a conferência desse contrato no ambiente de destino e a validação do fluxo em homologação. A sincronização automática permanece fora da implantação deste pacote.

## Continuação da auditoria

As conclusões desta seção substituem a avaliação de cobertura dos módulos e de integridade histórica registrada acima. Foram reutilizadas as evidências financeiras em leitura já coletadas, sem repetir a extração.

| Módulo | Fonte e fórmula revisadas | Situação |
| --- | --- | --- |
| Performance e Metas | Agregação oficial por cliente, família e competência, em centavos. Atingimento é a razão entre realizado elegível e meta correspondente. Falta e excedente usam a mesma base. | O detalhe de Metas agora entrega o acumulado exato junto com a média e omite ambos quando há sigilo. |
| BI Clientes legado | Para Excel, snapshot e ponto médio da faixa nas células legadas sem percentual. Para Newline, percentuais e faróis do motor no período escolhido para cada representante. | Carteiras Newline com fonte ou conciliação indisponível são sinalizadas e ficam fora do ranking. A tabela exibe percentuais e faixas. A consulta preserva o nível de acesso do motor. |
| Portal do Representante | O legado divide a média ou o realizado do snapshot pela meta mensal e pode recorrer à razão importada. A agregação usa pesos de meta. | Atingimentos de snapshot Newline foram retirados do detalhe e do BI do portal. Metas e sugestões continuam disponíveis. Falta ligar o portal ao período oficial com resolução segura de identidade. |
| Brain Comercial | Em Excel, a média usa média importada, realizado ou percentual vezes meta. O acumulado anual é uma projeção explicitamente identificada. | Para Newline, a carteira não fornece esses números nem o histórico casado por nome. O escopo da carteira e as metas seguem disponíveis. Falta integrar uma leitura oficial por período e validar documentos históricos recuperados pelo Brain. |
| Relatórios | O relatório de Performance gerado no período usa o realizado elegível ÷ meta correspondente, distribuição de faixas e médias estatísticas separadas. A planilha financeira inclui as vendas de famílias sem meta. | Relatório HTML e planilha validados em Chromium com fixture. Relatórios executivos arquivados continuam sendo documentos históricos, com os valores de origem, sem reprocessamento. |
| Alertas e recomendações | Risco e categoria por extrapolação da média importada são projeções gerenciais do Excel. Para Newline o painel já suprimia a inferência anual de categoria. | O Brain deixou de alimentar essas avaliações com valores de snapshot Newline. Alertas externos ou previamente materializados ficam pendentes de validação no ambiente de destino. |
| Sugestões de IA de metas | O motor de IA recebe dados de carteira, metas, comparáveis, documentos e perfil. Sugestões geradas continuam distintas da meta oficial. | A geração para clientes Newline remove dados de vendas, médias, histórico fiscal e comparáveis do contexto legado. Sugestões já armazenadas permanecem como sugestões. |

### Conciliação, classificação e evidências financeiras

O worker protegido registra em `resultado.meses[].representantes_conciliados` as carteiras confirmadas pela RPC em cada mês. O motor exige essa evidência. Sucesso genérico, execuções de homologação e competências sem marcador deixam a leitura indisponível. Uma divergência de escopo identificado não bloqueia as carteiras explicitamente certificadas no mesmo mês. Durante gravação em andamento, o recorte afetado pode ficar temporariamente indisponível. O motor também confere o estado das execuções após buscar os dados para detectar atualização no intervalo de leitura. Ainda não há manifesto persistido de fechamento semestral nem fonte validada de elegibilidade histórica da carteira.

Os 287 itens históricos e seus valores foram preservados. Nenhum marcador foi criado retroativamente. O contrato usa o campo JSON existente, sem novas migrations. Antes de uma eventual publicação será necessário homologar o worker com a RPC protegida existente e garantir evidência das competências efetivamente conciliadas que precisam continuar disponíveis. O pacote, se publicado sozinho, pode interromper a visualização de períodos históricos sem marcadores. A publicação deve aguardar essa condição.

Os pisos mensais de R$ 20 mil, R$ 6 mil e R$ 3 mil seguem cobertos por testes de fronteira. A avaliação financeira semestral continua pendente dos meses fechados e da elegibilidade histórica. A categoria cadastrada permanece a referência oficial.

A evidência reutilizada confirma ROVA em R$ 197.123,22 nas famílias classificadas, com 48,08% sobre R$ 410.000 de meta histórica. Os agregados classificados de Basso (R$ 4.783.829,01) e Norberto (R$ 4.950.364,28) ainda não permitem validar o atingimento sem o denominador oficial por cliente, família e mês. As 322 metas importadas de Basso e a precedência existente permanecem preservadas. A consulta das metas personalizadas do gestor continua dependendo de acesso autorizado.

### Homologação e regressão

Em Chromium isolado, os módulos reais de cálculo, adaptação e exportação receberam a mesma fixture. A venda elegível de R$ 83,46 e a devolução de R$ 2,01 em família sem meta totalizaram R$ 81,45. Performance e BI calcularam 83,46% sobre R$ 100, com farol Próximo e falta de R$ 16,54. O relatório HTML exibiu o percentual formatado. A planilha financeira manteve ambos os valores com sinal. A planilha sigilosa omitiu a aba financeira. Esse teste executou o código de produção em navegador com dados sintéticos. O login e a navegação pelas rotas completas em homologação com dados reais continuam pendentes.

A correção isolada `713bd372` resolve o erro de inferência de tipo já existente no painel de Backup sem mudar seu comportamento.

Build e typecheck nativo passaram. A regressão geral teve 870 aprovações e 10 testes ignorados. A bateria direcionada final teve 103 aprovações, e o teste de consistência do worker foi repetido com 12 aprovações após reforçar o cenário de carteira presente somente no banco.
