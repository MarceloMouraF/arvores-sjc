# Árvores de São José dos Campos

Mapa e consulta das árvores com QR Code de São José dos Campos (SP): espécie, altura, fotos,
bairro e origem de cada uma. Também calcula rotas para andar e correr passando por elas, com
distância, subidas e arquivo GPX.

**Site:** https://marcelomouraf.github.io/arvores-sjc/

Projeto independente, sem vínculo com a prefeitura.

## Fontes

- **Árvores, fotos e laudos:** [Cadastro de Árvores](https://arvores.sjc.sp.gov.br/) da Prefeitura de
  São José dos Campos, consultado toda semana. As fotos não estão neste repositório: o site as
  abre direto do portal.
- **Bairros e regiões:** Prefeitura de São José dos Campos.
- **Ruas, praças e mapa de fundo:** © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright)
  (ODbL), pelo [OpenFreeMap](https://openfreemap.org).
- **Altitude:** curvas de nível do Instituto Geográfico e Cartográfico de São Paulo, publicadas pela
  prefeitura, e Copernicus WorldDEM-30 © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018,
  fornecido pela União Europeia e pela ESA.
- **Origem das espécies:** [Flora e Funga do Brasil](https://floradobrasil.jbrj.gov.br/), Jardim Botânico
  do Rio de Janeiro.

## Atualização

Toda segunda-feira de madrugada, uma [rotina do GitHub](.github/workflows/arvores.yml) consulta o portal,
devagar, e refaz `dados/arvores.js`. As árvores novas entram na semana seguinte, e cada ficha é conferida
uma vez por mês. Se o portal falhar ou os números mudarem demais, o site fica como estava. O código e os
dados da rotina estão no ramo [`rotina`](../../tree/rotina).

## Como funciona

HTML, CSS e JavaScript, sem servidor nem etapa de montagem. O mapa usa o
[MapLibre GL JS](https://maplibre.org/), e as rotas são calculadas no próprio navegador. Para ver no
computador, abra o `index.html`.
