# Revisão do mockup — 11/12/2026

Base examinada: `482daaa` da prévia `codex/mockup-fbs`. Produção não faz parte desta atualização.

## Alterações

- Prancha única: frente/costas em painéis altos adjacentes e coluna lateral de detalhes. Mangas sem aplicação recebem identificação, sem uma foto vazia ocupando o espaço do close. PNG e PDF usam a mesma composição e os mesmos dados de revisão.
- Detalhes de manga usam imagens laterais, sem recortar a foto frontal. Fontes novas: `public/mockup/lateral/malha.webp` e `polo.webp`, 1254×1254, geradas como simulações. Tecido e acabamentos são recoloridos, mas a matriz do cliente não é regenerada. A estampa não é espelhada ao mudar de lado.
- Corrigida uma falha de filtros SVG que fazia o tecido lateral desaparecer no PNG: o tom do tecido lateral é preparado pelo mesmo processamento no editor e na exportação. Os efeitos da estampa continuam separados da produção.
- Foto Estúdio não é esticada segundo duas escalas independentes. A projeção de frente/costas compartilha centímetros, eixo da peça e origem na gola entre os modos; a mesma escala é usada nos dois eixos da arte para não deformar letras.
- Trocar tamanho conserva largura da estampa, deslocamento em relação ao eixo e coordenada vertical, salvo a opção explícita de redimensionamento proporcional.
- A4 21×29,7 cm e A3 29,7×42 cm, retrato/paisagem, disponíveis permanentemente. A guia aparece por padrão, acompanha a seleção e é incluída no enquadramento mesmo quando maior que a manga. Só o botão “Ajustar arte” altera dimensões, com proporção preservada.
- Importação mede pixels com opacidade, inclusive tinta branca e preta. Falha de leitura não recebe medida presumida no Mockup. Arquivos com fundo opaco recebem aviso. Recalcular recorte permite ignorar resíduos fracos externos de forma explícita e reversível, conservando a largura escolhida e a matriz original; o recorte passa à produção.
- Salvamento dos ajustes começa imediatamente, sem a janela anterior de 250 ms. Gravações são ordenadas; a interface informa salvando/salvo/falha e avisa ao tentar sair durante a gravação. Arraste é gravado ao finalizar.

## Validação

- Suíte Vitest, lint e build.
- Testes de navegador: PNG baixado idêntico à prévia; PDF de uma página; upload múltiplo; campos com acentos; Delete, desfazer/refazer; persistência; 9 cm Studio → Mockup → Folha; reenvio sem duplicação; remoção sem afetar outro pedido; preservação das matrizes e quantidades.
- Teste adicional reproduzível: com Vite ativo e Playwright instalado, executar `FBS_TEST_URL=http://127.0.0.1:5173 node scripts/check-mockup-browser.cjs`. `CHROMIUM_EXECUTABLE` pode selecionar um Chromium instalado. Verifica margem transparente, tinta branca, resíduos de 2% de alpha, recorte reversível, SVG, matriz plana 9×6 cm, guias, alternância de modos, salvamento e presença do tecido marinho no PNG.
- Exemplos reais exportados do editor: básica branca Estúdio, básica branca Com modelo e polo feminina marinho/turquesa Estúdio. Polo usa arte demonstrativa identificada; não houve extração da marca da referência.

## Limites que continuam relevantes

A geometria plana DTF é mensurada em centímetros. As projeções fotográficas ainda são estimativas de bases genéricas, não fotografias calibradas de peças físicas FBS. O ponto da gola e as áreas de manga exigem medidas físicas para precisão de produção; quando ausentes, a origem visual usa afastamento estimado de 2 cm e a ficha indica cota pendente. Medidas não devem ser deduzidas dos pixels da foto.

As laterais são simulações de manga de malha/piquê, reutilizadas conforme tecido e espelhadas somente na fotografia. Não são uma sessão fotográfica da mesma pessoa dos painéis Com modelo. A parte da estampa visível nas vistas gerais ainda depende das máscaras estimadas de oclusão. Fotos reais de cada corte, laterais e marcações de costura são necessárias para fechar essa calibração.

Bases principais existentes continuam com 768×1024 px no Estúdio e células de 418×627 px em Com modelo. A polo feminina com modelo humano ainda usa a base genérica já identificada na interface. O PNG de 4000 px não cria detalhe nativo nessas fontes.

## Prompt das bases laterais

Ferramenta de geração integrada, sem alteração de arte do cliente. Malha: fotografia simulada de manga branca de algodão, lado externo perpendicular à câmera, manequim invisível, textura de jersey, costura do ombro e bainha dupla visíveis, pequeno trecho do torso à direita, luz lateral difusa, sem pele, texto ou logo, fundo transparente. Polo: mesma direção de captação, tecido piquê branco, punho de ribana com friso fino branco, sem pele, texto ou logo, fundo transparente. Os resultados originais foram mantidos; as cópias WebP do projeto preservam a resolução nativa.
